/* HomeoStore — Electron main process (Windows / macOS / Linux).
 * Serves www/ from a local HTTP server on 127.0.0.1:47811 and opens it in a window.
 * The port is FIXED on purpose: IndexedDB data belongs to the origin http://localhost:47811,
 * so changing the port would show an empty store. We never silently switch ports. */
'use strict';
const { app, BrowserWindow, Menu, shell, dialog, session, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const staticServer = require('../server.js');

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
