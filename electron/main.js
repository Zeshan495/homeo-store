/* HomeoStore — Electron main process (Windows / macOS / Linux).
 * Serves www/ from a local HTTP server on 127.0.0.1:47811 and opens it in a window.
 * The port is FIXED on purpose: IndexedDB data belongs to the origin http://localhost:47811,
 * so changing the port would show an empty store. We never silently switch ports. */
'use strict';
const { app, BrowserWindow, Menu, shell, dialog, session, nativeTheme, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const staticServer = require('../server.js');
const pkg = require('../package.json');
const UPDATE_REPO = (pkg.homeostore && pkg.homeostore.updateRepo) || 'Zeshan495/homeo-store';

const PORT = Number(process.env.HOMEOSTORE_PORT || staticServer.DEFAULT_PORT);
const ORIGIN = 'http://localhost:' + PORT;
const APP_URL = ORIGIN + '/index.html';
const isDev = !app.isPackaged || process.env.HOMEOSTORE_DEV === '1';
const isMac = process.platform === 'darwin';

let mainWindow = null;
let server = null;

/* ---------- single instance ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(boot);
}

/* ---------- window state ---------- */
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (s && s.width >= 900 && s.height >= 600) return s;
  } catch (e) { /* first run */ }
  return { width: 1280, height: 820, maximized: false };
}
function saveState(win) {
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() }));
  } catch (e) { /* ignore */ }
}

