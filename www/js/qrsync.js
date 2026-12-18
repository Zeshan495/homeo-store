/* HomeoStore — QR sync (animated multi-frame QR), file backup/restore. window.QRSync
 * Frame text: HS1|<sid>|<i>|<n>|<c>|<chunk>   (i is 1-based, c = g (gzip) | n (none))
 */
(function () {
  'use strict';
  // ~1000 per SPEC; 900 keeps frames at QR version <=21, which phone cameras read reliably
  // (jsQR also fails on version 23 symbols, see renderFrame).
  var CHUNK = 900;
  var SPEEDS = [{ ms: 250, k: 'speedFast' }, { ms: 350, k: 'speedNormal' }, { ms: 600, k: 'speedSlow' }, { ms: 1000, k: 'speedVerySlow' }];

  function T(k, v) { return window.I18N ? I18N.t(k, v) : k; }
  function esc(s) { return window.UI ? UI.esc(s) : String(s); }
  function icon(n, c) { return window.UI ? UI.icon(n, c) : ''; }

  /* ---------------- encoding ---------------- */
  function bytesToB64(bytes) {
    var s = '', step = 0x8000;
    for (var i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(s);
  }
  function b64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function gzip(str) {
    var stream = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function gunzip(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  function randomSid() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', s = '';
    var r = new Uint8Array(6);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : r.forEach(function (_, i) { r[i] = Math.random() * 256; });
    for (var i = 0; i < 6; i++) s += a[r[i] % a.length];
    return s;
  }

  async function encodePayload(payload) {
    var json = JSON.stringify(payload);
    var c = 'n', b64;
    if (typeof CompressionStream === 'function') {
      try { b64 = bytesToB64(await gzip(json)); c = 'g'; } catch (e) { b64 = null; }
    }
    if (!b64) b64 = bytesToB64(new TextEncoder().encode(json));
    var sid = randomSid();
    var n = Math.max(1, Math.ceil(b64.length / CHUNK));
    var frames = [];
    for (var i = 0; i < n; i++) frames.push('HS1|' + sid + '|' + (i + 1) + '|' + n + '|' + c + '|' + b64.slice(i * CHUNK, (i + 1) * CHUNK));
    return { sid: sid, frames: frames, compressed: c === 'g', jsonBytes: new TextEncoder().encode(json).length, b64Length: b64.length };
  }

  async function decodeChunks(chunks, c) {
    var b64 = chunks.join('');
    var bytes = b64ToBytes(b64);
    var text;
    if (c === 'g') {
      if (typeof DecompressionStream !== 'function') throw new Error(T('errNoDecompress'));
      text = await gunzip(bytes);
    } else text = new TextDecoder().decode(bytes);
    var payload = JSON.parse(text);
    if (!payload || payload.app !== 'homeostore') throw new Error(T('errNotHomeo'));
    return payload;
  }

  function parseFrame(text) {
    if (typeof text !== 'string' || text.indexOf('HS1|') !== 0) return null;
    var p = text.split('|');
    if (p.length < 6) return null;
    var i = parseInt(p[2], 10), n = parseInt(p[3], 10);
    if (!(i >= 1 && n >= 1 && i <= n) || (p[4] !== 'g' && p[4] !== 'n')) return null;
    return { sid: p[1], i: i, n: n, c: p[4], chunk: p.slice(5).join('|') };
  }

  function renderFrame(canvas, text) {
    var qr = qrcode(0, 'L');
    qr.addData(text);
    qr.make();
    if (qr.getModuleCount() === 109) {
      // jsQR cannot decode version 23 symbols; bump to version 24
      qr = qrcode(24, 'L'); qr.addData(text); qr.make();
    }
    var count = qr.getModuleCount();
    var quiet = 4;
    var total = count + quiet * 2;
    var cell = Math.max(3, Math.floor(820 / total));
    var size = total * cell;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000000';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
      }
    }
    return count;
  }

  /* ---------------- state ---------------- */
  var root = null;
  var sender = { frames: [], idx: 0, timer: null, playing: true, speed: 350, exportedAt: 0 };
  var recv = null;            // { sid, n, c, chunks: {}, got }
  var cam = { stream: null, raf: 0, canvas: null, ctx: null, video: null };
  var pending = null;         // { payload, stats, source }

  function resetRecv() { recv = null; }

  function stopSender() { if (sender.timer) { clearInterval(sender.timer); sender.timer = null; } }
  function stopCamera() {
    if (cam.raf) cancelAnimationFrame(cam.raf);
    cam.raf = 0;
    if (cam.stream) cam.stream.getTracks().forEach(function (tr) { tr.stop(); });
    cam.stream = null;
    if (cam.video) cam.video.srcObject = null;
  }

  /* ---------------- receiver core ---------------- */
  async function acceptFrame(text) {
    var f = parseFrame(text);
    if (!f) return { status: 'ignored' };
    if (!recv || recv.sid !== f.sid || recv.n !== f.n) {
      if (recv && recv.got && recv.sid !== f.sid) toastSafe(T('newSession'));
      recv = { sid: f.sid, n: f.n, c: f.c, chunks: {}, got: 0 };
      drawRecvGrid();
    }
    if (recv.chunks[f.i] != null) return { status: 'duplicate', got: recv.got, n: recv.n };
    recv.chunks[f.i] = f.chunk;
    recv.got++;
    updateRecvProgress(f.i);
    if (recv.got < recv.n) return { status: 'progress', got: recv.got, n: recv.n };
    stopCamera();
    var list = [];
    for (var i = 1; i <= recv.n; i++) list.push(recv.chunks[i]);
    try {
      var payload = await decodeChunks(list, recv.c);
      await preparePreview(payload, 'qr');
      return { status: 'complete', got: recv.got, n: recv.n };
    } catch (e) {
      console.error(e);
      showRecvError(T('errDecode') + ' ' + (e.message || ''));
      resetRecv();
      return { status: 'error', error: e.message };
    }
  }

  function toastSafe(m, type) { if (window.UI) UI.toast(m, type); }

  async function preparePreview(payload, source) {
    var stats = await DB.bulkMerge(payload, { dryRun: true });
    pending = { payload: payload, stats: stats, source: source };
    renderPreview();
  }

  async function doMerge() {
    if (!pending) return null;
    var stats = await DB.bulkMerge(pending.payload);
    await DB.setSetting('lastSyncAt', Date.now());
    var changed = 0;
    Object.keys(stats).forEach(function (k) { changed += stats[k].inserted + stats[k].updated; });
    pending = null;
    resetRecv();
    if (window.UI && UI.afterMerge) await UI.afterMerge();
    toastSafe(T('mergedN', { n: changed }));
    if (root) renderTab(state.tab);
    return stats;
  }

  /* ---------------- UI ---------------- */
  var state = { tab: 'send', mode: 'all' };

  async function mount(el) {
    root = el;
    var s = await DB.getSettings();
    root.innerHTML =
      '<p class="muted" style="max-width:68ch;margin:4px 0 14px">' + esc(T('syncIntro')) + '</p>' +
      '<div class="tabs" role="tablist" aria-label="' + esc(T('nav_sync')) + '">' +
        ['send', 'receive', 'file'].map(function (k) { return '<button role="tab" type="button" data-qtab="' + k + '" aria-selected="' + (state.tab === k) + '">' + esc(T('sync_' + k)) + '</button>'; }).join('') +
      '</div>' +
      '<div id="qs-body"></div>';
    root.addEventListener('click', function (e) {
      var tb = e.target.closest('[data-qtab]');
      if (tb) { state.tab = tb.getAttribute('data-qtab'); $$('[data-qtab]').forEach(function (b) { b.setAttribute('aria-selected', String(b === tb)); }); renderTab(state.tab); }
    });
    root._lastSync = s.lastSyncAt;
    renderTab(pending ? 'receive' : state.tab);
  }
  function unmount() { stopSender(); stopCamera(); root = null; }
  function $(s, r) { return (r || root || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || root || document).querySelectorAll(s)); }

  async function renderTab(tab) {
    stopSender(); stopCamera();
    if (!root) return;
    state.tab = tab;
    $$('[data-qtab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-qtab') === tab)); });
    var body = $('#qs-body');
    if (pending && tab !== 'send') { renderPreview(); return; }
    if (tab === 'send') await renderSend(body);
    else if (tab === 'receive') renderReceive(body);
    else renderFile(body);
  }

  async function renderSend(body) {
    var s = await DB.getSettings();
    var last = Number(s.lastSyncAt) || 0;
    body.innerHTML =
      '<section class="panel">' +
        '<div class="radio-cards" role="radiogroup" aria-label="' + esc(T('whatToSend')) + '">' +
          '<label class="radio-card"><input type="radio" name="qs-mode" value="all"' + (state.mode === 'all' ? ' checked' : '') + '><span><strong>' + esc(T('sendAll')) + '</strong><br><span class="small muted">' + esc(T('sendAllHint')) + '</span></span></label>' +
          '<label class="radio-card"><input type="radio" name="qs-mode" value="since"' + (state.mode === 'since' ? ' checked' : '') + (last ? '' : ' disabled') + '><span><strong>' + esc(T('sendChanges')) + '</strong><br><span class="small muted">' + esc(last ? T('sinceDate', { date: UI.fmtDateTime(last) }) : T('neverSynced')) + '</span></span></label>' +
        '</div>' +
        '<div class="row" style="margin-top:14px"><button class="btn primary" type="button" id="qs-gen">' + icon('qr', 'sm') + esc(T('makeQr')) + '</button><span class="muted small" id="qs-info"></span></div>' +
      '</section>' +
      '<section class="panel section" id="qs-stage" hidden></section>';
    $$('input[name="qs-mode"]', body).forEach(function (r) { r.addEventListener('change', function () { state.mode = r.value; }); });
    $('#qs-gen', body).addEventListener('click', async function () {
      var btn = this; btn.disabled = true;
      try {
        var payload = await DB.exportAll(state.mode === 'since' ? last : 0);
        var count = 0;
        Object.keys(payload.stores).forEach(function (k) { count += payload.stores[k].length; });
        if (!count) { $('#qs-info', body).textContent = T('nothingToSend'); btn.disabled = false; return; }
        var enc = await encodePayload(payload);
        sender.frames = enc.frames; sender.idx = 0; sender.playing = true; sender.exportedAt = payload.exportedAt;
        $('#qs-info', body).textContent = T('qrStats', { records: count, kb: (enc.jsonBytes / 1024).toFixed(1), n: enc.frames.length }) + (enc.compressed ? '' : ' ' + T('uncompressed'));
        showStage(enc.frames.length > 80);
      } catch (e) { console.error(e); toastSafe(e.message || String(e), 'error'); }
      btn.disabled = false;
    });
  }

  function showStage(tooBig) {
    var st = $('#qs-stage');
    st.hidden = false;
    st.innerHTML =
      (tooBig ? '<div class="banner">' + icon('alert') + '<div class="grow">' + esc(T('qrTooBig')) + '</div></div>' : '') +
      '<div class="qr-stage">' +
        '<div class="qr-box"><canvas id="qs-canvas" width="400" height="400" role="img" aria-label="' + esc(T('qrAria')) + '"></canvas></div>' +
        '<div class="frame-counter" aria-live="off" id="qs-counter"></div>' +
        '<div class="qr-controls">' +
          '<button class="btn icon" type="button" id="qs-prev" aria-label="' + esc(T('prevFrame')) + '">' + icon('prev', 'flip') + '</button>' +
          '<button class="btn" type="button" id="qs-play"></button>' +
          '<button class="btn icon" type="button" id="qs-next" aria-label="' + esc(T('nextFrame')) + '">' + icon('next', 'flip') + '</button>' +
          '<label class="sr-only" for="qs-speed">' + esc(T('speed')) + '</label>' +
          '<select class="input" id="qs-speed" style="width:auto">' + SPEEDS.map(function (s) { return '<option value="' + s.ms + '"' + (s.ms === sender.speed ? ' selected' : '') + '>' + esc(T(s.k)) + '</option>'; }).join('') + '</select>' +
        '</div>' +
        '<p class="small muted" style="text-align:center;max-width:52ch">' + esc(T('qrHowTo')) + '</p>' +
        '<button class="btn" type="button" id="qs-done">' + icon('check', 'sm') + esc(T('markSynced')) + '</button>' +
      '</div>';
    var canvas = $('#qs-canvas');
    function draw() {
      renderFrame(canvas, sender.frames[sender.idx]);
      $('#qs-counter').textContent = T('frameOf', { i: sender.idx + 1, n: sender.frames.length });
    }
    function playBtn() {
      $('#qs-play').innerHTML = sender.playing ? icon('pause', 'sm') + esc(T('pause')) : icon('play', 'sm') + esc(T('play'));
    }
    function start() {
      stopSender();
      if (sender.playing && sender.frames.length > 1) sender.timer = setInterval(function () { sender.idx = (sender.idx + 1) % sender.frames.length; draw(); }, sender.speed);
    }
    draw(); playBtn(); start();
    $('#qs-play').addEventListener('click', function () { sender.playing = !sender.playing; playBtn(); start(); });
    $('#qs-prev').addEventListener('click', function () { sender.playing = false; playBtn(); start(); sender.idx = (sender.idx - 1 + sender.frames.length) % sender.frames.length; draw(); });
    $('#qs-next').addEventListener('click', function () { sender.playing = false; playBtn(); start(); sender.idx = (sender.idx + 1) % sender.frames.length; draw(); });
    $('#qs-speed').addEventListener('change', function (e) { sender.speed = +e.target.value; start(); });
    $('#qs-done').addEventListener('click', async function () {
      await DB.setSetting('lastSyncAt', sender.exportedAt || Date.now());
      toastSafe(T('markedSynced'));
      renderTab('send');
    });
  }

  function renderReceive(body) {
    body.innerHTML =
      '<section class="panel">' +
        '<div class="row" style="margin-bottom:14px">' +
          '<button class="btn primary" type="button" id="qr-cam">' + icon('camera', 'sm') + esc(T('startCamera')) + '</button>' +
          '<label class="btn" for="qr-img" style="cursor:pointer">' + icon('image', 'sm') + esc(T('scanImage')) + '</label>' +
          '<input type="file" id="qr-img" accept="image/*" multiple hidden>' +
          '<button class="btn ghost" type="button" id="qr-stop" hidden>' + esc(T('stopCamera')) + '</button>' +
        '</div>' +
        '<div id="qr-error"></div>' +
        '<div class="scan-video-wrap" id="qr-videowrap" hidden><video id="qr-video" playsinline muted></video><div class="reticle" aria-hidden="true"></div></div>' +
        '<div style="margin-top:16px"><div class="row between small"><span id="qr-status">' + esc(T('waitingFrames')) + '</span><span class="num" id="qr-count"></span></div>' +
        '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="qr-prog" style="margin:6px 0 10px"><span></span></div>' +
        '<div class="frame-grid" id="qr-grid" aria-hidden="true"></div></div>' +
        '<p class="small muted" style="margin-top:12px">' + esc(T('receiveHint')) + '</p>' +
      '</section>';
    cam.video = $('#qr-video', body);
    drawRecvGrid();
    $('#qr-cam', body).addEventListener('click', startCamera);
    $('#qr-stop', body).addEventListener('click', function () { stopCamera(); $('#qr-videowrap').hidden = true; $('#qr-stop').hidden = true; $('#qr-cam').hidden = false; });
    $('#qr-img', body).addEventListener('change', async function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      var found = 0;
      for (var i = 0; i < files.length; i++) {
        var txt = await decodeImageFile(files[i]);
        if (txt) { found++; var r = await acceptFrame(txt); if (r.status === 'complete') break; }
      }
      if (!found) showRecvError(T('noQrInImage'));
      e.target.value = '';
    });
  }

  function showRecvError(msg) {
    var el = $('#qr-error');
    if (el) el.innerHTML = '<div class="banner">' + icon('alert') + '<div class="grow">' + esc(msg) + '</div></div>';
    else toastSafe(msg, 'error');
  }

  async function startCamera() {
    $('#qr-error').innerHTML = '';
    if (!window.isSecureContext) { showRecvError(T('errInsecure')); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { showRecvError(T('errNoCamera')); return; }
    try {
      cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) {
      var n = e && e.name;
      showRecvError(n === 'NotAllowedError' || n === 'SecurityError' ? T('errCamDenied') : n === 'NotFoundError' || n === 'OverconstrainedError' ? T('errNoCamera') : T('errCamGeneric') + ' ' + (e.message || n || ''));
      return;
    }
    if (!root) { stopCamera(); return; }
    $('#qr-videowrap').hidden = false; $('#qr-stop').hidden = false; $('#qr-cam').hidden = true;
    var v = cam.video;
    v.srcObject = cam.stream;
    try { await v.play(); } catch (e) {}
    cam.canvas = cam.canvas || document.createElement('canvas');
    cam.ctx = cam.ctx || cam.canvas.getContext('2d', { willReadFrequently: true });
    var busy = false;
    function tick() {
      if (!cam.stream) return;
      cam.raf = requestAnimationFrame(tick);
      if (busy || v.readyState < 2 || !v.videoWidth) return;
      var scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
      var w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
      if (cam.canvas.width !== w) { cam.canvas.width = w; cam.canvas.height = h; }
      cam.ctx.drawImage(v, 0, 0, w, h);
      var img = cam.ctx.getImageData(0, 0, w, h);
      var code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        busy = true;
        acceptFrame(code.data).then(function () { busy = false; }, function () { busy = false; });
      }
    }
    tick();
  }

  function decodeImageFile(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var tries = [1, 0.5, 2];
        var out = null;
        for (var k = 0; k < tries.length && !out; k++) {
          var sc = Math.min(tries[k], 2000 / Math.max(img.naturalWidth, img.naturalHeight));
          var w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
          if (code && code.data) out = code.data;
        }
        URL.revokeObjectURL(url);
        resolve(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  function drawRecvGrid() {
    var g = $('#qr-grid');
    if (!g) return;
    if (!recv) { g.innerHTML = ''; updateRecvProgress(); return; }
    var h = '';
    for (var i = 1; i <= recv.n; i++) h += '<span class="' + (recv.chunks[i] != null ? 'got' : '') + '" data-fi="' + i + '">' + (recv.n <= 99 ? i : '') + '</span>';
    g.innerHTML = h;
    updateRecvProgress();
  }
  function updateRecvProgress(i) {
    var prog = $('#qr-prog');
    if (!prog) return;
    var pc = recv ? Math.round(recv.got / recv.n * 100) : 0;
    prog.firstElementChild.style.width = pc + '%';
    prog.setAttribute('aria-valuenow', String(pc));
    $('#qr-count').textContent = recv ? T('framesOf', { got: recv.got, n: recv.n }) : '';
    $('#qr-status').textContent = recv ? (recv.got >= recv.n ? T('decoding') : T('receiving')) : T('waitingFrames');
    if (i) { var cell = $('[data-fi="' + i + '"]'); if (cell) cell.classList.add('got'); }
  }

  function renderPreview() {
    if (!root || !pending) return;
    var body = $('#qs-body');
    var p = pending.payload, st = pending.stats;
    var rows = DB.STORES.filter(function (k) { return st[k]; }).map(function (k) {
      return '<tr><td>' + esc(T('store_' + k)) + '</td><td class="num">' + st[k].inserted + '</td><td class="num">' + st[k].updated + '</td><td class="num">' + st[k].skipped + '</td></tr>';
    }).join('');
    body.innerHTML =
      '<section class="panel">' +
        '<h2 style="margin-bottom:6px">' + esc(T('readyToMerge')) + '</h2>' +
        '<p class="muted">' + esc(T('fromDevice', { id: p.deviceId || '?', date: UI.fmtDateTime(p.exportedAt) })) + '</p>' +
        '<div class="table-wrap"><table class="table preview-table"><thead><tr><th>' + esc(T('data')) + '</th><th class="num">' + esc(T('newRecords')) + '</th><th class="num">' + esc(T('updatedRecords')) + '</th><th class="num">' + esc(T('unchanged')) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
        '<p class="small muted" style="margin-top:10px">' + esc(T('mergeRule')) + '</p>' +
        '<div class="row end" style="margin-top:12px"><button class="btn ghost" type="button" id="pv-cancel">' + esc(T('cancel')) + '</button><button class="btn primary" type="button" id="pv-merge">' + icon('check', 'sm') + esc(T('merge')) + '</button></div>' +
      '</section>';
    $('#pv-cancel', body).addEventListener('click', function () { pending = null; resetRecv(); renderTab(state.tab === 'send' ? 'receive' : state.tab); });
    $('#pv-merge', body).addEventListener('click', async function () {
      this.disabled = true;
      try { await doMerge(); } catch (e) { console.error(e); toastSafe(e.message || String(e), 'error'); this.disabled = false; }
    });
  }

  function renderFile(body) {
    var canShare = !!(navigator.canShare && window.File && (function () { try { return navigator.canShare({ files: [new File(['x'], 'x.json', { type: 'application/json' })] }); } catch (e) { return false; } })());
    body.innerHTML =
      '<div class="grid g2">' +
        '<section class="panel"><h2 style="margin-bottom:6px">' + esc(T('backupTitle')) + '</h2><p class="muted">' + esc(T('backupHint')) + '</p>' +
          '<div class="row"><button class="btn primary" type="button" id="fb-dl">' + icon('download', 'sm') + esc(T('downloadBackup')) + '</button>' +
          (canShare ? '<button class="btn" type="button" id="fb-share">' + icon('share', 'sm') + esc(T('shareBackup')) + '</button>' : '') + '</div></section>' +
        '<section class="panel"><h2 style="margin-bottom:6px">' + esc(T('restoreTitle')) + '</h2><p class="muted">' + esc(T('restoreHint')) + '</p>' +
          '<label class="btn" for="fb-file" style="cursor:pointer">' + icon('upload', 'sm') + esc(T('chooseFile')) + '</label><input type="file" id="fb-file" accept=".json,application/json" hidden></section>' +
      '</div>';
    async function build() {
      var payload = await DB.exportAll(0);
      var name = 'homeostore-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      return { name: name, blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }) };
    }
    $('#fb-dl', body).addEventListener('click', async function () {
      var f = await build();
      await UI.saveFile(f.name, f.blob);
      await DB.setSetting('lastBackupAt', Date.now());
      toastSafe(T('backupSaved'));
    });
    var sh = $('#fb-share', body);
    if (sh) sh.addEventListener('click', async function () {
      var f = await build();
      try {
        await navigator.share({ files: [new File([f.blob], f.name, { type: 'application/json' })], title: 'HomeoStore backup' });
        await DB.setSetting('lastBackupAt', Date.now());
      } catch (e) { if (e && e.name !== 'AbortError') toastSafe(T('shareFailed'), 'error'); }
    });
    $('#fb-file', body).addEventListener('change', async function (e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        var payload = JSON.parse(await file.text());
        if (!payload || payload.app !== 'homeostore') throw new Error(T('errNotHomeo'));
        await preparePreview(payload, 'file');
      } catch (err) { toastSafe(T('errBadFile') + ' ' + (err.message || ''), 'error'); }
    });
  }

  window.QRSync = {
    CHUNK: CHUNK,
    encodePayload: encodePayload,
    decodeChunks: decodeChunks,
    parseFrame: parseFrame,
    renderFrame: renderFrame,
    mount: mount,
    unmount: unmount,
    merge: doMerge,
    _acceptFrame: acceptFrame,
    _sender: sender,
    get _recv() { return recv; },
    get _pending() { return pending; }
  };
})();
