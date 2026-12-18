/* HomeoStore — in-app updates (window.Updater).
 * Checks the latest GitHub Release of APP_UPDATE_REPO and installs it on each platform:
 *  - Windows (Electron): downloads HomeoStore-Setup-x64.exe, installs silently, reopens the app.
 *  - macOS (Electron):   downloads the DMG for this Mac's chip, replaces the app, reopens it.
 *  - Android:            downloads HomeoStore-android.apk and opens Android's "Update app" screen.
 *  - Web / localhost:    nothing to install; a reload picks up new files.
 * Store data lives in the app's local database and is never touched by an update.
 */
(function () {
  'use strict';

  var REPO = window.APP_UPDATE_REPO || 'Zeshan495/homeo-store';
  var CURRENT = window.APP_VERSION || '0.0.0';

  function platform() {
    if (window.HomeoDesktop && window.HomeoDesktop.isDesktop) {
      var p = window.HomeoDesktop.platform;
      return p === 'win32' ? 'windows' : p === 'darwin' ? 'mac' : 'linux';
    }
    if (window.HomeoNative && window.HomeoNative.platform === 'android') return 'android';
    return 'web';
  }

  function assetName(plat) {
    if (plat === 'windows') return 'HomeoStore-Setup-x64.exe';
    if (plat === 'mac') return 'HomeoStore-' + (window.HomeoDesktop.arch === 'arm64' ? 'arm64' : 'x64') + '.dmg';
    if (plat === 'android') return 'HomeoStore-android.apk';
    return null;
  }

  /* "v1.2.10" → [1,2,10]; pre-release tags compare lower than the release. */
  function parse(v) {
    var m = String(v || '').trim().replace(/^v/i, '').split('-');
    var nums = m[0].split('.').map(function (x) { return parseInt(x, 10) || 0; });
    while (nums.length < 3) nums.push(0);
    return { n: nums, pre: m.length > 1 };
  }
  function newer(a, b) { // is a newer than b?
    var A = parse(a), B = parse(b);
    for (var i = 0; i < 3; i++) { if (A.n[i] !== B.n[i]) return A.n[i] > B.n[i]; }
    return B.pre && !A.pre;
  }

  /* Plain-text release notes, trimmed to something readable in Settings. */
  function cleanNotes(md) {
    return String(md || '')
      .replace(/<[^>]+>/g, '')
      .replace(/^\s*\|.*\|\s*$/gm, '')          // tables (download table)
      .replace(/^#+\s*/gm, '')
      .replace(/\*\*|__|`/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 600);
  }

  async function check() {
    var plat = platform();
    var res;
    try {
      res = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store'
      });
    } catch (e) {
      var err = new Error('offline'); err.code = 'offline'; throw err;
    }
    if (res.status === 404) return { platform: plat, current: CURRENT, latest: null, available: false, noReleases: true };
    if (res.status === 403 || res.status === 429) { var rl = new Error('rate'); rl.code = 'rate'; throw rl; }
    if (!res.ok) { var he = new Error('HTTP ' + res.status); he.code = 'http'; throw he; }
    var rel = await res.json();
    var latest = String(rel.tag_name || '').replace(/^v/i, '');
    var name = assetName(plat);
    var asset = name ? (rel.assets || []).filter(function (a) { return a.name === name; })[0] : null;
    return {
      platform: plat,
      current: CURRENT,
      latest: latest,
      available: !!latest && newer(latest, CURRENT),
      notes: cleanNotes(rel.body),
      pageUrl: rel.html_url || ('https://github.com/' + REPO + '/releases/latest'),
      publishedAt: rel.published_at || null,
      asset: asset ? { name: asset.name, url: asset.browser_download_url, size: asset.size } : null
    };
  }

  /* Download + install. onProgress(fraction 0..1 or null, phase) */
  async function install(info, onProgress) {
    onProgress = onProgress || function () {};
    var plat = info.platform;
    if (plat === 'web') { location.reload(); return { reloaded: true }; }
    if (!info.asset) { var na = new Error('noasset'); na.code = 'noasset'; throw na; }

    if (plat === 'windows' || plat === 'mac' || plat === 'linux') {
      var D = window.HomeoDesktop;
      if (!D || typeof D.installUpdate !== 'function') { var nd = new Error('unsupported'); nd.code = 'unsupported'; throw nd; }
      var off = typeof D.onUpdateProgress === 'function' ? D.onUpdateProgress(function (p) { onProgress(p.fraction, p.phase); }) : null;
      try {
        return await D.installUpdate({ url: info.asset.url, name: info.asset.name, size: info.asset.size, version: info.latest });
      } finally { if (typeof off === 'function') off(); }
    }

    if (plat === 'android') {
      var Cap = window.Capacitor;
      var P = Cap && (Cap.Plugins && Cap.Plugins.HomeoUpdate || (Cap.registerPlugin && Cap.registerPlugin('HomeoUpdate')));
      if (!P) { var np = new Error('unsupported'); np.code = 'unsupported'; throw np; }
      var handle = null;
      try { handle = await P.addListener('progress', function (e) { var f = e && typeof e.fraction === 'number' && e.fraction >= 0 ? e.fraction : null; onProgress(f, e && e.phase); }); } catch (e) {}
      try {
        var r = await P.installApk({ url: info.asset.url, size: info.asset.size || 0 });
        return r || {};
      } finally { try { if (handle && handle.remove) handle.remove(); } catch (e) {} }
    }
    var u = new Error('unsupported'); u.code = 'unsupported'; throw u;
  }

  window.Updater = { platform: platform, check: check, install: install, current: CURRENT, repo: REPO, _newer: newer };
})();