/* ---------- local server ---------- */
function probe() {
  // Ask whoever owns the port whether it is a HomeoStore server.
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/__homeostore', timeout: 1500 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
      res.on('end', () => {
        try { resolve(JSON.parse(body).app === staticServer.APP_ID); } catch (e) { resolve(false); }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

async function ensureServer() {
  try {
    server = await staticServer.start({ port: PORT, root: path.join(__dirname, '..', 'www') });
    return true;
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      if (await probe()) {
        // Another HomeoStore server (e.g. `npm start`) already serves the same files on the same origin.
        // Reusing it keeps the same data; nothing to start.
        return true;
      }
      dialog.showErrorBox(
        'HomeoStore cannot start',
        'Port ' + PORT + ' on this computer is being used by another program.\n\n' +
        'HomeoStore always uses port ' + PORT + ' because your store data is linked to it. ' +
        'Please close the other program (or restart the computer) and open HomeoStore again.'
      );
      return false;
    }
    dialog.showErrorBox('HomeoStore cannot start', String((err && err.stack) || err));
    return false;
  }
}

/* ---------- permissions: camera only for our own origin ---------- */
function isOwnOrigin(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && Number(u.port) === PORT;
  } catch (e) { return false; }
}
function setupPermissions() {
  const allowed = new Set(['media', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const origin = (details && (details.requestingUrl || details.securityOrigin)) || wc.getURL();
    if (!isOwnOrigin(origin) || !allowed.has(permission)) return callback(false);
    if (permission === 'media') {
      const types = (details && details.mediaTypes) || [];
      return callback(types.every((t) => t === 'video')); // camera for QR scan; no microphone
    }
    callback(true);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    return isOwnOrigin(requestingOrigin) && allowed.has(permission);
  });
}

/* ---------- in-app updates ----------
 * Only assets of this repo's GitHub Releases are accepted. Windows: silent NSIS reinstall
 * (keeps data in %APPDATA%), then the installer reopens the app. macOS: a helper script waits
 * for the app to quit, swaps HomeoStore.app from the DMG and reopens it (data in
 * ~/Library/Application Support is untouched). */
const UPDATE_ASSETS = { win32: ['HomeoStore-Setup-x64.exe'], darwin: ['HomeoStore-arm64.dmg', 'HomeoStore-x64.dmg'] };
let updating = false;

function updateError(code, message) { const e = new Error(message || code); e.code = code; return e; }

async function downloadTo(url, dest, expectedSize, onProgress) {
  const res = await net.fetch(url, { redirect: 'follow', cache: 'no-store' });
  if (!res.ok || !res.body) throw updateError('download', 'Download failed (HTTP ' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || expectedSize || 0;
  const out = fs.createWriteStream(dest);
  const reader = res.body.getReader();
  let got = 0, lastSent = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      const now = Date.now();
      if (now - lastSent > 120) { lastSent = now; onProgress(total ? got / total : null); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (expectedSize && got !== expectedSize) throw updateError('download', 'Download incomplete. Please try again.');
  onProgress(1);
  return dest;
}

function macAppBundle() {
  // .../HomeoStore.app/Contents/MacOS/HomeoStore → .../HomeoStore.app
  const p = path.resolve(path.dirname(process.execPath), '..', '..');
  return /\.app$/i.test(p) ? p : null;
}

ipcMain.handle('homeostore:update-install', async (event, opts) => {
  if (!isOwnOrigin(event.senderFrame ? event.senderFrame.url : event.sender.getURL())) throw updateError('denied');
  if (updating) throw updateError('busy', 'An update is already in progress.');
  const allowed = UPDATE_ASSETS[process.platform] || [];
  const name = String(opts && opts.name || '');
  const url = String(opts && opts.url || '');
  const prefix = 'https://github.com/' + UPDATE_REPO + '/releases/download/';
  if (!allowed.includes(name) || !url.startsWith(prefix) || !url.endsWith('/' + name) || /\.\.|[?#]/.test(url.slice(prefix.length))) {
    throw updateError('denied', 'This update source is not allowed.');
  }
  if (!app.isPackaged) throw updateError('dev', 'Updates are installed only in the packaged app.');

  let appBundle = null;
  if (process.platform === 'darwin') {
    appBundle = macAppBundle();
    if (!appBundle || appBundle.startsWith('/Volumes/')) throw updateError('location', 'Move HomeoStore to the Applications folder first, then update.');
    try { fs.accessSync(path.dirname(appBundle), fs.constants.W_OK); } catch (e) { throw updateError('location', 'HomeoStore cannot replace itself in ' + path.dirname(appBundle) + '. Use the terminal installer instead.'); }
  }

  updating = true;
  const send = (fraction, phase) => { try { event.sender.send('homeostore:update-progress', { fraction, phase }); } catch (e) { /* window gone */ } };
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'homeostore-update-'));
    const file = path.join(dir, name);
    send(0, 'download');
    await downloadTo(url, file, Number(opts.size) || 0, (f) => send(f, 'download'));
    send(1, 'install');

    if (process.platform === 'win32') {
      // --updated: keep settings; --force-run: start the app again after the silent install.
      const child = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else {
      const script = path.join(dir, 'apply-update.sh');
      fs.writeFileSync(script, [
        '#!/bin/bash',
        'PID="$1"; DMG="$2"; APP="$3"',
        'for i in $(seq 1 150); do kill -0 "$PID" 2>/dev/null || break; sleep 0.2; done',
        'MNT="$(mktemp -d /tmp/homeostore-mnt.XXXXXX)"',
        'if hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MNT"; then',
        '  SRC="$(find "$MNT" -maxdepth 1 -name "*.app" | head -1)"',
        '  if [ -n "$SRC" ]; then',
        '    rm -rf "$APP.old"',
        '    if mv "$APP" "$APP.old" && cp -R "$SRC" "$APP"; then rm -rf "$APP.old"; else rm -rf "$APP"; mv "$APP.old" "$APP"; fi',
        '  fi',
        '  hdiutil detach "$MNT" -quiet || hdiutil detach "$MNT" -force -quiet',
        'fi',
        'xattr -dr com.apple.quarantine "$APP" 2>/dev/null',
        'open "$APP"',
        'rm -rf "$(dirname "$DMG")"',
        ''
      ].join('\n'), { mode: 0o755 });
      const child = spawn('/bin/bash', [script, String(process.pid), file, appBundle], { detached: true, stdio: 'ignore' });
      child.unref();
    }
    setTimeout(() => app.quit(), 600);
    return { restarting: true };
  } catch (err) {
    updating = false;
    throw err;
  }
});

/* ---------- menu ---------- */
function buildMenu() {
  const viewSub = [
    { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }
  ];
  if (isDev) viewSub.unshift({ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' });
  const template = [
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Invoice', accelerator: 'CmdOrCtrl+N', click: () => navigate('#/pos') },
        { type: 'separator' },
        { label: 'Open Data Folder', click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: viewSub },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Open in Web Browser', click: () => shell.openExternal(APP_URL) },
        { label: 'About HomeoStore', click: () => dialog.showMessageBox({ type: 'info', title: 'HomeoStore', message: 'HomeoStore ' + app.getVersion(), detail: 'Offline homeopathic store manager.\nYour data is stored only on this computer.\n\nData folder:\n' + app.getPath('userData') }) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function navigate(hash) {
  if (!mainWindow) return;
  mainWindow.webContents.executeJavaScript('location.hash = ' + JSON.stringify(hash)).catch(() => {});
}

/* ---------- window ---------- */
function createWindow() {
  const st = loadState();
  mainWindow = new BrowserWindow({
    x: st.x, y: st.y, width: st.width, height: st.height,
    minWidth: 900, minHeight: 600,
    show: false,
    title: 'HomeoStore',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1614' : '#edf1ee',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: !isDev && !isMac,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: isDev
    }
  });
  if (st.maximized) mainWindow.maximize();
  mainWindow.once('ready-to-show', () => mainWindow.show());

  let saveT = null;
  const queueSave = () => { clearTimeout(saveT); saveT = setTimeout(() => mainWindow && saveState(mainWindow), 400); };
  mainWindow.on('resize', queueSave);
  mainWindow.on('move', queueSave);
  mainWindow.on('close', () => saveState(mainWindow));
  mainWindow.on('closed', () => { mainWindow = null; });

  const wc = mainWindow.webContents;
  // External links → default browser; the app itself stays on our origin.
  wc.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto|tel):/i.test(url) && !isOwnOrigin(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!isOwnOrigin(url)) {
      e.preventDefault();
      if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
    }
  });
  let retries = 0;
  wc.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (isMain && code !== -3 && retries++ < 5) setTimeout(() => mainWindow && mainWindow.loadURL(APP_URL), 800);
  });
  wc.on('did-finish-load', () => { retries = 0; });

  mainWindow.loadURL(APP_URL);
}

async function boot() {
  app.setAppUserModelId('com.homeostore.app');
  setupPermissions();
  buildMenu();
  if (!(await ensureServer())) { app.quit(); return; }
  createWindow();
  app.on('activate', () => { if (!mainWindow) createWindow(); });
}

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
app.on('before-quit', () => {
  if (server) { try { server.close(); } catch (e) { /* ignore */ } }
});
// Harden: no new webviews, no remote content in other frames.
app.on('web-contents-created', (e, contents) => {
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
});
