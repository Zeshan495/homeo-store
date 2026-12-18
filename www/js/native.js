/* HomeoStore — native bridges (window.HomeoNative).
 * - Browser / Electron: does nothing; app.js falls back to normal downloads and window.print().
 * - Android (Capacitor): saves backups/CSV to Documents/HomeoStore and opens the share sheet,
 *   and prints invoices through Android's print service (which also offers "Save as PDF").
 * No bundler: Capacitor's native bridge provides window.Capacitor; plugins are looked up by name.
 */
(function () {
  'use strict';
  var Cap = window.Capacitor;
  if (!Cap || typeof Cap.isNativePlatform !== 'function' || !Cap.isNativePlatform()) return;

  function plugin(name) {
    if (Cap.Plugins && Cap.Plugins[name]) return Cap.Plugins[name];
    if (typeof Cap.registerPlugin === 'function') return Cap.registerPlugin(name);
    return null;
  }
  function available(name) {
    try { return typeof Cap.isPluginAvailable !== 'function' || Cap.isPluginAvailable(name); } catch (e) { return false; }
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }

  function safeName(name) {
    return String(name || 'homeostore-file').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 120);
  }

  async function saveFile(name, blob) {
    var Filesystem = available('Filesystem') && plugin('Filesystem');
    if (!Filesystem) throw new Error('Filesystem plugin not available');
    var fname = safeName(name);
    var data = await blobToBase64(blob);
    var savedPublic = false;

    // 1) A lasting copy in the phone's Documents/HomeoStore folder (visible in the Files app).
    try {
      await Filesystem.writeFile({ path: 'HomeoStore/' + fname, data: data, directory: 'DOCUMENTS', recursive: true });
      savedPublic = true;
    } catch (e) {
      console.warn('[HomeoNative] Documents write failed, will share only:', e && e.message);
    }

    // 2) Share sheet so the file can go to Drive, WhatsApp, e-mail, Nearby Share, a PC...
    var shared = false;
    try {
      var cached = await Filesystem.writeFile({ path: 'share/' + fname, data: data, directory: 'CACHE', recursive: true });
      var Share = available('Share') && plugin('Share');
      if (Share && cached && cached.uri) {
        await Share.share({ title: fname, files: [cached.uri], dialogTitle: fname });
        shared = true;
      }
    } catch (e) {
      // User closing the share sheet rejects too; that's fine if the Documents copy exists.
      console.warn('[HomeoNative] share:', e && e.message);
    }
    if (!savedPublic && !shared) throw new Error('Could not save ' + fname);
    if (savedPublic && window.UI && typeof window.UI.toast === 'function') {
      try { window.UI.toast('Saved to Documents/HomeoStore/' + fname); } catch (e) {}
    }
    return true;
  }

  /* Collect the print rules that apply to the invoice markup (.pr …) plus the @page size. */
  function printCSS() {
    var out = [];
    var sheets = document.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules;
      try { rules = sheets[i].cssRules; } catch (e) { continue; }
      if (!rules) continue;
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j];
        if (r.type === 1 && /(^|[\s,>+~])\.pr([\s.,:{>+~\[]|$)/.test(r.selectorText || '')) out.push(r.cssText);
        else if (r.type === 6) out.push(r.cssText); // @page
      }
    }
    return out.join('\n');
  }

  async function print(innerHtml) {
    var Printer = available('HomeoPrint') && plugin('HomeoPrint');
    if (!Printer) { window.print(); return; }
    var thermal = /class="pr thermal"/.test(innerHtml);
    var title = 'HomeoStore invoice';
    var m = /<b>([^<]{1,60})<\/b>/.exec(innerHtml);
    if (m) title = m[1];
    var html = '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + title + '</title><style>html,body{margin:0;padding:0;background:#fff;color:#000}' +
      (thermal ? '' : 'body{padding:0}') + '\n' + printCSS() + '</style></head><body>' + innerHtml + '</body></html>';
    try {
      await Printer.print({ html: html, jobName: title, thermal: thermal });
    } catch (e) {
      console.warn('[HomeoNative] print failed:', e && e.message);
      if (window.UI && typeof window.UI.toast === 'function') window.UI.toast((e && e.message) || 'Print failed', 'error');
    }
  }

  window.HomeoNative = { platform: 'android', saveFile: saveFile, print: print };
  document.documentElement.classList.add('native-android');
})();
