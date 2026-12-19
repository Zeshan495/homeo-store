/* HomeoStore — application: shell, router, screens, invoicing, printing */
(function () {
  'use strict';

  /* =====================================================================
   * Helpers
   * ===================================================================== */
  var t = function (k, v) { return I18N.t(k, v); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function icon(name, cls) { return '<svg class="i ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : (d === undefined ? 0 : d); }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function debounce(fn, ms) { var h; return function () { var a = arguments, c = this; clearTimeout(h); h = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  function isUr() { return I18N.lang === 'ur'; }
  function locale() { return isUr() ? 'ur-PK' : 'en-GB'; }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; }

  var S = {
    settings: null,
    meds: [], medById: {},
    cleanup: null,
    route: null,
    cart: null,
    medLimit: 60
  };

  function fmtNumber(n) {
    var v = Number(n) || 0;
    var frac = Math.abs(v % 1) > 0.0001;
    return v.toLocaleString('en-US', { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 });
  }
  function money(n) {
    var c = (S.settings && S.settings.currency) || 'Rs';
    var v = Number(n) || 0;
    return '<span class="money">' + (v < 0 ? '−' : '') + esc(c) + '\u00a0' + fmtNumber(Math.abs(v)) + '</span>';
  }
  function moneyText(n) {
    var c = (S.settings && S.settings.currency) || 'Rs';
    return c + ' ' + fmtNumber(n);
  }
  function fmtDate(d) {
    if (!d) return '';
    var x = new Date(d);
    if (isNaN(x)) return '';
    try { return x.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', numberingSystem: 'latn' }); }
    catch (e) { return x.toDateString(); }
  }
  function fmtDateTime(d) {
    if (!d) return '';
    var x = new Date(d);
    if (isNaN(x)) return '';
    try { return x.toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' }); }
    catch (e) { return x.toString(); }
  }
  function fmtMonth(ym) {
    if (!ym) return '';
    var p = String(ym).split('-');
    var d = new Date(+p[0], (+p[1] || 1) - 1, 1);
    try { return d.toLocaleDateString(locale(), { month: 'short', year: 'numeric', numberingSystem: 'latn' }); } catch (e) { return ym; }
  }
  function startOfDay(d) { var x = d ? new Date(d) : new Date(); x.setHours(0, 0, 0, 0); return x.getTime(); }
  function isoDate(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2); }
  function parseISODate(s) { var p = String(s).split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1).getTime(); }

  /* Urdu/English search normalisation */
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u200C\u200D\u0640]/g, '')
      .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ۀ/g, 'ہ').replace(/ه/g, 'ہ').replace(/ة/g, 'ہ')
      .replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
  }
  function matchesAll(hay, q) {
    var toks = norm(q).split(' ').filter(Boolean);
    for (var i = 0; i < toks.length; i++) if (hay.indexOf(toks[i]) < 0) return false;
    return true;
  }

  var FORMS = ['Dilution', 'Mother Tincture', 'Globules/Pills', 'Tablets', 'Biochemic Tablets', 'Drops', 'Ointment', 'Syrup', 'Oil', 'Other'];
  var BRANDS = ['SBL', 'Schwabe/Dr. Willmar Schwabe', 'Dr. Reckeweg', 'Masood', 'BM Brothers', 'Kent', "Lord's", 'Bakson', 'Other'];
  var POTENCIES = ['Q', '3X', '6X', '12X', '30X', '6C', '30C', '200C', '1M', '10M', 'CM', 'LM1'];
  var MED_TYPES = ['single', 'mother-tincture', 'biochemic', 'bach-flower', 'patent'];
  var PAY_METHODS = ['Cash', 'Card', 'JazzCash', 'EasyPaisa', 'Bank', 'Credit'];
  var TYPE_TO_FORM = { 'single': 'Dilution', 'mother-tincture': 'Mother Tincture', 'biochemic': 'Biochemic Tablets', 'bach-flower': 'Drops', 'patent': 'Other' };

  /* Seed "potencies" may hold product forms for patent items (e.g. "Syrup", "Oil").
   * Split them so forms are never shown as if they were potencies. */
  var POTENCY_RE = /^(Q|MT|\d+(\.\d+)?\s*(X|C|CH|DH|D|K|M)|\d*M|CM|MM|LM\s*\d+|0\/\d+)$/i;
  function canonicalForm(x) {
    var lx = String(x).trim().toLowerCase();
    for (var i = 0; i < FORMS.length; i++) if (FORMS[i].toLowerCase() === lx) return FORMS[i];
    if (/cream|gel|balm/.test(lx)) return 'Ointment';
    if (/tab/.test(lx)) return 'Tablets';
    if (/drop/.test(lx)) return 'Drops';
    if (/pill|globule/.test(lx)) return 'Globules/Pills';
    return null;
  }
  function medPotForms(m) {
    var pot = [], forms = [];
    (m && m.potencies || []).forEach(function (x) {
      x = String(x).trim();
      if (!x) return;
      if (POTENCY_RE.test(x)) pot.push(x); else forms.push(x);
    });
    return { pot: pot, forms: forms };
  }
  function medDefaultForm(m) {
    var pf = medPotForms(m);
    for (var i = 0; i < pf.forms.length; i++) { var f = canonicalForm(pf.forms[i]); if (f) return f; }
    return TYPE_TO_FORM[m.type] || 'Dilution';
  }
  function formLabel(f) { return t('form_' + f) || f; }
  function payLabel(m) { return t('pay_' + m) || m; }
  function typeLabel(ty) { return t('type_' + ty) || ty; }

  /* =====================================================================
   * Toasts, modal, drawer, confirm, forms
   * ===================================================================== */
  function toast(msg, type) {
    var host = $('#toasts');
    var n = el('<div class="toast ' + (type === 'error' ? 'err' : '') + '">' + icon(type === 'error' ? 'alert' : 'check', 'sm') + '<span>' + esc(msg) + '</span></div>');
    host.appendChild(n);
    setTimeout(function () { n.classList.add('out'); setTimeout(function () { n.remove(); }, 220); }, type === 'error' ? 5200 : 3000);
  }

  var modalStack = null;
  var modalGen = 0;
  function openModal(opts) {
    closeModal(true);
    modalGen++; // cancels a pending hide from a modal that is still animating out
    var m = $('#modal'), bd = $('#modal-backdrop');
    m.className = 'modal ' + (opts.size || '');
    m.innerHTML = '<div class="modal-head"><h2 id="modal-title">' + esc(opts.title) + '</h2>' +
      '<button class="btn icon ghost" type="button" data-close aria-label="' + esc(t('close')) + '">' + icon('x') + '</button></div>' +
      '<div class="modal-body">' + (opts.body || '') + '</div>' +
      (opts.foot ? '<div class="modal-foot">' + opts.foot + '</div>' : '');
    m.hidden = false;
    var prevFocus = document.activeElement;
    modalStack = { onClose: opts.onClose, prevFocus: prevFocus };
    requestAnimationFrame(function () { m.classList.add('open'); bd.classList.add('open'); });
    $$('[data-close]', m).forEach(function (b) { b.addEventListener('click', function () { closeModal(); }); });
    bd.onclick = function () { closeModal(); };
    if (opts.onOpen) opts.onOpen(m);
    setTimeout(function () {
      var f = $('[autofocus]', m) || $('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea', m) || $('.modal-foot .btn.primary', m);
      if (f) f.focus();
    }, 60);
    return { el: m, close: closeModal };
  }
  function closeModal(silent) {
    var m = $('#modal'), bd = $('#modal-backdrop');
    if (!m || m.hidden) return;
    m.classList.remove('open'); bd.classList.remove('open');
    var st = modalStack; modalStack = null;
    if (silent) { m.hidden = true; m.innerHTML = ''; }
    else { var gen = ++modalGen; setTimeout(function () { if (gen === modalGen && !m.classList.contains('open')) { m.hidden = true; m.innerHTML = ''; } }, 200); }
    if (st && st.onClose) st.onClose();
    if (!silent && st && st.prevFocus && st.prevFocus.focus && document.contains(st.prevFocus)) st.prevFocus.focus();
  }

  function confirmDialog(o) {
    return new Promise(function (resolve) {
      var done = false;
      var typed = o.typed;
      var body = '<p>' + esc(o.message || '') + '</p>' +
        (typed ? '<div class="field"><label for="cf-typed">' + esc(t('typeToConfirm', { word: typed })) + '</label><input class="input" id="cf-typed" autocomplete="off" autocapitalize="characters"></div>' : '');
      var foot = '<button class="btn ghost" type="button" data-close>' + esc(t('cancel')) + '</button>' +
        '<button class="btn ' + (o.danger ? 'danger solid' : 'primary') + '" type="button" id="cf-ok"' + (typed ? ' disabled' : '') + '>' + esc(o.confirmText || t('confirm')) + '</button>';
      openModal({
        title: o.title || t('areYouSure'), body: body, foot: foot, size: 'sm',
        onClose: function () { if (!done) { done = true; resolve(false); } },
        onOpen: function (m) {
          var ok = $('#cf-ok', m);
          if (typed) {
            var inp = $('#cf-typed', m);
            inp.addEventListener('input', function () { ok.disabled = inp.value.trim().toUpperCase() !== typed.toUpperCase(); });
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !ok.disabled) ok.click(); });
          }
          ok.addEventListener('click', function () { done = true; resolve(true); closeModal(); });
          if (!typed) setTimeout(function () { ok.focus(); }, 70);
        }
      });
    });
  }

  /* Generic form builder.
   * field: {name,label,type,required,min,step,options:[{v,l}],placeholder,hint,span,list,ur,rows} */
  function fieldHTML(f, val) {
    var id = 'f-' + f.name;
    var v = val == null ? (f.value == null ? '' : f.value) : val;
    var req = f.required ? ' required aria-required="true"' : '';
    var cls = 'field' + (f.span === 'all' ? ' span-all' : f.span === 2 ? ' span2' : '');
    var ph = f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '';
    var urc = f.ur ? ' ur-input' : '';
    var dir = f.ur ? ' dir="rtl" lang="ur"' : '';
    var input;
    if (f.type === 'checkbox') {
      return '<div class="' + cls + '"><label class="check"><input type="checkbox" id="' + id + '" name="' + f.name + '"' + (v ? ' checked' : '') + '> <span>' + esc(f.label) + '</span></label>' + (f.hint ? '<span class="hint">' + esc(f.hint) + '</span>' : '') + '</div>';
    }
    if (f.type === 'select') {
      input = '<select class="input" id="' + id + '" name="' + f.name + '"' + req + '>' + f.options.map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (String(o.v) === String(v) ? ' selected' : '') + '>' + esc(o.l) + '</option>';
      }).join('') + '</select>';
    } else if (f.type === 'textarea' || f.type === 'lines') {
      var tv = Array.isArray(v) ? v.join('\n') : v;
      input = '<textarea class="input' + urc + '" id="' + id + '" name="' + f.name + '" rows="' + (f.rows || 3) + '"' + req + ph + dir + '>' + esc(tv) + '</textarea>';
    } else {
      var type = f.type === 'number' ? 'number' : (f.type || 'text');
      var extra = '';
      if (f.type === 'number') extra += ' inputmode="decimal" step="' + (f.step || 'any') + '"' + (f.min != null ? ' min="' + f.min + '"' : '');
      if (f.list) extra += ' list="' + id + '-list" autocomplete="off"';
      var sv = Array.isArray(v) ? v.join(', ') : v;
      input = '<input class="input' + urc + '" type="' + type + '" id="' + id + '" name="' + f.name + '" value="' + esc(sv) + '"' + req + ph + extra + dir + '>';
      if (f.list) input += '<datalist id="' + id + '-list">' + f.list.map(function (o) { return '<option value="' + esc(o) + '">'; }).join('') + '</datalist>';
    }
    return '<div class="' + cls + '"><label for="' + id + '"' + (f.required ? ' class="req"' : '') + '>' + esc(f.label) + '</label>' + input +
      (f.hint ? '<span class="hint">' + esc(f.hint) + '</span>' : '') + '<span class="err" id="' + id + '-err"></span></div>';
  }

  function readForm(form, fields) {
    var out = {}, firstBad = null;
    fields.forEach(function (f) {
      var inp = form.elements[f.name];
      if (!inp) return;
      var wrap = inp.closest('.field');
      var errEl = wrap && $('.err', wrap);
      var v;
      if (f.type === 'checkbox') v = inp.checked;
      else if (f.type === 'number') v = inp.value === '' ? null : num(inp.value, NaN);
      else if (f.type === 'lines') v = inp.value.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      else if (f.type === 'csv') v = inp.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      else v = inp.value.trim();
      var err = '';
      if (f.required && (v === '' || v == null || (Array.isArray(v) && !v.length))) err = t('errRequired');
      else if (f.type === 'number' && v != null && !isFinite(v)) err = t('errNumber');
      else if (f.type === 'number' && v != null && f.min != null && v < f.min) err = t('errMin', { min: f.min });
      if (wrap) wrap.classList.toggle('invalid', !!err);
      if (errEl) errEl.textContent = err;
      if (err && !firstBad) firstBad = inp;
      out[f.name] = v;
    });
    if (firstBad) { firstBad.focus(); return null; }
    return out;
  }

  function formModal(o) {
    var vals = o.values || {};
    var body = '<form id="fm" novalidate><div class="grid ' + (o.cols === 1 ? '' : 'g2') + '">' +
      o.fields.map(function (f) { return fieldHTML(f, vals[f.name]); }).join('') + '</div>' + (o.extra || '') + '<button type="submit" hidden></button></form>';
    var foot = (o.deleteText ? '<button class="btn danger" type="button" id="fm-del">' + icon('trash', 'sm') + esc(o.deleteText) + '</button><span class="grow"></span>' : '') +
      '<button class="btn ghost" type="button" data-close>' + esc(t('cancel')) + '</button>' +
      '<button class="btn primary" type="button" id="fm-save">' + esc(o.submitText || t('save')) + '</button>';
    return openModal({
      title: o.title, body: body, foot: foot, size: o.size,
      onOpen: function (m) {
        var form = $('#fm', m);
        var busy = false;
        async function submit() {
          if (busy) return;
          var v = readForm(form, o.fields);
          if (!v) return;
          busy = true;
          try {
            var res = await o.onSubmit(v, form);
            if (res !== false) closeModal();
          } catch (e) { console.error(e); toast(e.message || String(e), 'error'); }
          busy = false;
        }
        form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
        $('#fm-save', m).addEventListener('click', submit);
        if (o.deleteText) $('#fm-del', m).addEventListener('click', function () { o.onDelete(); });
        if (o.onOpen) o.onOpen(m, form);
      }
    });
  }

  var drawerOnClose = null;
  function openDrawer(o) {
    var d = $('#drawer'), bd = $('#drawer-backdrop');
    $('#drawer-title').textContent = o.title || '';
    $('#drawer-body').innerHTML = o.body || '';
    var foot = $('#drawer-foot');
    foot.innerHTML = o.foot || '';
    foot.hidden = !o.foot;
    d.hidden = false;
    drawerOnClose = o.onClose || null;
    requestAnimationFrame(function () { d.classList.add('open'); bd.classList.add('open'); });
    $('#drawer-body').scrollTop = 0;
    if (o.onOpen) o.onOpen(d);
    setTimeout(function () { var c = $('[data-close-drawer]', d); if (c) c.focus(); }, 80);
  }
  function closeDrawer() {
    var d = $('#drawer'), bd = $('#drawer-backdrop');
    if (d.hidden) return;
    d.classList.remove('open'); bd.classList.remove('open');
    setTimeout(function () { if (!d.classList.contains('open')) d.hidden = true; }, 260);
    if (drawerOnClose) { var f = drawerOnClose; drawerOnClose = null; f(); }
  }

  function emptyState(ic, title, text, actionHTML) {
    return '<div class="empty">' + icon(ic) + '<h3>' + esc(title) + '</h3>' + (text ? '<p>' + esc(text) + '</p>' : '') + (actionHTML || '') + '</div>';
  }

  /* File saving: native hook (Electron/Capacitor integration may provide window.HomeoNative.saveFile) */
  async function saveFile(name, content, mime) {
    var blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    if (window.HomeoNative && typeof window.HomeoNative.saveFile === 'function') {
      try { await window.HomeoNative.saveFile(name, blob); return true; } catch (e) { console.warn(e); }
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return true;
  }
  function toCSV(rows) {
    return '\ufeff' + rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  /* =====================================================================
   * Data helpers
   * ===================================================================== */
  async function loadMeds() {
    var seed = Array.isArray(window.SEED_MEDICINES) ? window.SEED_MEDICINES : [];
    var custom = await DB.getAll('medicines');
    var map = {};
    seed.forEach(function (m) { map[m.id] = Object.assign({}, m, { seed: true, custom: false }); });
    custom.forEach(function (m) {
      var wasSeed = !!map[m.id];
      map[m.id] = Object.assign({}, m, { custom: true, seed: wasSeed });
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.forEach(function (m) {
      m._hay = norm([m.name, m.abbr, m.nameUr, (m.tags || []).join(' '), (m.usesEn || []).join(' '), (m.usesUr || []).join(' '), m.keynotes].join(' '));
      m._name = norm(m.name + ' ' + (m.abbr || '') + ' ' + (m.nameUr || ''));
    });
    list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    S.meds = list;
    S.medById = map;
  }
  function conditions() { return Array.isArray(window.SEED_CONDITIONS) ? window.SEED_CONDITIONS : []; }

  function productLabel(p) { return (p.name || '') + (p.potency ? ' ' + p.potency : ''); }
  function reorderOf(p) { return p.reorderLevel != null && p.reorderLevel !== '' ? Number(p.reorderLevel) : 2; }
  function isLow(p) { return (Number(p.stock) || 0) <= reorderOf(p); }
  function expiryState(p) {
    if (!p.expiry) return null;
    var parts = String(p.expiry).split('-');
    var end = new Date(+parts[0], +parts[1] || 12, 0, 23, 59, 59).getTime(); // last day of month
    var now = Date.now();
    if (end < now) return 'expired';
    if (end - now <= 90 * 86400000) return 'soon';
    return null;
  }
  function stockByMedicine(products) {
    var m = {};
    products.forEach(function (p) { if (p.medicineId) m[p.medicineId] = (m[p.medicineId] || 0) + (Number(p.stock) || 0); });
    return m;
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'medicine'; }
  function nextNo(prefix, n) { return prefix + pad(n, 6); }

  /* =====================================================================
   * Theme + language
   * ===================================================================== */
  var THEMES = [{ id: 'light', ic: 'sun' }, { id: 'dark', ic: 'moon' }, { id: 'reading', ic: 'book' }];
  function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
  function setTheme(th, persist) {
    document.documentElement.setAttribute('data-theme', th);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', th === 'dark' ? '#0f1614' : th === 'reading' ? '#efe5cc' : '#1d5a44');
    if (persist !== false) {
      try { localStorage.setItem('hs-theme', th); } catch (e) {}
      DB.setSetting('theme', th).catch(function () {});
    }
    renderThemeSeg();
  }
  function renderThemeSeg() {
    ['#theme-seg', '#theme-seg-m'].forEach(function (sel) {
      var seg = $(sel);
      if (!seg) return;
      seg.setAttribute('aria-label', t('theme'));
      seg.innerHTML = THEMES.map(function (x) {
        return '<button type="button" data-theme-set="' + x.id + '" aria-pressed="' + (currentTheme() === x.id) + '" title="' + esc(t('theme_' + x.id)) + '" aria-label="' + esc(t('theme_' + x.id)) + '">' + icon(x.ic, 'sm') + '</button>';
      }).join('');
    });
  }
  function setLang(l, persist) {
    I18N.setLang(l);
    if (persist !== false) {
      try { localStorage.setItem('hs-lang', l); } catch (e) {}
      DB.setSetting('lang', l).catch(function () {});
    }
  }

  /* =====================================================================
   * Shell
   * ===================================================================== */
  var NAV = [
    { id: 'dashboard', ic: 'home', group: 'grpStore' },
    { id: 'pos', ic: 'receipt', group: 'grpStore' },
    { id: 'invoices', ic: 'files', group: 'grpStore' },
    { id: 'customers', ic: 'users', group: 'grpStore' },
    { id: 'medicines', ic: 'leaf', group: 'grpMedicines' },
    { id: 'finder', ic: 'finder', group: 'grpMedicines' },
    { id: 'inventory', ic: 'vial', group: 'grpMedicines' },
    { id: 'purchases', ic: 'truck', group: 'grpMedicines' },
    { id: 'reports', ic: 'chart', group: 'grpManage' },
    { id: 'sync', ic: 'qr', group: 'grpManage' },
    { id: 'settings', ic: 'gear', group: 'grpManage' }
  ];
  var BOTTOM = ['dashboard', 'medicines', 'pos', 'inventory'];
  var ROUTE_PARENT = { invoice: 'invoices', customer: 'customers' };

  function buildShell() {
    var side = '', lastGroup = '';
    NAV.forEach(function (n) {
      if (n.group !== lastGroup) { side += '<div class="nav-group">' + esc(t(n.group)) + '</div>'; lastGroup = n.group; }
      side += '<a class="nav-link" href="#/' + n.id + '" data-nav="' + n.id + '" title="' + esc(t('nav_' + n.id)) + '">' + icon(n.ic) + '<span class="nav-label">' + esc(t('nav_' + n.id)) + '</span></a>';
    });
    $('#side-nav').innerHTML = side;
    $('#bottom-nav').innerHTML = BOTTOM.map(function (id) {
      var n = NAV.filter(function (x) { return x.id === id; })[0];
      if (id === 'pos') return '<a href="#/pos" class="pos-tab" data-nav="pos"><span class="pill">' + icon('plus') + '</span><span>' + esc(t('nav_pos_short')) + '</span></a>';
      return '<a href="#/' + id + '" data-nav="' + id + '">' + icon(n.ic) + '<span>' + esc(t('nav_' + id + '_short') || t('nav_' + id)) + '</span></a>';
    }).join('') + '<button type="button" id="more-btn" aria-haspopup="dialog">' + icon('more') + '<span>' + esc(t('more')) + '</span></button>';
    $('#sheet-grid').innerHTML = NAV.filter(function (n) { return BOTTOM.indexOf(n.id) < 0; }).map(function (n) {
      return '<a href="#/' + n.id + '" data-nav="' + n.id + '">' + icon(n.ic) + '<span>' + esc(t('nav_' + n.id)) + '</span></a>';
    }).join('');
    $('#more-title').textContent = t('more');
    $('#brand-name').textContent = (S.settings && S.settings.storeName) || 'HomeoStore';
    var lb = $('#lang-btn');
    lb.innerHTML = isUr() ? '<span class="en">EN</span>' : '<span class="ur" lang="ur">اردو</span>';
    lb.setAttribute('aria-label', isUr() ? 'Switch to English' : 'اردو میں دیکھیں');
    $('#collapse-btn').setAttribute('aria-label', t('collapse'));
    $$('[data-i18n]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    renderThemeSeg();
    markNav();
  }
  function markNav() {
    var r = S.route && (ROUTE_PARENT[S.route] || S.route);
    $$('[data-nav]').forEach(function (a) {
      if (a.getAttribute('data-nav') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var more = $('#more-btn');
    if (more) {
      if (r && BOTTOM.indexOf(r) < 0) more.setAttribute('aria-current', 'page'); else more.removeAttribute('aria-current');
    }
  }
  function openSheet() {
    var s = $('#more-sheet');
    s.hidden = false;
    requestAnimationFrame(function () { s.classList.add('open'); $('#sheet-backdrop').classList.add('open'); });
    setTimeout(function () { var a = $('#sheet-grid a'); if (a) a.focus(); }, 100);
  }
  function closeSheet() {
    var s = $('#more-sheet');
    if (s.hidden) return;
    s.classList.remove('open'); $('#sheet-backdrop').classList.remove('open');
    setTimeout(function () { if (!s.classList.contains('open')) s.hidden = true; }, 260);
  }

  function bindShell() {
    document.addEventListener('click', function (e) {
      var th = e.target.closest('[data-theme-set]');
      if (th) { setTheme(th.getAttribute('data-theme-set')); return; }
      if (e.target.closest('#more-btn')) { openSheet(); return; }
      if (e.target.closest('#sheet-grid a')) { closeSheet(); return; }
      if (e.target.closest('[data-close-drawer]')) { closeDrawer(); return; }
    });
    $('#sheet-backdrop').addEventListener('click', closeSheet);
    $('#drawer-backdrop').addEventListener('click', closeDrawer);
    $('#lang-btn').addEventListener('click', function () {
      setLang(isUr() ? 'en' : 'ur');
      buildShell();
      render();
    });
    $('#collapse-btn').addEventListener('click', function () {
      var c = document.documentElement.classList.toggle('sidebar-collapsed');
      try { localStorage.setItem('hs-sidebar', c ? 'collapsed' : ''); } catch (e) {}
    });
    window.addEventListener('scroll', function () { $('#topbar').classList.toggle('scrolled', window.scrollY > 4); }, { passive: true });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if (!$('#modal').hidden) { closeModal(); e.preventDefault(); return; }
        if (!$('#drawer').hidden) { closeDrawer(); e.preventDefault(); return; }
        if (!$('#more-sheet').hidden) { closeSheet(); e.preventDefault(); return; }
      }
      if (e.key === '/' && !typing && $('#modal').hidden) {
        var s = $('#view [data-search]');
        if (s) { e.preventDefault(); s.focus(); s.select && s.select(); }
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        if (location.hash !== '#/pos') location.hash = '#/pos';
        else { var ps = $('#pos-search'); if (ps) ps.focus(); }
      }
    });
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      var follow = function () {
        var chosen = null;
        try { chosen = localStorage.getItem('hs-theme'); } catch (e) {}
        if (!chosen) setTheme(mq.matches ? 'dark' : 'light', false);
      };
      if (mq.addEventListener) mq.addEventListener('change', follow); else if (mq.addListener) mq.addListener(follow);
    }
  }

  /* =====================================================================
   * Router
   * ===================================================================== */
  var routes = {};
  var rendering = 0;
  async function render() {
    var token = ++rendering;
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/');
    var name = parts[0] || 'dashboard';
    var param = parts.slice(1).join('/') ? decodeURIComponent(parts.slice(1).join('/')) : '';
    if (!routes[name]) name = 'dashboard';
    if (S.cleanup) { try { S.cleanup(); } catch (e) { console.warn(e); } S.cleanup = null; }
    closeSheet(); closeDrawer(); closeModal(true);
    var changed = S.route !== name;
    S.route = name;
    markNav();
    var view = $('#view');
    var root = document.createElement('div');
    root.className = 'screen screen-' + name;
    $('#page-title').textContent = t('nav_' + (ROUTE_PARENT[name] || name));
    document.title = t('nav_' + (ROUTE_PARENT[name] || name)) + ' — ' + ((S.settings && S.settings.storeName) || 'HomeoStore');
    try {
      S.settings = await DB.getSettings();
      await routes[name](root, param);
    } catch (e) {
      console.error(e);
      root.innerHTML = emptyState('alert', t('errLoad'), String(e && e.message || e));
    }
    if (token !== rendering) return;
    view.replaceChildren(root);
    if (changed) { window.scrollTo(0, 0); }
    if (root._after) root._after();
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  /* =====================================================================
   * Dashboard
   * ===================================================================== */
  routes.dashboard = async function (root) {
    var inv = await DB.getAll('invoices');
    var products = await DB.getAll('products');
    var customers = await DB.getAll('customers');
    var s = S.settings;
    var today = startOfDay();
    var mStart = new Date(); mStart.setDate(1); mStart.setHours(0, 0, 0, 0);
    var todayInv = inv.filter(function (i) { return new Date(i.date).getTime() >= today; });
    var todaySales = todayInv.reduce(function (a, i) { return a + (i.total || 0); }, 0);
    var monthInv = inv.filter(function (i) { return new Date(i.date).getTime() >= mStart.getTime(); });
    var monthSales = monthInv.reduce(function (a, i) { return a + (i.total || 0); }, 0);
    var low = products.filter(isLow);
    var exp = products.filter(function (p) { return expiryState(p); });
    var due = customers.reduce(function (a, c) { return a + (Number(c.balance) || 0); }, 0);

    var banner = '';
    // Soft, single-line note: only when this device has never been backed up or synced.
    var lastSafe = Math.max(Number(s.lastBackupAt) || 0, Number(s.lastSyncAt) || 0);
    if (!lastSafe && !s.backupNoteClosed && (inv.length || products.length || customers.length)) {
      banner = '<div class="soft-note" id="backup-note"><a href="#/sync">' + icon('download', 'sm') + '<span>' + esc(t('backupNever')) + '</span></a>' +
        '<button type="button" class="soft-note-close" id="backup-note-close" aria-label="' + esc(t('close')) + '" title="' + esc(t('close')) + '">' + icon('x', 'sm') + '</button></div>';
    }
    if (!S.meds.length) {
      banner += '<div class="banner info">' + icon('leaf') + '<div class="grow">' + esc(t('noSeed')) + '</div></div>';
    }

    var recent = inv.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); }).slice(0, 6);
    var greet = s.ownerName ? t('greetName', { name: s.ownerName }) : t('greet');

    root.innerHTML = banner +
      '<section class="hero">' +
        '<div class="hero-main">' +
          '<svg class="sprig" viewBox="0 0 200 200" aria-hidden="true"><path d="M20 190C70 130 110 85 185 15"/><path d="M62 140c-32-6-46-26-44-50 24 0 40 20 44 50z"/><path d="M88 110c-12-26-6-48 12-62 12 20 10 42-12 62z"/><path d="M104 92c26-10 48-4 60 14-20 10-42 8-60-14z"/><path d="M134 58c-2-20 8-36 26-44 6 18-2 34-26 44z"/><path d="M46 160c22 8 42 4 56-12-20-12-42-8-56 12z"/></svg>' +
          '<div><div class="store-name" dir="auto">' + esc(s.storeName || 'HomeoStore') + '</div><div class="date">' + esc(greet) + (isUr() ? '، ' : ', ') + esc(fmtDate(Date.now())) + '</div>' +
          '<div class="big">' + money(todaySales) + '</div>' +
          '<div class="lbl">' + esc(t('todaySalesCount', { n: todayInv.length })) + '</div></div>' +
          '<div class="hero-actions">' +
            '<a class="btn light" href="#/pos">' + icon('receipt', 'sm') + esc(t('newInvoice')) + '</a>' +
            '<button class="btn" type="button" id="dash-add-product">' + icon('plus', 'sm') + esc(t('addProduct')) + '</button>' +
            '<a class="btn" href="#/finder">' + icon('finder', 'sm') + esc(t('nav_finder')) + '</a>' +
          '</div>' +
        '</div>' +
        '<div class="hero-side">' +
          '<a class="kpi" href="#/reports"><div class="k-label">' + esc(t('monthSales')) + '</div><div class="k-value">' + money(monthSales) + '</div><div class="k-sub">' + esc(t('nInvoices', { n: monthInv.length })) + '</div></a>' +
          '<a class="kpi" href="#/customers"><div class="k-label">' + esc(t('customerDues')) + '</div><div class="k-value">' + money(due) + '</div><div class="k-sub">' + esc(t('nCustomers', { n: customers.length })) + '</div></a>' +
          '<a class="kpi ' + (low.length ? 'warn' : '') + '" href="#/inventory/low"><div class="k-label">' + esc(t('lowStock')) + '</div><div class="k-value num">' + low.length + '</div><div class="k-sub">' + esc(t('nProducts', { n: products.length })) + '</div></a>' +
          '<a class="kpi ' + (exp.length ? 'danger' : '') + '" href="#/inventory/expiring"><div class="k-label">' + esc(t('expiringSoon')) + '</div><div class="k-value num">' + exp.length + '</div><div class="k-sub">' + esc(t('within90')) + '</div></a>' +
        '</div>' +
      '</section>' +
      '<div class="grid g2">' +
        '<section class="panel flush"><div class="panel-head"><h2>' + esc(t('recentInvoices')) + '</h2><a class="btn sm ghost" href="#/invoices">' + esc(t('viewAll')) + '</a></div>' +
          (recent.length ? '<div class="list">' + recent.map(function (i) {
            return '<a class="list-item" href="#/invoice/' + esc(i.id) + '" style="text-decoration:none"><div class="grow"><div class="title num">' + esc(i.number) + '</div><div class="cell-sub">' + esc(i.customerName || t('walkIn')) + ', ' + esc(fmtDateTime(i.date)) + '</div></div>' + statusBadge(i) + '<div class="num" style="font-weight:600">' + money(i.total) + '</div></a>';
          }).join('') + '</div>' : emptyState('receipt', t('noInvoicesYet'), t('noInvoicesHint'), '<a class="btn primary" href="#/pos">' + esc(t('newInvoice')) + '</a>')) +
        '</section>' +
        '<section class="panel flush"><div class="panel-head"><h2>' + esc(t('needsAttention')) + '</h2><a class="btn sm ghost" href="#/inventory/low">' + esc(t('viewAll')) + '</a></div>' +
          ((low.length || exp.length) ? '<div class="list">' + low.slice(0, 4).concat(exp.filter(function (p) { return low.indexOf(p) < 0; }).slice(0, 3)).map(function (p) {
            var es = expiryState(p);
            return '<button type="button" class="list-item" data-edit-product="' + esc(p.id) + '"><div class="grow"><div class="title">' + esc(productLabel(p)) + '</div><div class="cell-sub">' + esc([formLabel(p.form), p.brand].filter(Boolean).join(', ')) + '</div></div>' +
              (es ? '<span class="badge ' + (es === 'expired' ? 'danger' : 'warn') + '">' + esc(es === 'expired' ? t('expired') : t('expires', { m: fmtMonth(p.expiry) })) + '</span>' : '') +
              (isLow(p) ? '<span class="badge warn">' + esc(t('stockN', { n: fmtNumber(p.stock) })) + '</span>' : '') + '</button>';
          }).join('') + '</div>' : emptyState('check', t('allGood'), t('allGoodHint'))) +
        '</section>' +
      '</div>';

    $('#dash-add-product', root).addEventListener('click', function () { productForm(); });
    var noteClose = $('#backup-note-close', root);
    if (noteClose) noteClose.addEventListener('click', function () {
      var n = $('#backup-note', root); if (n) n.remove();
      S.settings.backupNoteClosed = true;
      DB.setSetting('backupNoteClosed', true);
    });
    $$('[data-edit-product]', root).forEach(function (b) {
      b.addEventListener('click', async function () { productForm(await DB.get('products', b.getAttribute('data-edit-product'))); });
    });
  };

  function statusBadge(i) {
    if (i.deleted) return '<span class="badge">' + esc(t('status_void')) + '</span>';
    var cls = i.status === 'paid' ? 'ok' : i.status === 'partial' ? 'warn' : 'danger';
    return '<span class="badge ' + cls + '">' + esc(t('status_' + i.status)) + '</span>';
  }

  /* =====================================================================
   * Medicines
   * ===================================================================== */
  routes.medicines = async function (root) {
    var products = await DB.getAll('products');
    var stock = stockByMedicine(products);
    var st = S.medState || (S.medState = { q: '', type: '' });
    var counts = {};
    S.meds.forEach(function (m) { counts[m.type] = (counts[m.type] || 0) + 1; });

    root.innerHTML =
      '<div class="toolbar">' +
        '<label class="search"><span class="sr-only">' + esc(t('searchMedicines')) + '</span>' + icon('finder') + '<input class="input" type="search" data-search id="med-q" placeholder="' + esc(t('searchMedicinesPh')) + '" value="' + esc(st.q) + '" autocomplete="off"><kbd>/</kbd></label>' +
        '<button class="btn primary" type="button" id="med-add">' + icon('plus', 'sm') + esc(t('addMedicine')) + '</button>' +
      '</div>' +
      '<div class="chips scroll" role="group" aria-label="' + esc(t('filterByType')) + '" style="margin-bottom:16px">' +
        '<button class="chip" type="button" data-type="" aria-pressed="' + (!st.type) + '">' + esc(t('all')) + ' <span class="count">' + S.meds.length + '</span></button>' +
        MED_TYPES.filter(function (ty) { return counts[ty]; }).map(function (ty) {
          return '<button class="chip" type="button" data-type="' + ty + '" aria-pressed="' + (st.type === ty) + '">' + esc(typeLabel(ty)) + ' <span class="count">' + counts[ty] + '</span></button>';
        }).join('') +
      '</div>' +
      '<p class="muted small" id="med-count" aria-live="polite"></p>' +
      '<div class="med-list" id="med-list"></div>' +
      '<div class="row" style="justify-content:center;margin-top:18px"><button class="btn" type="button" id="med-more" hidden>' + esc(t('showMore')) + '</button></div>';

    var list = $('#med-list', root);
    function filtered() {
      var q = norm(st.q);
      var res = S.meds.filter(function (m) { return (!st.type || m.type === st.type) && (!q || matchesAll(m._hay, q)); });
      if (q) res.sort(function (a, b) {
        var sa = a._name.indexOf(q) === 0 ? 0 : a._name.indexOf(q) > 0 ? 1 : 2;
        var sb = b._name.indexOf(q) === 0 ? 0 : b._name.indexOf(q) > 0 ? 1 : 2;
        return sa - sb || String(a.name).localeCompare(String(b.name));
      });
      return res;
    }
    function draw() {
      var res = filtered();
      $('#med-count', root).textContent = t('nMedicines', { n: res.length });
      if (!res.length) {
        list.innerHTML = '<div class="span-all" style="grid-column:1/-1">' + (S.meds.length ? emptyState('leaf', t('noMatch'), t('noMatchMedHint')) : emptyState('leaf', t('noMedicines'), t('noMedicinesHint'))) + '</div>';
        $('#med-more', root).hidden = true;
        return;
      }
      list.innerHTML = res.slice(0, S.medLimit).map(function (m) {
        var uses = isUr() && m.usesUr && m.usesUr.length ? m.usesUr : (m.usesEn || []);
        var s = stock[m.id] || 0;
        return '<button type="button" class="med-card" data-med="' + esc(m.id) + '">' +
          '<div class="m-head"><span class="m-name en">' + esc(m.name) + '</span>' + (m.abbr ? '<span class="m-abbr en">' + esc(m.abbr) + '</span>' : '') + '</div>' +
          (m.nameUr ? '<div class="m-ur" lang="ur">' + esc(m.nameUr) + '</div>' : '') +
          '<div class="m-uses ' + (isUr() && m.usesUr && m.usesUr.length ? 'ur' : '') + '">' + esc(uses.slice(0, 3).join(isUr() ? '، ' : ', ')) + '</div>' +
          '<div class="m-foot"><span class="badge">' + esc(typeLabel(m.type)) + '</span>' + (m.custom ? '<span class="badge accent">' + esc(t('custom')) + '</span>' : '') +
          (s > 0 ? '<span class="badge ok">' + esc(t('inStockN', { n: fmtNumber(s) })) + '</span>' : '') + '</div>' +
        '</button>';
      }).join('');
      $('#med-more', root).hidden = res.length <= S.medLimit;
    }
    draw();
    var q = $('#med-q', root);
    q.addEventListener('input', debounce(function () { st.q = q.value; S.medLimit = 60; draw(); }, 120));
    $$('[data-type]', root).forEach(function (c) {
      c.addEventListener('click', function () {
        st.type = c.getAttribute('data-type');
        $$('[data-type]', root).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
        S.medLimit = 60; draw();
      });
    });
    list.addEventListener('click', function (e) { var b = e.target.closest('[data-med]'); if (b) openMedicine(b.getAttribute('data-med')); });
    $('#med-more', root).addEventListener('click', function () { S.medLimit += 60; draw(); });
    $('#med-add', root).addEventListener('click', function () { medicineForm(); });
  };

  function pregnancyNoteHTML() {
    return '<div class="disclaimer pregnancy-note" role="note">' + icon('alert', 'sm') + '<div><div class="en">' + esc(I18N.dict.en.pregnancyNote) + '</div><div class="ur" lang="ur">' + esc(I18N.dict.ur.pregnancyNote) + '</div></div></div>';
  }
  var PREGNANCY_GROUP = 'Pregnancy & Childbirth';

  function disclaimerHTML() {
    return '<div class="disclaimer" role="note"><div class="en">' + esc(I18N.dict.en.disclaimer) + '</div><div class="ur" lang="ur">' + esc(I18N.dict.ur.disclaimer) + '</div></div>';
  }

  async function openMedicine(id) {
    var m = S.medById[id];
    if (!m) return;
    var products = (await DB.getAll('products')).filter(function (p) { return p.medicineId === id; });
    var body =
      '<div class="label-card"><div class="label-inner">' +
        '<div class="l-type">' + esc(typeLabel(m.type)) + (m.custom ? ', ' + esc(t('custom')) : '') + '</div>' +
        '<div class="l-name en">' + esc(m.name) + '</div>' +
        (m.abbr ? '<div class="l-abbr en">' + esc(m.abbr) + '</div>' : '') +
        (m.nameUr ? '<div class="l-ur" lang="ur">' + esc(m.nameUr) + '</div>' : '') +
        '<div class="l-rule" aria-hidden="true"><span></span></div>' +
        (function () {
          var pf = medPotForms(m);
          return (pf.pot.length ? '<div class="l-potencies" aria-label="' + esc(t('f_potency')) + '">' + pf.pot.map(function (p) { return '<span class="potency">' + esc(p) + '</span>'; }).join('') + '</div>' : '') +
            (pf.forms.length ? '<div class="l-potencies l-forms"><span class="l-forms-label">' + esc(t('f_form')) + ':</span>' + pf.forms.map(function (f) { var cf = canonicalForm(f); return '<span class="potency form-chip">' + esc(cf ? formLabel(cf) : f) + '</span>'; }).join('') + '</div>' : '');
        })() +
        (m.keynotes ? '<p class="l-keynote en">' + esc(m.keynotes) + '</p>' : '') +
      '</div></div>' +
      '<div class="uses-cols">' +
        '<div class="en"><h4>' + esc(I18N.dict.en.usesEn) + '</h4><ul>' + (m.usesEn || []).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="ur" lang="ur"><h4>' + esc(I18N.dict.ur.usesUr) + '</h4><ul>' + (m.usesUr || []).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
      '</div>' +
      ((m.tags && m.tags.length) ? '<div class="tags" style="margin-top:14px">' + m.tags.map(function (x) { return '<span class="tag">' + esc(x) + '</span>'; }).join('') + '</div>' : '') +
      '<div style="margin-top:16px">' + disclaimerHTML() + '</div>' +
      '<div class="section"><h3 style="margin-bottom:8px">' + esc(t('inYourStock')) + '</h3>' +
        (products.length ? '<div class="panel flush"><div class="list">' + products.map(function (p) {
          return '<button type="button" class="list-item" data-edit-product="' + esc(p.id) + '"><div class="grow"><div class="title">' + esc(productLabel(p)) + '</div><div class="cell-sub">' + esc([formLabel(p.form), p.brand, p.packSize].filter(Boolean).join(', ')) + '</div></div><span class="badge ' + (isLow(p) ? 'warn' : 'ok') + '">' + esc(t('stockN', { n: fmtNumber(p.stock) })) + '</span><span class="num">' + money(p.salePrice) + '</span></button>';
        }).join('') + '</div></div>' : '<p class="muted">' + esc(t('notInStock')) + '</p>') +
      '</div>';
    var foot = (m.custom ? '<button class="btn danger" type="button" id="md-del">' + icon('trash', 'sm') + esc(m.seed ? t('resetToDefault') : t('delete')) + '</button>' : '') +
      '<button class="btn" type="button" id="md-edit">' + icon('edit', 'sm') + esc(t('edit')) + '</button>' +
      '<button class="btn primary" type="button" id="md-stock">' + icon('plus', 'sm') + esc(t('addToInventory')) + '</button>';
    openDrawer({
      title: t('medicineDetails'), body: body, foot: foot,
      onOpen: function (d) {
        $('#md-stock', d).addEventListener('click', function () {
          closeDrawer();
          productForm({ medicineId: m.id, name: m.name, potency: medPotForms(m).pot[0] || '', form: medDefaultForm(m) });
        });
        $('#md-edit', d).addEventListener('click', function () { closeDrawer(); medicineForm(m); });
        var del = $('#md-del', d);
        if (del) del.addEventListener('click', async function () {
          var ok = await confirmDialog({ title: m.seed ? t('resetToDefault') : t('deleteMedicine'), message: m.seed ? t('resetMedMsg') : t('deleteMedMsg', { name: m.name }), danger: true, confirmText: m.seed ? t('resetToDefault') : t('delete') });
          if (!ok) return;
          await DB.softDelete('medicines', m.id);
          await loadMeds(); closeDrawer(); toast(t('saved')); render();
        });
        $$('[data-edit-product]', d).forEach(function (b) {
          b.addEventListener('click', async function () { var p = await DB.get('products', b.getAttribute('data-edit-product')); closeDrawer(); productForm(p); });
        });
      }
    });
  }

  function medicineForm(m) {
    var isEdit = !!m;
    m = m || { type: 'single' };
    var fields = [
      { name: 'name', label: t('f_name'), required: true, placeholder: 'e.g. Arnica Montana' },
      { name: 'abbr', label: t('f_abbr'), placeholder: 'Arn.' },
      { name: 'nameUr', label: t('f_nameUr'), ur: true, span: 'all' },
      { name: 'type', label: t('f_type'), type: 'select', options: MED_TYPES.map(function (x) { return { v: x, l: typeLabel(x) }; }) },
      { name: 'potencies', label: t('f_potencies'), type: 'csv', placeholder: '30C, 200C', hint: t('commaSep') },
      { name: 'usesEn', label: t('usesEn'), type: 'lines', rows: 4, hint: t('onePerLine'), span: 'all' },
      { name: 'usesUr', label: t('usesUr'), type: 'lines', rows: 4, ur: true, hint: t('onePerLine'), span: 'all' },
      { name: 'keynotes', label: t('f_keynotes'), type: 'textarea', rows: 2, span: 'all' },
      { name: 'tags', label: t('f_tags'), type: 'csv', placeholder: 'fever, cold', hint: t('commaSep'), span: 'all' }
    ];
    formModal({
      title: isEdit ? t('editMedicine') : t('addMedicine'), fields: fields, values: m, size: 'lg',
      onSubmit: async function (v) {
        var rec = Object.assign({}, isEdit && m.custom ? m : {}, v);
        delete rec._hay; delete rec._name; delete rec.seed;
        rec.tags = (v.tags || []).map(function (x) { return x.toLowerCase(); });
        rec.custom = true;
        if (isEdit) { rec.id = m.id; if (!m.custom) { rec.createdAt = undefined; rec.deleted = false; } }
        else {
          var id = slug(v.name);
          if (S.medById[id]) id = id + '-' + DB.uuid().slice(0, 4);
          rec.id = id;
        }
        if (isEdit && !m.custom) delete rec.createdAt;
        await DB.put('medicines', rec);
        await loadMeds();
        toast(t('saved'));
        render();
      }
    });
  }

  /* =====================================================================
   * Remedy finder
   * ===================================================================== */
  routes.finder = async function (root, param) {
    var products = await DB.getAll('products');
    var stock = stockByMedicine(products);
    var conds = conditions();
    var st = S.finderState || (S.finderState = { q: '', group: '' });
    if (param) st.q = param;
    var groups = [];
    conds.forEach(function (c) { if (groups.indexOf(c.group) < 0) groups.push(c.group); });

    root.innerHTML =
      '<div class="finder-head">' +
        '<p class="muted">' + esc(t('finderIntro')) + '</p>' +
        '<label class="search"><span class="sr-only">' + esc(t('searchSymptom')) + '</span>' + icon('finder') + '<input class="input" type="search" data-search id="fd-q" placeholder="' + esc(t('finderPh')) + '" value="' + esc(st.q) + '" autocomplete="off"></label>' +
        '<div style="margin-top:12px">' + disclaimerHTML() + '</div>' +
      '</div>' +
      '<div id="fd-results"></div>';

    var out = $('#fd-results', root);

    function remedyRow(m, q) {
      var tq = norm(q);
      function order(arr) {
        arr = (arr || []).slice();
        if (!tq) return arr;
        return arr.sort(function (a, b) { return (norm(b).indexOf(tq) >= 0) - (norm(a).indexOf(tq) >= 0); });
      }
      var s = stock[m.id] || 0;
      return '<div class="remedy-row" role="button" tabindex="0" data-med="' + esc(m.id) + '">' +
        '<div><div class="r-name en">' + esc(m.name) + (m.abbr ? ' <span class="muted small">' + esc(m.abbr) + '</span>' : '') + '</div>' +
          (m.nameUr ? '<div class="ur flow small" lang="ur">' + esc(m.nameUr) + '</div>' : '') +
          (m.keynotes ? '<div class="r-key en">' + esc(m.keynotes) + '</div>' : '') + '</div>' +
        '<div class="en"><ul>' + order(m.usesEn).slice(0, 3).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="ur" lang="ur"><ul>' + order(m.usesUr).slice(0, 3).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="stock">' + (s > 0 ? '<span class="badge ok">' + esc(t('inStockN', { n: fmtNumber(s) })) + '</span>' : '<span class="badge">' + esc(t('notStocked')) + '</span>') + '</div>' +
      '</div>';
    }

    /* ---- pharmacy (English / OTC) medicines + "when to see a doctor" (data/conventional.js) ---- */
    var CONV = window.SEED_CONVENTIONAL || null;
    var showConv = !!CONV && !(S.settings && S.settings.showConventional === false);
    var productNames = products.filter(function (p) { return !p.deleted && p.name; }).map(function (p) { return String(p.name).toLowerCase(); });
    var convStockCache = {};
    function convInStock(id, m) {
      if (id in convStockCache) return convStockCache[id];
      var terms = (m.match && m.match.length ? m.match : [m.name.replace(/\s*\(.*?\)\s*/g, ' ').trim()].concat(m.brands || []))
        .map(function (x) { return String(x).replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase(); }).filter(Boolean);
      var res = terms.map(function (x) {
        var e = x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp('(^|[^a-z0-9])' + e + (x.length <= 4 ? '($|[^a-z0-9])' : ''));
      });
      return (convStockCache[id] = productNames.some(function (n) { return res.some(function (re) { return re.test(n); }); }));
    }
    function convBadges(id, m) {
      var b = [];
      if (m.pregnancy === 'avoid') b.push('<span class="badge danger">' + esc(t('conv_notPreg')) + '</span>');
      else if (m.pregnancy === 'ask-doctor') b.push('<span class="badge warn">' + esc(t('conv_askPreg')) + '</span>');
      if (m.child === 'no') b.push('<span class="badge danger">' + esc(t('conv_notChild')) + '</span>');
      else if (m.child === 'label-age') b.push('<span class="badge">' + esc(t('conv_childAge')) + '</span>');
      else if (m.child === 'ok') b.push('<span class="badge">' + esc(t('conv_childOk')) + '</span>');
      if (convInStock(id, m)) b.push('<span class="badge ok">' + icon('check', 'sm') + esc(t('conv_inStock')) + '</span>');
      return b.join('');
    }
    function bothLang(key) {
      return '<span class="en">' + esc(I18N.dict.en[key]) + '</span><span class="ur" lang="ur">' + esc(I18N.dict.ur[key]) + '</span>';
    }
    function convHTML(c, open) {
      if (!showConv) return '';
      var cc = CONV.conditions && CONV.conditions[c.id];
      if (!cc) return '';
      var rows = (cc.meds || []).map(function (x) {
        var m = CONV.meds[x.id];
        if (!m) return '';
        return '<div class="conv-row" data-conv="' + esc(x.id) + '">' +
          '<div class="c-main"><div class="r-name en">' + esc(m.name) + '</div>' +
            (m.nameUr ? '<div class="ur flow small" lang="ur">' + esc(m.nameUr) + '</div>' : '') +
            ((m.brands && m.brands.length) ? '<div class="c-meta en">' + esc(I18N.dict.en.conv_brands) + ' ' + esc(m.brands.join(', ')) + '</div>' : '') +
            (m.form ? '<div class="c-meta en">' + esc(m.form) + '</div>' : '') + '</div>' +
          '<div class="en"><p class="c-for">' + esc(x.forEn) + '</p><ul class="c-caut">' + (m.cautionsEn || []).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
          '<div class="ur" lang="ur"><p class="c-for">' + esc(x.forUr) + '</p><ul class="c-caut">' + (m.cautionsUr || []).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
          '<div class="c-badges">' + convBadges(x.id, m) + '</div>' +
        '</div>';
      }).join('');
      var sc = (cc.selfCareEn && cc.selfCareEn.length) ?
        '<div class="conv-selfcare"><div class="sc-title">' + icon('heart', 'sm') + bothLang('conv_selfCare') + '</div><div class="uses-cols flat">' +
          '<div class="en"><ul>' + cc.selfCareEn.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
          '<div class="ur" lang="ur"><ul>' + (cc.selfCareUr || []).map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></div>' +
        '</div></div>' : '';
      return '<details class="conv"' + (open ? ' open' : '') + '>' +
          '<summary class="conv-sum">' + icon('pill', 'sm') + '<span class="conv-sum-t"><h3 class="en">' + esc(I18N.dict.en.conv_title) + '</h3><span class="ur" lang="ur">' + esc(I18N.dict.ur.conv_title) + '</span></span></summary>' +
          (rows ?
            '<p class="conv-notice">' + bothLang('conv_notice') + '</p>' +
            '<div class="panel flush conv-list">' + rows + '</div>' +
            '<p class="conv-amount">' + bothLang('conv_amount') + '</p>' :
            '<p class="conv-none muted">' + bothLang('conv_none') + '</p>') +
          sc +
        '</details>' +
        '<div class="disclaimer doctor-note" role="note">' + icon('alert', 'sm') + '<div class="grow">' +
          '<div class="dn-title">' + bothLang('conv_doctor') + '</div>' +
          '<div class="en">' + esc(cc.doctorEn) + '</div><div class="ur" lang="ur">' + esc(cc.doctorUr) + '</div>' +
        '</div></div>';
    }

    function draw() {
      var q = st.q.trim();
      if (!q) {
        if (!conds.length) { out.innerHTML = emptyState('finder', t('noConditions'), t('noSeed')); return; }
        var gl = st.group ? conds.filter(function (c) { return c.group === st.group; }) : conds;
        out.innerHTML =
          '<div class="chips group-chips" role="group" aria-label="' + esc(t('browseByGroup')) + '"><button class="chip" type="button" data-group="" aria-pressed="' + (!st.group) + '">' + esc(t('all')) + '</button>' +
          groups.map(function (g) { return '<button class="chip" type="button" data-group="' + esc(g) + '" aria-pressed="' + (st.group === g) + '">' + esc(t('grp_' + g) || g) + '</button>'; }).join('') + '</div>' +
          (st.group === PREGNANCY_GROUP ? pregnancyNoteHTML() : '') +
          '<div class="chips">' + gl.map(function (c) {
            return '<button class="chip" type="button" data-cond="' + esc(c.id) + '"><span class="en">' + esc(c.en) + '</span> <span class="ur" lang="ur" style="line-height:1.6">' + esc(c.ur) + '</span></button>';
          }).join('') + '</div>';
        return;
      }
      var nq = norm(q);
      var matchedConds = conds.filter(function (c) { return matchesAll(norm(c.en + ' ' + c.ur + ' ' + c.id.replace(/-/g, ' ')), nq); });
      var exact = conds.filter(function (c) { return c.id === q; });
      if (exact.length) matchedConds = exact;
      var shown = {};
      var html = '';
      var blocks = matchedConds.slice(0, 8);
      blocks.forEach(function (c, bi) {
        var meds = (c.remedies || []).map(function (id) { return S.medById[id]; }).filter(Boolean);
        var convOpen = blocks.length <= 2 || bi === 0 || norm(c.en) === nq || norm(c.ur) === nq;
        meds.forEach(function (m) { shown[m.id] = 1; });
        html += '<section class="cond-block" data-cond-block="' + esc(c.id) + '"><div class="cond-title"><h2 class="en">' + esc(c.en) + '</h2><span class="ur" lang="ur">' + esc(c.ur) + '</span><span class="badge">' + esc(t('grp_' + c.group) || c.group) + '</span></div>' +
          '<div class="panel flush">' + meds.map(function (m) { return remedyRow(m, exact.length ? '' : q); }).join('') + '</div>' +
          convHTML(c, convOpen) + '</section>';
      });
      if (matchedConds.slice(0, 8).some(function (c) { return c.group === PREGNANCY_GROUP; })) html = pregnancyNoteHTML() + html;
      var others = S.meds.filter(function (m) { return !shown[m.id] && matchesAll(m._hay, nq); }).slice(0, 40);
      if (others.length) {
        html += '<section class="cond-block"><div class="cond-title"><h2>' + esc(matchedConds.length ? t('alsoMentioned') : t('remediesMentioning', { q: q })) + '</h2></div><div class="panel flush">' +
          others.map(function (m) { return remedyRow(m, q); }).join('') + '</div></section>';
      }
      out.innerHTML = html || emptyState('finder', t('noRemedyFound', { q: q }), t('noRemedyHint'));
    }
    draw();
    var inp = $('#fd-q', root);
    inp.addEventListener('input', debounce(function () { st.q = inp.value; draw(); }, 140));
    out.addEventListener('click', function (e) {
      var g = e.target.closest('[data-group]');
      if (g) { st.group = g.getAttribute('data-group'); draw(); return; }
      var c = e.target.closest('[data-cond]');
      if (c) {
        var cond = conds.filter(function (x) { return x.id === c.getAttribute('data-cond'); })[0];
        st.q = isUr() ? cond.ur : cond.en; inp.value = st.q; draw(); inp.focus(); window.scrollTo(0, 0); return;
      }
      var r = e.target.closest('[data-med]');
      if (r) openMedicine(r.getAttribute('data-med'));
    });
    out.addEventListener('keydown', function (e) {
      var r = e.target.closest('[data-med]');
      if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMedicine(r.getAttribute('data-med')); }
    });
  };

  /* =====================================================================
   * Inventory
   * ===================================================================== */
  routes.inventory = async function (root, param) {
    var products = await DB.getAll('products');
    var st = S.invState || (S.invState = { q: '', form: '', brand: '', f: 'all' });
    if (param) st.f = param;
    var brands = [];
    products.forEach(function (p) { if (p.brand && brands.indexOf(p.brand) < 0) brands.push(p.brand); });
    brands.sort();
    var cnt = {
      all: products.length,
      low: products.filter(isLow).length,
      expiring: products.filter(function (p) { return expiryState(p); }).length,
      out: products.filter(function (p) { return (Number(p.stock) || 0) <= 0; }).length
    };
    root.innerHTML =
      '<div class="toolbar">' +
        '<label class="search"><span class="sr-only">' + esc(t('searchProducts')) + '</span>' + icon('finder') + '<input class="input" type="search" data-search id="inv-q" placeholder="' + esc(t('searchProductsPh')) + '" value="' + esc(st.q) + '" autocomplete="off"><kbd>/</kbd></label>' +
        '<select class="input" id="inv-form" aria-label="' + esc(t('f_form')) + '"><option value="">' + esc(t('allForms')) + '</option>' + FORMS.map(function (f) { return '<option value="' + esc(f) + '"' + (st.form === f ? ' selected' : '') + '>' + esc(formLabel(f)) + '</option>'; }).join('') + '</select>' +
        '<select class="input" id="inv-brand" aria-label="' + esc(t('f_brand')) + '"><option value="">' + esc(t('allBrands')) + '</option>' + brands.map(function (f) { return '<option' + (st.brand === f ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('') + '</select>' +
        '<button class="btn primary" type="button" id="inv-add">' + icon('plus', 'sm') + esc(t('addProduct')) + '</button>' +
      '</div>' +
      '<div class="chips scroll" role="group" style="margin-bottom:14px">' +
        ['all', 'low', 'expiring', 'out'].map(function (k) { return '<button class="chip" type="button" data-f="' + k + '" aria-pressed="' + (st.f === k) + '">' + esc(t('inv_' + k)) + ' <span class="count">' + cnt[k] + '</span></button>'; }).join('') +
      '</div>' +
      '<div class="kpis" id="inv-kpis" style="margin-bottom:16px"></div>' +
      '<div class="panel flush" id="inv-table"></div>';

    function filtered() {
      var q = norm(st.q);
      return products.filter(function (p) {
        if (st.form && p.form !== st.form) return false;
        if (st.brand && p.brand !== st.brand) return false;
        if (st.f === 'low' && !isLow(p)) return false;
        if (st.f === 'expiring' && !expiryState(p)) return false;
        if (st.f === 'out' && (Number(p.stock) || 0) > 0) return false;
        if (q) {
          var m = p.medicineId && S.medById[p.medicineId];
          var hay = norm([p.name, p.potency, p.form, p.brand, p.barcode, p.batch, p.rack, p.packSize, m ? m.nameUr + ' ' + m.abbr : ''].join(' '));
          if (!matchesAll(hay, q)) return false;
        }
        return true;
      }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)) || String(a.potency).localeCompare(String(b.potency)); });
    }
    function draw() {
      var res = filtered();
      var units = 0, vc = 0, vs = 0;
      res.forEach(function (p) { var s = Math.max(0, Number(p.stock) || 0); units += s; vc += s * (Number(p.costPrice) || 0); vs += s * (Number(p.salePrice) || 0); });
      $('#inv-kpis', root).innerHTML =
        '<div class="kpi"><div class="k-label">' + esc(t('items')) + '</div><div class="k-value num">' + res.length + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('unitsInStock')) + '</div><div class="k-value num">' + fmtNumber(units) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('valueAtCost')) + '</div><div class="k-value">' + money(vc) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('valueAtSale')) + '</div><div class="k-value">' + money(vs) + '</div></div>';
      var tbl = $('#inv-table', root);
      if (!res.length) {
        tbl.innerHTML = products.length ? emptyState('vial', t('noMatch'), t('noMatchInvHint')) :
          emptyState('vial', t('noProducts'), t('noProductsHint'), '<div class="row" style="justify-content:center"><button class="btn primary" type="button" data-act="add">' + esc(t('addProduct')) + '</button><a class="btn" href="#/medicines">' + esc(t('browseMedicines')) + '</a></div>');
        return;
      }
      tbl.innerHTML = '<div class="table-wrap"><table class="table stack-sm"><thead><tr><th>' + esc(t('product')) + '</th><th class="num">' + esc(t('stock')) + '</th><th>' + esc(t('f_expiry')) + '</th><th class="num">' + esc(t('f_costPrice')) + '</th><th class="num">' + esc(t('f_salePrice')) + '</th><th>' + esc(t('f_rack')) + '</th></tr></thead><tbody>' +
        res.map(function (p) {
          var es = expiryState(p);
          var low = isLow(p);
          return '<tr class="clickable" data-id="' + esc(p.id) + '" tabindex="0">' +
            '<td class="primary"><div class="cell-title">' + esc(productLabel(p)) + '</div><div class="cell-sub">' + esc([formLabel(p.form), p.brand, p.packSize].filter(Boolean).join(', ')) + '</div></td>' +
            '<td class="num end"><span class="' + (low ? 'badge ' + ((Number(p.stock) || 0) <= 0 ? 'danger' : 'warn') : '') + '">' + fmtNumber(p.stock) + '</span></td>' +
            '<td data-l="' + esc(t('f_expiry')) + '">' + (p.expiry ? (es ? '<span class="badge ' + (es === 'expired' ? 'danger' : 'warn') + '">' + esc(es === 'expired' ? t('expired') + ' ' + fmtMonth(p.expiry) : fmtMonth(p.expiry)) + '</span>' : esc(fmtMonth(p.expiry))) : '<span class="muted">—</span>') + '</td>' +
            '<td class="num hide-sm">' + money(p.costPrice) + '</td>' +
            '<td class="num" data-l="' + esc(t('f_salePrice')) + '">' + money(p.salePrice) + '</td>' +
            '<td class="hide-sm">' + esc(p.rack || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    draw();
    var q = $('#inv-q', root);
    q.addEventListener('input', debounce(function () { st.q = q.value; draw(); }, 120));
    $('#inv-form', root).addEventListener('change', function (e) { st.form = e.target.value; draw(); });
    $('#inv-brand', root).addEventListener('change', function (e) { st.brand = e.target.value; draw(); });
    $$('[data-f]', root).forEach(function (c) {
      c.addEventListener('click', function () {
        st.f = c.getAttribute('data-f');
        $$('[data-f]', root).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
        draw();
      });
    });
    $('#inv-add', root).addEventListener('click', function () { productForm(); });
    var tbl = $('#inv-table', root);
    function openRow(e) {
      if (e.target.closest('[data-act="add"]')) { productForm(); return; }
      var tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      var p = products.filter(function (x) { return x.id === tr.getAttribute('data-id'); })[0];
      if (p) productForm(p);
    }
    tbl.addEventListener('click', openRow);
    tbl.addEventListener('keydown', function (e) { if (e.key === 'Enter') openRow(e); });
    // a param-based filter should not stick forever
    if (param) root._after = function () { history.replaceState(null, '', '#/inventory'); };
  };

  function productForm(p) {
    var isEdit = !!(p && p.id);
    p = p || {};
    var medNames = S.meds.map(function (m) { return m.name; });
    var med = p.medicineId && S.medById[p.medicineId];
    var fields = [
      { name: 'medicine', label: t('f_medicine'), list: medNames, placeholder: t('f_medicinePh'), hint: t('f_medicineHint'), span: 'all' },
      { name: 'name', label: t('f_productName'), required: true, span: 'all' },
      { name: 'potency', label: t('f_potency'), list: POTENCIES },
      { name: 'form', label: t('f_form'), type: 'select', options: FORMS.map(function (f) { return { v: f, l: formLabel(f) }; }) },
      { name: 'brand', label: t('f_brand'), list: BRANDS },
      { name: 'packSize', label: t('f_packSize'), placeholder: '30ml' },
      { name: 'salePrice', label: t('f_salePrice'), type: 'number', min: 0, required: true },
      { name: 'costPrice', label: t('f_costPrice'), type: 'number', min: 0 },
      { name: 'stock', label: t('f_stock'), type: 'number', min: 0, required: true },
      { name: 'reorderLevel', label: t('f_reorder'), type: 'number', min: 0, hint: t('f_reorderHint') },
      { name: 'expiry', label: t('f_expiry'), type: 'month' },
      { name: 'batch', label: t('f_batch') },
      { name: 'barcode', label: t('f_barcode') },
      { name: 'rack', label: t('f_rack'), placeholder: 'A-3' },
      { name: 'notes', label: t('f_notes'), type: 'textarea', rows: 2, span: 'all' }
    ];
    var values = Object.assign({ form: 'Dilution', stock: isEdit ? p.stock : '', reorderLevel: isEdit ? p.reorderLevel : 2 }, p, { medicine: med ? med.name : '' });
    formModal({
      title: isEdit ? t('editProduct') : t('addProduct'), fields: fields, values: values, size: 'lg',
      deleteText: isEdit ? t('delete') : null,
      onDelete: async function () {
        var ok = await confirmDialog({ title: t('deleteProduct'), message: t('deleteProductMsg', { name: productLabel(p) }), danger: true, confirmText: t('delete') });
        if (!ok) return;
        await DB.softDelete('products', p.id);
        toast(t('deleted')); render();
      },
      onOpen: function (m, form) {
        var mi = form.elements.medicine, ni = form.elements.name;
        mi.addEventListener('change', function () {
          var mm = S.meds.filter(function (x) { return x.name.toLowerCase() === mi.value.trim().toLowerCase(); })[0];
          if (mm) {
            if (!ni.value) ni.value = mm.name;
            var dl = $('#f-potency-list', form);
            var mpf = medPotForms(mm);
            if (dl && mpf.pot.length) dl.innerHTML = mpf.pot.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
            if (!form.elements.potency.value && mpf.pot[0]) form.elements.potency.value = mpf.pot[0];
            if (!isEdit) form.elements.form.value = medDefaultForm(mm) || form.elements.form.value;
          }
        });
        if (!isEdit && p.name) setTimeout(function () { form.elements.salePrice.focus(); }, 80);
      },
      onSubmit: async function (v) {
        var mm = v.medicine ? S.meds.filter(function (x) { return x.name.toLowerCase() === v.medicine.toLowerCase(); })[0] : null;
        var rec = Object.assign({}, isEdit ? p : {}, v);
        delete rec.medicine;
        rec.medicineId = mm ? mm.id : (v.medicine ? null : null);
        rec.costPrice = v.costPrice == null ? 0 : v.costPrice;
        rec.reorderLevel = v.reorderLevel == null ? 0 : v.reorderLevel;
        await DB.put('products', rec);
        toast(isEdit ? t('saved') : t('productAdded', { name: productLabel(rec) }));
        render();
      }
    });
  }

  /* =====================================================================
   * POS / New invoice
   * ===================================================================== */
  function newCart() { return { lines: [], customerId: '', discount: 0, paid: null, method: 'Cash', notes: '' }; }
  function cartTotals(c) {
    var sub = 0;
    c.lines.forEach(function (l) { l.total = r2(l.qty * l.price - (l.discount || 0)); sub += l.total; });
    sub = r2(sub);
    var disc = Math.min(r2(c.discount || 0), sub);
    var taxable = r2(sub - disc);
    var rate = Number(S.settings.taxRate) || 0;
    var tax = r2(taxable * rate / 100);
    var total = r2(taxable + tax);
    var paid = c.paid == null ? (c.method === 'Credit' ? 0 : total) : r2(c.paid);
    var due = r2(Math.max(0, total - paid));
    return { subtotal: sub, discount: disc, tax: tax, rate: rate, total: total, paid: paid, due: due };
  }

  routes.pos = async function (root) {
    var products = await DB.getAll('products');
    var customers = (await DB.getAll('customers')).sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    if (!S.cart) S.cart = newCart();
    var cart = S.cart;
    var active = 0, results = [];

    root.innerHTML =
      '<div class="pos">' +
        '<section class="panel flush">' +
          '<div style="padding:14px 14px 10px"><label class="search"><span class="sr-only">' + esc(t('searchProducts')) + '</span>' + icon('finder') +
            '<input class="input" type="search" id="pos-search" data-search placeholder="' + esc(t('posSearchPh')) + '" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="pos-results" aria-autocomplete="list"><kbd>/</kbd></label>' +
            '<div class="small muted kbd-hint" style="margin-top:6px">' + esc(t('posKeysHint')) + '</div></div>' +
          '<div class="pos-results" id="pos-results" role="listbox" aria-label="' + esc(t('products')) + '"></div>' +
        '</section>' +
        '<section class="panel cart" aria-label="' + esc(t('cart')) + '">' +
          '<div class="row" style="margin-bottom:12px;flex-wrap:nowrap">' +
            '<div class="field grow"><label for="pos-cust">' + esc(t('customer')) + '</label><select class="input" id="pos-cust"><option value="">' + esc(t('walkIn')) + '</option>' +
              customers.map(function (c) { return '<option value="' + esc(c.id) + '"' + (cart.customerId === c.id ? ' selected' : '') + '>' + esc(c.name + (c.phone ? ' (' + c.phone + ')' : '')) + '</option>'; }).join('') + '</select></div>' +
            '<button class="btn icon" type="button" id="pos-addcust" style="align-self:flex-end" title="' + esc(t('quickAddCustomer')) + '" aria-label="' + esc(t('quickAddCustomer')) + '">' + icon('plus') + '</button>' +
          '</div>' +
          '<div class="cart-lines" id="cart-lines"></div>' +
          '<div id="cart-totals"></div>' +
        '</section>' +
      '</div>';

    var search = $('#pos-search', root), resEl = $('#pos-results', root);

    function findProducts(q) {
      var nq = norm(q);
      var list = products.filter(function (p) {
        if (!nq) return true;
        if (p.barcode && p.barcode === q.trim()) return true;
        var m = p.medicineId && S.medById[p.medicineId];
        return matchesAll(norm([p.name, p.potency, p.form, p.brand, p.barcode, p.packSize, m ? m.abbr + ' ' + m.nameUr : ''].join(' ')), nq);
      });
      list.sort(function (a, b) { return ((Number(b.stock) > 0) - (Number(a.stock) > 0)) || String(a.name).localeCompare(b.name); });
      return list.slice(0, 60);
    }
    function drawResults() {
      results = findProducts(search.value);
      if (active >= results.length) active = Math.max(0, results.length - 1);
      if (!products.length) {
        resEl.innerHTML = emptyState('vial', t('noProducts'), t('posNoProducts'), '<a class="btn primary" href="#/inventory">' + esc(t('nav_inventory')) + '</a>');
        return;
      }
      if (!results.length) { resEl.innerHTML = emptyState('finder', t('noMatch'), ''); return; }
      resEl.innerHTML = results.map(function (p, i) {
        var oos = (Number(p.stock) || 0) <= 0;
        return '<button type="button" class="pos-result' + (i === active ? ' active' : '') + (oos ? ' oos' : '') + '" role="option" aria-selected="' + (i === active) + '" data-i="' + i + '" id="pr-' + i + '">' +
          '<span><span class="cell-title">' + esc(productLabel(p)) + '</span></span><span class="price num">' + money(p.salePrice) + '</span>' +
          '<span class="cell-sub">' + esc([formLabel(p.form), p.brand, p.packSize].filter(Boolean).join(', ')) + '</span>' +
          '<span class="cell-sub num" style="text-align:end">' + (oos ? esc(t('outOfStock')) : esc(t('stockN', { n: fmtNumber(p.stock) }))) + '</span></button>';
      }).join('');
      search.setAttribute('aria-activedescendant', results.length ? 'pr-' + active : '');
    }
    function addProduct(p) {
      var line = cart.lines.filter(function (l) { return l.productId === p.id; })[0];
      var have = line ? line.qty : 0;
      if (have + 1 > (Number(p.stock) || 0)) { toast(t('notEnoughStock', { name: productLabel(p), n: fmtNumber(p.stock) }), 'error'); return; }
      if (line) line.qty += 1;
      else cart.lines.push({ productId: p.id, name: p.name, potency: p.potency || '', form: p.form || '', qty: 1, price: Number(p.salePrice) || 0, discount: 0, total: 0 });
      drawCart();
    }
    function stockOf(id) { var p = products.filter(function (x) { return x.id === id; })[0]; return p ? Number(p.stock) || 0 : 0; }

    function drawCart() {
      var lines = $('#cart-lines', root);
      if (!cart.lines.length) lines.innerHTML = emptyState('cart', t('cartEmpty'), t('cartEmptyHint'));
      else lines.innerHTML = cart.lines.map(function (l, i) {
        return '<div class="cart-line" data-li="' + i + '">' +
          '<div><div class="cl-name">' + esc(l.name + (l.potency ? ' ' + l.potency : '')) + '</div><div class="cl-meta">' + esc(formLabel(l.form)) + '</div></div>' +
          '<div class="cl-total num" data-total>' + money(r2(l.qty * l.price - (l.discount || 0))) + '</div>' +
          '<div class="cl-controls">' +
            '<span class="qty"><button type="button" data-q="-1" aria-label="' + esc(t('decrease')) + '">−</button><input type="number" inputmode="numeric" min="1" value="' + l.qty + '" data-qty aria-label="' + esc(t('qty')) + '"><button type="button" data-q="1" aria-label="' + esc(t('increase')) + '">+</button></span>' +
            '<label class="small muted">× <input class="mini-input" type="number" inputmode="decimal" min="0" step="any" value="' + l.price + '" data-price aria-label="' + esc(t('price')) + '"></label>' +
            '<label class="small muted">' + esc(t('disc')) + ' <input class="mini-input" type="number" inputmode="decimal" min="0" step="any" value="' + (l.discount || 0) + '" data-disc aria-label="' + esc(t('lineDiscount')) + '"></label>' +
            '<span class="grow"></span><button class="btn icon sm ghost" type="button" data-rm aria-label="' + esc(t('remove')) + '">' + icon('trash', 'sm') + '</button>' +
          '</div></div>';
      }).join('');
      drawTotals();
    }
    function drawTotals() {
      var T = cartTotals(cart);
      $('#cart-totals', root).innerHTML =
        '<div class="totals">' +
          '<span class="t-lbl">' + esc(t('subtotal')) + '</span><span class="t-val">' + money(T.subtotal) + '</span>' +
          '<label class="t-lbl" for="pos-disc">' + esc(t('invoiceDiscount')) + '</label><span class="t-val"><input class="mini-input" id="pos-disc" type="number" min="0" step="any" inputmode="decimal" value="' + (cart.discount || 0) + '"></span>' +
          (T.rate ? '<span class="t-lbl">' + esc(t('taxN', { n: T.rate })) + '</span><span class="t-val">' + money(T.tax) + '</span>' : '') +
          '<span class="t-lbl grand">' + esc(t('total')) + '</span><span class="t-val grand" id="pos-total">' + money(T.total) + '</span>' +
        '</div>' +
        '<div class="grid g2" style="margin-top:10px">' +
          '<div class="field"><label for="pos-method">' + esc(t('paymentMethod')) + '</label><select class="input" id="pos-method">' + PAY_METHODS.map(function (m) { return '<option value="' + m + '"' + (cart.method === m ? ' selected' : '') + '>' + esc(payLabel(m)) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label for="pos-paid">' + esc(t('paid')) + '</label><input class="input num" id="pos-paid" type="number" min="0" step="any" inputmode="decimal" value="' + T.paid + '"></div>' +
          '<div class="field span-all"><label for="pos-notes">' + esc(t('f_notes')) + '</label><input class="input" id="pos-notes" value="' + esc(cart.notes) + '" placeholder="' + esc(t('notesPh')) + '"></div>' +
        '</div>' +
        '<div class="row between" style="margin:12px 0"><span class="muted">' + esc(t('due')) + '</span><strong class="num" id="pos-due" style="color:' + (T.due > 0 ? 'var(--danger)' : 'var(--ok)') + '">' + money(T.due) + '</strong></div>' +
        '<div class="row pos-actions"><button class="btn ghost" type="button" id="pos-clear"' + (cart.lines.length ? '' : ' disabled') + '>' + esc(t('clear')) + '</button><span class="grow"></span>' +
          '<button class="btn" type="button" id="pos-save"' + (cart.lines.length ? '' : ' disabled') + '>' + esc(t('save')) + '</button>' +
          '<button class="btn primary" type="button" id="pos-saveprint"' + (cart.lines.length ? '' : ' disabled') + '>' + icon('print', 'sm') + esc(t('savePrint')) + '</button></div>';
    }
    function refreshTotalsLive() {
      // update totals without rebuilding inputs that may have focus
      var T = cartTotals(cart);
      $$('.cart-line', root).forEach(function (row) {
        var l = cart.lines[+row.getAttribute('data-li')];
        if (l) $('[data-total]', row).innerHTML = money(r2(l.qty * l.price - (l.discount || 0)));
      });
      var vals = $$('#cart-totals .totals .t-val', root);
      vals[0].innerHTML = money(T.subtotal);
      if (T.rate) vals[2].innerHTML = money(T.tax);
      $('#pos-total', root).innerHTML = money(T.total);
      var paid = $('#pos-paid', root);
      if (cart.paid == null && document.activeElement !== paid) paid.value = T.paid;
      var due = $('#pos-due', root);
      due.innerHTML = money(T.due);
      due.style.color = T.due > 0 ? 'var(--danger)' : 'var(--ok)';
    }

    drawResults();
    drawCart();

    search.addEventListener('input', function () { active = 0; drawResults(); });
    search.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(results.length - 1, active + 1); drawResults(); var a = $('#pr-' + active, root); if (a) a.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); drawResults(); var b = $('#pr-' + active, root); if (b) b.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (results[active]) { addProduct(results[active]); search.value = ''; active = 0; drawResults(); }
      }
    });
    resEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-i]');
      if (!b) return;
      addProduct(results[+b.getAttribute('data-i')]);
    });

    var linesEl = $('#cart-lines', root);
    linesEl.addEventListener('click', function (e) {
      var row = e.target.closest('[data-li]');
      if (!row) return;
      var l = cart.lines[+row.getAttribute('data-li')];
      var qb = e.target.closest('[data-q]');
      if (qb) {
        var nq = l.qty + (+qb.getAttribute('data-q'));
        if (nq < 1) return;
        if (nq > stockOf(l.productId)) { toast(t('notEnoughStock', { name: l.name, n: fmtNumber(stockOf(l.productId)) }), 'error'); return; }
        l.qty = nq; drawCart(); return;
      }
      if (e.target.closest('[data-rm]')) { cart.lines.splice(+row.getAttribute('data-li'), 1); drawCart(); }
    });
    linesEl.addEventListener('input', function (e) {
      var row = e.target.closest('[data-li]');
      if (!row) return;
      var l = cart.lines[+row.getAttribute('data-li')];
      if (e.target.matches('[data-qty]')) {
        var q = Math.floor(num(e.target.value, 0));
        if (q >= 1) {
          if (q > stockOf(l.productId)) { toast(t('notEnoughStock', { name: l.name, n: fmtNumber(stockOf(l.productId)) }), 'error'); q = stockOf(l.productId); e.target.value = q; }
          l.qty = q;
        }
      }
      if (e.target.matches('[data-price]')) l.price = Math.max(0, num(e.target.value, 0));
      if (e.target.matches('[data-disc]')) l.discount = Math.max(0, num(e.target.value, 0));
      refreshTotalsLive();
    });
    var tot = $('#cart-totals', root);
    tot.addEventListener('input', function (e) {
      if (e.target.id === 'pos-disc') { cart.discount = Math.max(0, num(e.target.value, 0)); refreshTotalsLive(); }
      if (e.target.id === 'pos-paid') { cart.paid = e.target.value === '' ? null : Math.max(0, num(e.target.value, 0)); refreshTotalsLive(); }
      if (e.target.id === 'pos-notes') cart.notes = e.target.value;
    });
    tot.addEventListener('change', function (e) {
      if (e.target.id === 'pos-method') { cart.method = e.target.value; if (cart.method === 'Credit') cart.paid = null; drawTotals(); }
    });
    tot.addEventListener('click', async function (e) {
      if (e.target.closest('#pos-clear')) {
        if (await confirmDialog({ title: t('clearCart'), message: t('clearCartMsg'), confirmText: t('clear') })) { S.cart = cart = newCart(); $('#pos-cust', root).value = ''; drawCart(); }
      }
      var sv = e.target.closest('#pos-save, #pos-saveprint');
      if (sv) {
        sv.disabled = true;
        try {
          var inv = await saveInvoice(cart);
          if (inv) {
            S.cart = cart = newCart();
            products = await DB.getAll('products');
            $('#pos-cust', root).value = '';
            drawCart(); drawResults();
            toast(t('invoiceSaved', { no: inv.number }));
            if (sv.id === 'pos-saveprint') printInvoice(inv);
            search.focus();
          }
        } catch (err) { console.error(err); toast(err.message || String(err), 'error'); }
        sv.disabled = false;
      }
    });
    $('#pos-cust', root).addEventListener('change', function (e) { cart.customerId = e.target.value; });
    $('#pos-addcust', root).addEventListener('click', function () {
      customerForm(null, function (c) {
        customers.push(c);
        var sel = $('#pos-cust', root);
        sel.insertAdjacentHTML('beforeend', '<option value="' + esc(c.id) + '">' + esc(c.name + (c.phone ? ' (' + c.phone + ')' : '')) + '</option>');
        sel.value = c.id; cart.customerId = c.id;
        return false;
      });
    });
    root._after = function () { if (window.matchMedia('(min-width: 900px)').matches) search.focus(); };
  };

  async function saveInvoice(cart) {
    if (!cart.lines.length) { toast(t('cartEmpty'), 'error'); return null; }
    var s = await DB.getSettings();
    S.settings = s;
    var T = cartTotals(cart);
    var products = {};
    (await DB.getAll('products')).forEach(function (p) { products[p.id] = p; });
    for (var i = 0; i < cart.lines.length; i++) {
      var l = cart.lines[i], p = products[l.productId];
      if (!p) throw new Error(t('productMissing', { name: l.name }));
      if (l.qty > (Number(p.stock) || 0)) throw new Error(t('notEnoughStock', { name: productLabel(p), n: fmtNumber(p.stock) }));
    }
    var customer = cart.customerId ? await DB.get('customers', cart.customerId) : null;
    if (T.due > 0 && !customer) { toast(t('dueNeedsCustomer'), 'error'); return null; }
    var no = Math.max(1, Math.floor(Number(s.nextInvoiceNo) || 1));
    var prefix = s.invoicePrefix || 'INV-';
    /* Never reuse a number (e.g. after QR sync brought in invoices from another device with the same prefix). */
    var usedNos = {};
    (await DB.getAll('invoices', { includeDeleted: true })).forEach(function (x) { usedNos[x.number] = true; });
    while (usedNos[nextNo(prefix, no)]) no++;
    var inv = {
      number: nextNo(prefix, no),
      date: new Date().toISOString(),
      customerId: customer ? customer.id : null,
      customerName: customer ? customer.name : t('walkIn'),
      items: cart.lines.map(function (l) { return { productId: l.productId, name: l.name, potency: l.potency, form: l.form, qty: l.qty, price: r2(l.price), discount: r2(l.discount || 0), total: r2(l.qty * l.price - (l.discount || 0)) }; }),
      subtotal: T.subtotal, discount: T.discount, tax: T.tax, taxRate: T.rate, total: T.total,
      paid: Math.min(T.paid, T.total), due: T.due,
      paymentMethod: cart.method,
      status: T.due <= 0 ? 'paid' : (T.paid > 0 ? 'partial' : 'unpaid'),
      notes: cart.notes || ''
    };
    var touched = {};
    inv.items.forEach(function (it) {
      var p = touched[it.productId] || Object.assign({}, products[it.productId]);
      p.stock = r2((Number(p.stock) || 0) - it.qty);
      touched[it.productId] = p;
    });
    var map = { invoices: [inv], products: Object.keys(touched).map(function (k) { return touched[k]; }), settings: [{ key: 'nextInvoiceNo', value: no + 1 }] };
    if (customer && T.due > 0) map.customers = [Object.assign({}, customer, { balance: r2((Number(customer.balance) || 0) + T.due) })];
    var res = await DB.putMulti(map);
    return res.invoices[0];
  }

  async function voidInvoice(inv) {
    if (inv.deleted) return;
    var products = await DB.getAll('products', { includeDeleted: true });
    var byId = {};
    products.forEach(function (p) { byId[p.id] = p; });
    var touched = {};
    (inv.items || []).forEach(function (it) {
      var p = touched[it.productId] || (byId[it.productId] && Object.assign({}, byId[it.productId]));
      if (!p) return;
      p.stock = r2((Number(p.stock) || 0) + it.qty);
      touched[it.productId] = p;
    });
    var map = { invoices: [Object.assign({}, inv, { deleted: true, voidedAt: Date.now() })], products: Object.keys(touched).map(function (k) { return touched[k]; }) };
    if (inv.customerId && inv.due > 0) {
      var c = await DB.get('customers', inv.customerId);
      if (c) map.customers = [Object.assign({}, c, { balance: r2(Math.max(0, (Number(c.balance) || 0) - inv.due)) })];
    }
    await DB.putMulti(map);
  }

  /* =====================================================================
   * Invoices
   * ===================================================================== */
  routes.invoices = async function (root) {
    var all = await DB.getAll('invoices', { includeDeleted: true });
    all.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    var st = S.invListState || (S.invListState = { q: '', from: '', to: '', status: '' });
    root.innerHTML =
      '<div class="toolbar">' +
        '<label class="search"><span class="sr-only">' + esc(t('searchInvoices')) + '</span>' + icon('finder') + '<input class="input" type="search" data-search id="il-q" placeholder="' + esc(t('searchInvoicesPh')) + '" value="' + esc(st.q) + '"><kbd>/</kbd></label>' +
        '<input class="input" type="date" id="il-from" aria-label="' + esc(t('from')) + '" value="' + esc(st.from) + '" style="width:auto">' +
        '<input class="input" type="date" id="il-to" aria-label="' + esc(t('to')) + '" value="' + esc(st.to) + '" style="width:auto">' +
        '<select class="input" id="il-status" aria-label="' + esc(t('status')) + '"><option value="">' + esc(t('allStatuses')) + '</option>' + ['paid', 'partial', 'unpaid', 'void'].map(function (x) { return '<option value="' + x + '"' + (st.status === x ? ' selected' : '') + '>' + esc(t('status_' + x)) + '</option>'; }).join('') + '</select>' +
        '<a class="btn primary" href="#/pos">' + icon('plus', 'sm') + esc(t('newInvoice')) + '</a>' +
      '</div>' +
      '<div class="panel flush" id="il-table"></div>';
    function draw() {
      var q = norm(st.q);
      var from = st.from ? parseISODate(st.from) : 0;
      var to = st.to ? parseISODate(st.to) + 86400000 : Infinity;
      var res = all.filter(function (i) {
        var d = new Date(i.date).getTime();
        if (d < from || d >= to) return false;
        if (st.status === 'void' && !i.deleted) return false;
        if (st.status && st.status !== 'void' && (i.deleted || i.status !== st.status)) return false;
        if (q && !matchesAll(norm(i.number + ' ' + i.customerName + ' ' + (i.items || []).map(function (x) { return x.name; }).join(' ')), q)) return false;
        return true;
      });
      var tbl = $('#il-table', root);
      if (!res.length) { tbl.innerHTML = all.length ? emptyState('files', t('noMatch'), '') : emptyState('files', t('noInvoicesYet'), t('noInvoicesHint'), '<a class="btn primary" href="#/pos">' + esc(t('newInvoice')) + '</a>'); return; }
      var sum = res.filter(function (i) { return !i.deleted; }).reduce(function (a, i) { return a + i.total; }, 0);
      tbl.innerHTML = '<div class="table-wrap"><table class="table stack-sm"><thead><tr><th>' + esc(t('invoiceNo')) + '</th><th>' + esc(t('date')) + '</th><th>' + esc(t('customer')) + '</th><th class="num">' + esc(t('items')) + '</th><th>' + esc(t('status')) + '</th><th class="num">' + esc(t('total')) + '</th></tr></thead><tbody>' +
        res.map(function (i) {
          return '<tr class="clickable' + (i.deleted ? ' voided' : '') + '" data-id="' + esc(i.id) + '" tabindex="0"><td class="primary"><span class="cell-title num">' + esc(i.number) + '</span></td><td class="cell-sub hide-sm" style="font-size:inherit">' + esc(fmtDateTime(i.date)) + '</td><td class="primary">' + esc(i.customerName || t('walkIn')) + '<div class="cell-sub" style="display:none"></div></td><td class="num hide-sm">' + (i.items || []).length + '</td><td>' + statusBadge(i) + '</td><td class="num end"><strong>' + money(i.total) + '</strong></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="row between" style="padding:12px 16px;border-top:1px solid var(--line)"><span class="muted">' + esc(t('nInvoices', { n: res.length })) + '</span><span>' + esc(t('total')) + ': <strong>' + money(sum) + '</strong></span></div>';
    }
    draw();
    var q = $('#il-q', root);
    q.addEventListener('input', debounce(function () { st.q = q.value; draw(); }, 120));
    $('#il-from', root).addEventListener('change', function (e) { st.from = e.target.value; draw(); });
    $('#il-to', root).addEventListener('change', function (e) { st.to = e.target.value; draw(); });
    $('#il-status', root).addEventListener('change', function (e) { st.status = e.target.value; draw(); });
    var tbl = $('#il-table', root);
    function open(e) { var tr = e.target.closest('tr[data-id]'); if (tr) go('#/invoice/' + tr.getAttribute('data-id')); }
    tbl.addEventListener('click', open);
    tbl.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(e); });
  };

  routes.invoice = async function (root, id) {
    var inv = await DB.get('invoices', id);
    if (!inv) { root.innerHTML = emptyState('files', t('notFound'), '', '<a class="btn" href="#/invoices">' + esc(t('nav_invoices')) + '</a>'); return; }
    $('#page-title').textContent = inv.number;
    root.innerHTML =
      '<div class="row" style="margin:6px 0 16px"><a class="btn ghost" href="#/invoices">' + icon('back', 'sm flip') + esc(t('nav_invoices')) + '</a><span class="grow"></span>' +
        statusBadge(inv) +
        '<button class="btn" type="button" id="iv-print">' + icon('print', 'sm') + esc(t('print')) + '</button>' +
        (inv.deleted ? '' : '<button class="btn danger" type="button" id="iv-void">' + esc(t('voidInvoice')) + '</button>') +
      '</div>' +
      (inv.deleted ? '<div class="banner">' + icon('alert') + '<div class="grow">' + esc(t('voidedOn', { date: fmtDateTime(inv.voidedAt || inv.updatedAt) })) + '</div></div>' : '') +
      '<div class="inv-preview" style="max-width:820px">' + invoiceHTML(inv, S.settings, false) + '</div>';
    $('#iv-print', root).addEventListener('click', function () { printInvoice(inv); });
    var vb = $('#iv-void', root);
    if (vb) vb.addEventListener('click', async function () {
      var ok = await confirmDialog({ title: t('voidInvoice'), message: t('voidMsg', { no: inv.number }), danger: true, confirmText: t('voidInvoice') });
      if (!ok) return;
      await voidInvoice(inv);
      toast(t('invoiceVoided', { no: inv.number }));
      render();
    });
  };

  function invoiceHTML(inv, s, thermal) {
    var rows = (inv.items || []).map(function (it, i) {
      return '<tr><td class="hide-thermal">' + (i + 1) + '</td><td>' + esc(it.name + (it.potency ? ' ' + it.potency : '')) + (it.form && !thermal ? '<div style="font-size:8.5pt;color:#555">' + esc(it.form) + '</div>' : '') + '</td><td class="r">' + fmtNumber(it.qty) + '</td><td class="r">' + fmtNumber(it.price) + '</td>' +
        (thermal ? '' : '<td class="r">' + (it.discount ? fmtNumber(it.discount) : '') + '</td>') + '<td class="r">' + fmtNumber(it.total) + '</td></tr>';
    }).join('');
    var cur = esc(s.currency || 'Rs');
    var d = new Date(inv.date);
    var dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return '<div class="pr' + (thermal ? ' thermal' : '') + '">' +
      '<div class="pr-head"><div><h1>' + esc(s.storeName || 'HomeoStore') + '</h1>' +
        (s.address ? '<div>' + esc(s.address) + '</div>' : '') + (s.phone ? '<div>' + esc(s.phone) + '</div>' : '') + '</div>' +
        '<div class="pr-meta"><div class="pr-title">INVOICE</div><div><b>' + esc(inv.number) + '</b></div><div>' + esc(dateStr) + '</div>' +
        '<div>Customer: ' + esc(inv.customerName || 'Walk-in') + '</div>' + (inv.deleted ? '<div class="void-stamp">VOID</div>' : '') + '</div></div>' +
      '<table><thead><tr><th class="hide-thermal">#</th><th>Item</th><th class="r">Qty</th><th class="r">Price</th>' + (thermal ? '' : '<th class="r">Disc.</th>') + '<th class="r">Amount</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="pr-totals"><tbody>' +
        '<tr><td>Subtotal</td><td class="r">' + fmtNumber(inv.subtotal) + '</td></tr>' +
        (inv.discount ? '<tr><td>Discount</td><td class="r">−' + fmtNumber(inv.discount) + '</td></tr>' : '') +
        (inv.tax ? '<tr><td>Tax' + (inv.taxRate ? ' (' + inv.taxRate + '%)' : '') + '</td><td class="r">' + fmtNumber(inv.tax) + '</td></tr>' : '') +
        '<tr class="g"><td>Total (' + cur + ')</td><td class="r">' + fmtNumber(inv.total) + '</td></tr>' +
        '<tr><td>Paid (' + esc(inv.paymentMethod || '') + ')</td><td class="r">' + fmtNumber(inv.paid) + '</td></tr>' +
        (inv.due ? '<tr><td><b>Balance due</b></td><td class="r"><b>' + fmtNumber(inv.due) + '</b></td></tr>' : '') +
      '</tbody></table>' +
      (inv.notes ? '<div style="margin-top:8pt">Note: ' + esc(inv.notes) + '</div>' : '') +
      '<div class="pr-foot">' + esc(s.invoiceFooter || '') + '</div>' +
    '</div>';
  }

  function printInvoice(inv) {
    var s = S.settings;
    var thermal = s.paperSize === '80mm';
    var area = $('#print-area');
    area.innerHTML = invoiceHTML(inv, s, thermal);
    var st = $('#print-page-style');
    if (!st) { st = document.createElement('style'); st.id = 'print-page-style'; document.head.appendChild(st); }
    st.textContent = thermal ? '@page { size: 80mm auto; margin: 4mm; }' : '@page { size: A4; margin: 14mm; }';
    if (window.HomeoNative && typeof window.HomeoNative.print === 'function') { window.HomeoNative.print(area.innerHTML); return; }
    setTimeout(function () { try { window.print(); } catch (e) { toast(t('printFailed'), 'error'); } }, 50);
  }

  /* =====================================================================
   * Customers
   * ===================================================================== */
  function customerForm(c, after) {
    var isEdit = !!(c && c.id);
    formModal({
      title: isEdit ? t('editCustomer') : t('addCustomer'),
      fields: [
        { name: 'name', label: t('f_name'), required: true },
        { name: 'phone', label: t('f_phone'), type: 'tel' },
        { name: 'address', label: t('f_address'), span: 'all' },
        { name: 'notes', label: t('f_notes'), type: 'textarea', rows: 2, span: 'all' }
      ],
      values: c || {},
      deleteText: isEdit ? t('delete') : null,
      onDelete: async function () {
        var ok = await confirmDialog({ title: t('deleteCustomer'), message: t('deleteCustomerMsg', { name: c.name }), danger: true, confirmText: t('delete') });
        if (!ok) return;
        await DB.softDelete('customers', c.id); toast(t('deleted')); go('#/customers');
      },
      onSubmit: async function (v) {
        var rec = await DB.put('customers', Object.assign({ balance: 0 }, c || {}, v));
        toast(t('saved'));
        if (after) { after(rec); return; }
        render();
      }
    });
  }

  routes.customers = async function (root) {
    var customers = (await DB.getAll('customers')).sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    var invs = await DB.getAll('invoices');
    var countBy = {};
    invs.forEach(function (i) { if (i.customerId) countBy[i.customerId] = (countBy[i.customerId] || 0) + 1; });
    var st = S.custState || (S.custState = { q: '' });
    root.innerHTML =
      '<div class="toolbar"><label class="search"><span class="sr-only">' + esc(t('searchCustomers')) + '</span>' + icon('finder') + '<input class="input" type="search" data-search id="cu-q" placeholder="' + esc(t('searchCustomersPh')) + '" value="' + esc(st.q) + '"><kbd>/</kbd></label>' +
      '<button class="btn primary" type="button" id="cu-add">' + icon('plus', 'sm') + esc(t('addCustomer')) + '</button></div>' +
      '<div class="panel flush" id="cu-table"></div>';
    function draw() {
      var q = norm(st.q);
      var res = customers.filter(function (c) { return !q || matchesAll(norm(c.name + ' ' + c.phone + ' ' + c.address), q); });
      var tbl = $('#cu-table', root);
      if (!res.length) { tbl.innerHTML = customers.length ? emptyState('users', t('noMatch'), '') : emptyState('users', t('noCustomers'), t('noCustomersHint'), '<button class="btn primary" type="button" data-act="add">' + esc(t('addCustomer')) + '</button>'); return; }
      tbl.innerHTML = '<div class="table-wrap"><table class="table stack-sm"><thead><tr><th>' + esc(t('f_name')) + '</th><th>' + esc(t('f_phone')) + '</th><th class="num">' + esc(t('nav_invoices')) + '</th><th class="num">' + esc(t('balance')) + '</th></tr></thead><tbody>' +
        res.map(function (c) {
          var b = Number(c.balance) || 0;
          return '<tr class="clickable" data-id="' + esc(c.id) + '" tabindex="0"><td class="primary"><div class="cell-title">' + esc(c.name) + '</div>' + (c.address ? '<div class="cell-sub">' + esc(c.address) + '</div>' : '') + '</td><td class="num" data-l="' + esc(t('f_phone')) + '">' + esc(c.phone || '') + '</td><td class="num hide-sm">' + (countBy[c.id] || 0) + '</td><td class="num end">' + (b > 0 ? '<span class="badge danger">' + money(b) + '</span>' : '<span class="muted">' + money(0) + '</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    draw();
    var q = $('#cu-q', root);
    q.addEventListener('input', debounce(function () { st.q = q.value; draw(); }, 120));
    $('#cu-add', root).addEventListener('click', function () { customerForm(); });
    var tbl = $('#cu-table', root);
    function open(e) {
      if (e.target.closest('[data-act="add"]')) { customerForm(); return; }
      var tr = e.target.closest('tr[data-id]'); if (tr) go('#/customer/' + tr.getAttribute('data-id'));
    }
    tbl.addEventListener('click', open);
    tbl.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(e); });
  };

  routes.customer = async function (root, id) {
    var c = await DB.get('customers', id);
    if (!c || c.deleted) { root.innerHTML = emptyState('users', t('notFound'), '', '<a class="btn" href="#/customers">' + esc(t('nav_customers')) + '</a>'); return; }
    $('#page-title').textContent = c.name;
    var invs = (await DB.getAll('invoices', { includeDeleted: true })).filter(function (i) { return i.customerId === id; }).sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    var spent = invs.filter(function (i) { return !i.deleted; }).reduce(function (a, i) { return a + i.total; }, 0);
    var bal = Number(c.balance) || 0;
    var pays = (c.payments || []).slice().reverse();
    root.innerHTML =
      '<div class="row" style="margin:6px 0 16px"><a class="btn ghost" href="#/customers">' + icon('back', 'sm flip') + esc(t('nav_customers')) + '</a><span class="grow"></span>' +
        '<button class="btn" type="button" id="cv-edit">' + icon('edit', 'sm') + esc(t('edit')) + '</button>' +
        '<button class="btn" type="button" id="cv-pay"' + (bal > 0 ? '' : ' disabled') + '>' + icon('wallet', 'sm') + esc(t('recordPayment')) + '</button>' +
        '<button class="btn primary" type="button" id="cv-new">' + icon('receipt', 'sm') + esc(t('newInvoice')) + '</button></div>' +
      '<div class="grid g3" style="margin-bottom:18px">' +
        '<div class="panel"><dl class="dl"><dt>' + esc(t('f_phone')) + '</dt><dd class="num">' + esc(c.phone || '—') + '</dd><dt>' + esc(t('f_address')) + '</dt><dd>' + esc(c.address || '—') + '</dd>' + (c.notes ? '<dt>' + esc(t('f_notes')) + '</dt><dd>' + esc(c.notes) + '</dd>' : '') + '</dl></div>' +
        '<div class="kpi ' + (bal > 0 ? 'danger' : '') + '"><div class="k-label">' + esc(t('balanceDue')) + '</div><div class="k-value">' + money(bal) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('totalPurchases')) + '</div><div class="k-value">' + money(spent) + '</div><div class="k-sub">' + esc(t('nInvoices', { n: invs.filter(function (i) { return !i.deleted; }).length })) + '</div></div>' +
      '</div>' +
      '<div class="grid g2">' +
        '<section class="panel flush"><div class="panel-head"><h2>' + esc(t('purchaseHistory')) + '</h2></div>' +
          (invs.length ? '<div class="list">' + invs.map(function (i) {
            return '<a class="list-item" style="text-decoration:none" href="#/invoice/' + esc(i.id) + '"><div class="grow"><div class="title num">' + esc(i.number) + '</div><div class="cell-sub">' + esc(fmtDateTime(i.date)) + ', ' + esc(t('nItems', { n: (i.items || []).length })) + '</div></div>' + statusBadge(i) + '<span class="num">' + money(i.total) + '</span></a>';
          }).join('') + '</div>' : emptyState('receipt', t('noInvoicesYet'), '')) +
        '</section>' +
        '<section class="panel flush"><div class="panel-head"><h2>' + esc(t('payments')) + '</h2></div>' +
          (pays.length ? '<div class="list">' + pays.map(function (p) {
            return '<div class="list-item" style="cursor:default"><div class="grow"><div class="title">' + money(p.amount) + '</div><div class="cell-sub">' + esc(fmtDateTime(p.date)) + ', ' + esc(payLabel(p.method)) + (p.note ? ', ' + esc(p.note) : '') + '</div></div></div>';
          }).join('') + '</div>' : emptyState('wallet', t('noPayments'), '')) +
        '</section>' +
      '</div>';
    $('#cv-edit', root).addEventListener('click', function () { customerForm(c); });
    $('#cv-new', root).addEventListener('click', function () { if (!S.cart) S.cart = newCart(); S.cart.customerId = c.id; go('#/pos'); });
    $('#cv-pay', root).addEventListener('click', function () {
      formModal({
        title: t('recordPayment'), size: 'sm', cols: 1,
        fields: [
          { name: 'amount', label: t('amount'), type: 'number', min: 0.01, required: true, hint: t('balanceDue') + ': ' + moneyText(bal) },
          { name: 'method', label: t('paymentMethod'), type: 'select', options: PAY_METHODS.filter(function (m) { return m !== 'Credit'; }).map(function (m) { return { v: m, l: payLabel(m) }; }) },
          { name: 'note', label: t('f_notes') }
        ],
        values: { amount: bal, method: 'Cash' },
        onSubmit: async function (v) {
          var amt = r2(Math.min(v.amount, bal));
          var fresh = await DB.get('customers', c.id);
          fresh.payments = (fresh.payments || []).concat([{ date: new Date().toISOString(), amount: amt, method: v.method, note: v.note }]);
          fresh.balance = r2(Math.max(0, (Number(fresh.balance) || 0) - amt));
          await DB.put('customers', fresh);
          toast(t('paymentRecorded', { amt: moneyText(amt) }));
          render();
        }
      });
    });
  };

  /* =====================================================================
   * Purchases & suppliers
   * ===================================================================== */
  function supplierForm(sp, after) {
    var isEdit = !!(sp && sp.id);
    formModal({
      title: isEdit ? t('editSupplier') : t('addSupplier'),
      fields: [
        { name: 'name', label: t('f_name'), required: true },
        { name: 'phone', label: t('f_phone'), type: 'tel' },
        { name: 'address', label: t('f_address'), span: 'all' },
        { name: 'notes', label: t('f_notes'), type: 'textarea', rows: 2, span: 'all' }
      ],
      values: sp || {},
      deleteText: isEdit ? t('delete') : null,
      onDelete: async function () {
        if (!(await confirmDialog({ title: t('deleteSupplier'), message: t('deleteCustomerMsg', { name: sp.name }), danger: true, confirmText: t('delete') }))) return;
        await DB.softDelete('suppliers', sp.id); toast(t('deleted')); render();
      },
      onSubmit: async function (v) {
        var rec = await DB.put('suppliers', Object.assign({}, sp || {}, v));
        toast(t('saved'));
        if (after) { after(rec); return; }
        render();
      }
    });
  }

  routes.purchases = async function (root) {
    var st = S.purState || (S.purState = { tab: 'purchases' });
    var purchases = (await DB.getAll('purchases', { includeDeleted: true })).sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    var suppliers = (await DB.getAll('suppliers')).sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    root.innerHTML =
      '<div class="row between" style="margin:6px 0 4px"><div class="tabs" role="tablist">' +
        '<button role="tab" type="button" data-tab="purchases" aria-selected="' + (st.tab === 'purchases') + '">' + esc(t('purchases')) + '</button>' +
        '<button role="tab" type="button" data-tab="suppliers" aria-selected="' + (st.tab === 'suppliers') + '">' + esc(t('suppliers')) + '</button></div>' +
        '<button class="btn primary" type="button" id="pu-add">' + icon('plus', 'sm') + esc(st.tab === 'purchases' ? t('newPurchase') : t('addSupplier')) + '</button></div>' +
      '<div class="panel flush" id="pu-body"></div>';
    var body = $('#pu-body', root);
    if (st.tab === 'purchases') {
      body.innerHTML = purchases.length ? '<div class="table-wrap"><table class="table stack-sm"><thead><tr><th>' + esc(t('number')) + '</th><th>' + esc(t('date')) + '</th><th>' + esc(t('supplier')) + '</th><th class="num">' + esc(t('items')) + '</th><th class="num">' + esc(t('total')) + '</th></tr></thead><tbody>' +
        purchases.map(function (p) {
          return '<tr class="clickable' + (p.deleted ? ' voided' : '') + '" data-id="' + esc(p.id) + '" tabindex="0"><td class="primary"><span class="cell-title num">' + esc(p.number) + '</span>' + (p.deleted ? ' <span class="badge">' + esc(t('status_void')) + '</span>' : '') + '</td><td class="hide-sm">' + esc(fmtDate(p.date)) + '</td><td class="primary">' + esc(p.supplierName || '—') + '</td><td class="num hide-sm">' + (p.items || []).length + '</td><td class="num end"><strong>' + money(p.total) + '</strong></td></tr>';
        }).join('') + '</tbody></table></div>' : emptyState('truck', t('noPurchases'), t('noPurchasesHint'));
    } else {
      var totals = {};
      purchases.forEach(function (p) { if (!p.deleted && p.supplierId) totals[p.supplierId] = (totals[p.supplierId] || 0) + p.total; });
      body.innerHTML = suppliers.length ? '<div class="table-wrap"><table class="table stack-sm"><thead><tr><th>' + esc(t('f_name')) + '</th><th>' + esc(t('f_phone')) + '</th><th class="num">' + esc(t('totalPurchased')) + '</th></tr></thead><tbody>' +
        suppliers.map(function (s) { return '<tr class="clickable" data-sid="' + esc(s.id) + '" tabindex="0"><td class="primary"><div class="cell-title">' + esc(s.name) + '</div>' + (s.address ? '<div class="cell-sub">' + esc(s.address) + '</div>' : '') + '</td><td class="num">' + esc(s.phone || '') + '</td><td class="num end">' + money(totals[s.id] || 0) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : emptyState('truck', t('noSuppliers'), t('noSuppliersHint'));
    }
    $$('[data-tab]', root).forEach(function (b) { b.addEventListener('click', function () { st.tab = b.getAttribute('data-tab'); render(); }); });
    $('#pu-add', root).addEventListener('click', function () { if (st.tab === 'purchases') purchaseForm(suppliers); else supplierForm(); });
    function open(e) {
      var tr = e.target.closest('tr[data-id]');
      if (tr) { openPurchase(purchases.filter(function (p) { return p.id === tr.getAttribute('data-id'); })[0]); return; }
      var sr = e.target.closest('tr[data-sid]');
      if (sr) supplierForm(suppliers.filter(function (s) { return s.id === sr.getAttribute('data-sid'); })[0]);
    }
    body.addEventListener('click', open);
    body.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(e); });
  };

  function openPurchase(p) {
    openDrawer({
      title: p.number,
      body: '<dl class="dl" style="margin-bottom:16px"><dt>' + esc(t('date')) + '</dt><dd>' + esc(fmtDate(p.date)) + '</dd><dt>' + esc(t('supplier')) + '</dt><dd>' + esc(p.supplierName || '—') + '</dd><dt>' + esc(t('paid')) + '</dt><dd>' + money(p.paid) + '</dd>' + (p.notes ? '<dt>' + esc(t('f_notes')) + '</dt><dd>' + esc(p.notes) + '</dd>' : '') + '</dl>' +
        '<div class="panel flush"><table class="table"><thead><tr><th>' + esc(t('product')) + '</th><th class="num">' + esc(t('qty')) + '</th><th class="num">' + esc(t('cost')) + '</th><th class="num">' + esc(t('total')) + '</th></tr></thead><tbody>' +
        (p.items || []).map(function (it) { return '<tr><td>' + esc(it.name) + '</td><td class="num">' + fmtNumber(it.qty) + '</td><td class="num">' + money(it.cost) + '</td><td class="num">' + money(it.total) + '</td></tr>'; }).join('') +
        '<tr><td colspan="3"><strong>' + esc(t('total')) + '</strong></td><td class="num"><strong>' + money(p.total) + '</strong></td></tr></tbody></table></div>' +
        (p.deleted ? '<p class="muted" style="margin-top:12px">' + esc(t('purchaseVoided')) + '</p>' : ''),
      foot: p.deleted ? '' : '<button class="btn danger" type="button" id="pv-void">' + esc(t('voidPurchase')) + '</button>',
      onOpen: function (d) {
        var b = $('#pv-void', d);
        if (b) b.addEventListener('click', async function () {
          if (!(await confirmDialog({ title: t('voidPurchase'), message: t('voidPurchaseMsg'), danger: true, confirmText: t('voidPurchase') }))) return;
          var prods = await DB.getAll('products', { includeDeleted: true });
          var byId = {}; prods.forEach(function (x) { byId[x.id] = x; });
          var touched = {};
          (p.items || []).forEach(function (it) {
            var pr = touched[it.productId] || (byId[it.productId] && Object.assign({}, byId[it.productId]));
            if (!pr) return;
            pr.stock = r2((Number(pr.stock) || 0) - it.qty);
            touched[it.productId] = pr;
          });
          await DB.putMulti({ purchases: [Object.assign({}, p, { deleted: true })], products: Object.keys(touched).map(function (k) { return touched[k]; }) });
          toast(t('saved')); closeDrawer(); render();
        });
      }
    });
  }

  async function purchaseForm(suppliers) {
    var products = (await DB.getAll('products')).sort(function (a, b) { return String(a.name).localeCompare(b.name); });
    if (!products.length) { toast(t('addProductsFirst'), 'error'); return; }
    var labels = products.map(function (p) { return productLabel(p) + (p.brand ? ' — ' + p.brand : '') + (p.packSize ? ' ' + p.packSize : ''); });
    var lines = [{ pi: '', qty: 1, cost: '' }];
    var body =
      '<div class="grid g2">' +
        '<div class="field"><label for="pf-sup">' + esc(t('supplier')) + '</label><select class="input" id="pf-sup"><option value="">' + esc(t('noSupplier')) + '</option>' + suppliers.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</select>' + (suppliers.length ? '' : '<span class="hint">' + esc(t('addSupplierHint')) + '</span>') + '</div>' +
        '<div class="field"><label for="pf-date">' + esc(t('date')) + '</label><input class="input" type="date" id="pf-date" value="' + isoDate(Date.now()) + '"></div>' +
      '</div>' +
      '<datalist id="pf-products">' + labels.map(function (l) { return '<option value="' + esc(l) + '">'; }).join('') + '</datalist>' +
      '<h3 style="margin:16px 0 8px">' + esc(t('items')) + '</h3><div id="pf-lines" class="stack" style="gap:8px"></div>' +
      '<button class="btn sm" type="button" id="pf-addline" style="margin-top:8px">' + icon('plus', 'sm') + esc(t('addLine')) + '</button>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" id="pf-upcost" checked> <span>' + esc(t('updateCost')) + '</span></label>' +
      '<div class="grid g2" style="margin-top:6px"><div class="field"><label for="pf-paid">' + esc(t('paid')) + '</label><input class="input num" type="number" min="0" step="any" id="pf-paid"></div>' +
      '<div class="field"><label for="pf-notes">' + esc(t('f_notes')) + '</label><input class="input" id="pf-notes"></div></div>' +
      '<div class="row between" style="margin-top:14px;font-size:1.15em"><span>' + esc(t('total')) + '</span><strong id="pf-total">' + money(0) + '</strong></div>';
    openModal({
      title: t('newPurchase'), size: 'lg', body: body,
      foot: '<button class="btn ghost" type="button" data-close>' + esc(t('cancel')) + '</button><button class="btn primary" type="button" id="pf-save">' + esc(t('savePurchase')) + '</button>',
      onOpen: function (m) {
        var wrap = $('#pf-lines', m);
        function drawLines() {
          wrap.innerHTML = lines.map(function (l, i) {
            return '<div class="row" data-pl="' + i + '" style="flex-wrap:nowrap;align-items:flex-end">' +
              '<div class="field grow"><label for="pl-p' + i + '" class="' + (i ? 'sr-only' : '') + '">' + esc(t('product')) + '</label><input class="input" id="pl-p' + i + '" list="pf-products" data-k="pi" value="' + esc(l.pi) + '" autocomplete="off" placeholder="' + esc(t('typeToSearch')) + '"></div>' +
              '<div class="field" style="width:84px"><label for="pl-q' + i + '" class="' + (i ? 'sr-only' : '') + '">' + esc(t('qty')) + '</label><input class="input num" id="pl-q' + i + '" type="number" min="1" step="any" data-k="qty" value="' + esc(l.qty) + '"></div>' +
              '<div class="field" style="width:110px"><label for="pl-c' + i + '" class="' + (i ? 'sr-only' : '') + '">' + esc(t('cost')) + '</label><input class="input num" id="pl-c' + i + '" type="number" min="0" step="any" data-k="cost" value="' + esc(l.cost) + '"></div>' +
              '<button class="btn icon ghost" type="button" data-rm aria-label="' + esc(t('remove')) + '">' + icon('x', 'sm') + '</button></div>';
          }).join('');
          total();
        }
        function total() {
          var s = lines.reduce(function (a, l) { return a + num(l.qty) * num(l.cost); }, 0);
          $('#pf-total', m).innerHTML = money(r2(s));
          return r2(s);
        }
        drawLines();
        wrap.addEventListener('input', function (e) {
          var row = e.target.closest('[data-pl]'); if (!row) return;
          var l = lines[+row.getAttribute('data-pl')], k = e.target.getAttribute('data-k');
          l[k] = e.target.value;
          if (k === 'pi') {
            var idx = labels.indexOf(e.target.value);
            if (idx >= 0 && !l.cost) { l.cost = products[idx].costPrice || ''; $('[data-k="cost"]', row).value = l.cost; }
          }
          total();
        });
        wrap.addEventListener('click', function (e) {
          var row = e.target.closest('[data-pl]');
          if (row && e.target.closest('[data-rm]')) { lines.splice(+row.getAttribute('data-pl'), 1); if (!lines.length) lines.push({ pi: '', qty: 1, cost: '' }); drawLines(); }
        });
        $('#pf-addline', m).addEventListener('click', function () { lines.push({ pi: '', qty: 1, cost: '' }); drawLines(); $('#pl-p' + (lines.length - 1), m).focus(); });
        $('#pf-save', m).addEventListener('click', async function () {
          var items = [];
          for (var i = 0; i < lines.length; i++) {
            var l = lines[i];
            if (!l.pi && !num(l.cost)) continue;
            var idx = labels.indexOf(l.pi);
            if (idx < 0) { toast(t('pickProduct', { n: i + 1 }), 'error'); $('#pl-p' + i, m).focus(); return; }
            if (!(num(l.qty) > 0)) { toast(t('errQty'), 'error'); $('#pl-q' + i, m).focus(); return; }
            var p = products[idx];
            items.push({ productId: p.id, name: productLabel(p), qty: num(l.qty), cost: r2(num(l.cost)), total: r2(num(l.qty) * num(l.cost)) });
          }
          if (!items.length) { toast(t('addAtLeastOne'), 'error'); return; }
          var s = await DB.getSettings();
          var supId = $('#pf-sup', m).value;
          var sup = suppliers.filter(function (x) { return x.id === supId; })[0];
          var tot = r2(items.reduce(function (a, x) { return a + x.total; }, 0));
          var paidV = $('#pf-paid', m).value;
          var no = Math.max(1, Math.floor(Number(s.nextPurchaseNo) || 1));
          var usedPur = {};
          (await DB.getAll('purchases', { includeDeleted: true })).forEach(function (x) { usedPur[x.number] = true; });
          while (usedPur[nextNo('PUR-', no)]) no++;
          var pur = { number: nextNo('PUR-', no), date: new Date(parseISODate($('#pf-date', m).value || isoDate(Date.now())) + 12 * 3600000).toISOString(), supplierId: sup ? sup.id : null, supplierName: sup ? sup.name : '', items: items, total: tot, paid: paidV === '' ? tot : r2(num(paidV)), notes: $('#pf-notes', m).value.trim() };
          var upCost = $('#pf-upcost', m).checked;
          var touched = {};
          items.forEach(function (it) {
            var pr = touched[it.productId] || Object.assign({}, products.filter(function (x) { return x.id === it.productId; })[0]);
            pr.stock = r2((Number(pr.stock) || 0) + it.qty);
            if (upCost && it.cost > 0) pr.costPrice = it.cost;
            touched[it.productId] = pr;
          });
          await DB.putMulti({ purchases: [pur], products: Object.keys(touched).map(function (k) { return touched[k]; }), settings: [{ key: 'nextPurchaseNo', value: no + 1 }] });
          closeModal();
          toast(t('purchaseSaved', { no: pur.number }));
          render();
        });
      }
    });
  }

  /* =====================================================================
   * Reports
   * ===================================================================== */
  routes.reports = async function (root) {
    var st = S.repState || (S.repState = { range: '30d', from: isoDate(Date.now() - 29 * 86400000), to: isoDate(Date.now()) });
    var inv = await DB.getAll('invoices');
    var products = await DB.getAll('products');
    var today = startOfDay();
    var from, to = today + 86400000;
    if (st.range === 'today') from = today;
    else if (st.range === '7d') from = today - 6 * 86400000;
    else if (st.range === '30d') from = today - 29 * 86400000;
    else if (st.range === 'month') { var d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); from = d.getTime(); }
    else { from = st.from ? parseISODate(st.from) : today; to = (st.to ? parseISODate(st.to) : today) + 86400000; }
    var sel = inv.filter(function (i) { var x = new Date(i.date).getTime(); return x >= from && x < to; });
    var sales = sel.reduce(function (a, i) { return a + i.total; }, 0);
    var collected = sel.reduce(function (a, i) { return a + (i.paid || 0); }, 0);
    var dueCreated = sel.reduce(function (a, i) { return a + (i.due || 0); }, 0);
    var itemsSold = 0, cogs = 0;
    var byProd = {};
    var costOf = {}; products.forEach(function (p) { costOf[p.id] = Number(p.costPrice) || 0; });
    sel.forEach(function (i) {
      (i.items || []).forEach(function (it) {
        itemsSold += it.qty;
        cogs += it.qty * (costOf[it.productId] || 0);
        var k = it.productId || it.name;
        var b = byProd[k] || (byProd[k] = { name: it.name + (it.potency ? ' ' + it.potency : ''), qty: 0, revenue: 0 });
        b.qty += it.qty; b.revenue += it.total;
      });
    });
    var top = Object.keys(byProd).map(function (k) { return byProd[k]; }).sort(function (a, b) { return b.revenue - a.revenue; });
    var maxRev = top.length ? top[0].revenue : 1;

    // buckets
    var buckets = [];
    var hourly = (to - from) <= 86400000;
    if (hourly) {
      for (var h = 0; h < 24; h++) buckets.push({ start: from + h * 3600000, label: pad(h, 2) + ':00', v: 0 });
      sel.forEach(function (i) { var hh = new Date(i.date).getHours(); buckets[hh].v += i.total; });
    } else {
      for (var x = from; x < to; x += 86400000) buckets.push({ start: x, label: fmtDate(x), v: 0 });
      sel.forEach(function (i) { var idx = Math.floor((startOfDay(i.date) - from) / 86400000); if (buckets[idx]) buckets[idx].v += i.total; });
    }
    var maxB = Math.max.apply(null, buckets.map(function (b) { return b.v; }).concat([1]));
    var vc = 0, vs = 0;
    products.forEach(function (p) { var s = Math.max(0, Number(p.stock) || 0); vc += s * (Number(p.costPrice) || 0); vs += s * (Number(p.salePrice) || 0); });
    var low = products.filter(isLow);

    root.innerHTML =
      '<div class="toolbar"><div class="chips" role="group" aria-label="' + esc(t('dateRange')) + '">' +
        ['today', '7d', '30d', 'month', 'custom'].map(function (r) { return '<button class="chip" type="button" data-range="' + r + '" aria-pressed="' + (st.range === r) + '">' + esc(t('range_' + r)) + '</button>'; }).join('') + '</div>' +
        (st.range === 'custom' ? '<input class="input" type="date" id="rp-from" value="' + esc(st.from) + '" aria-label="' + esc(t('from')) + '" style="width:auto"><input class="input" type="date" id="rp-to" value="' + esc(st.to) + '" aria-label="' + esc(t('to')) + '" style="width:auto">' : '') +
      '</div>' +
      '<div class="kpis">' +
        '<div class="kpi"><div class="k-label">' + esc(t('sales')) + '</div><div class="k-value">' + money(sales) + '</div><div class="k-sub">' + esc(t('nInvoices', { n: sel.length })) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('avgSale')) + '</div><div class="k-value">' + money(sel.length ? r2(sales / sel.length) : 0) + '</div><div class="k-sub">' + esc(t('nItemsSold', { n: fmtNumber(itemsSold) })) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('collected')) + '</div><div class="k-value">' + money(collected) + '</div><div class="k-sub">' + esc(t('dueCreated')) + ': ' + moneyText(dueCreated) + '</div></div>' +
        '<div class="kpi"><div class="k-label">' + esc(t('estProfit')) + '</div><div class="k-value">' + money(r2(sales - cogs)) + '</div><div class="k-sub">' + esc(t('estProfitHint')) + '</div></div>' +
      '</div>' +
      '<section class="panel section"><div class="panel-head"><h2>' + esc(hourly ? t('salesByHour') : t('salesByDay')) + '</h2><span class="muted small num">' + esc(t('peak')) + ': ' + moneyText(maxB === 1 && !sales ? 0 : maxB) + '</span></div>' +
        '<div class="bars" role="img" aria-label="' + esc(t('salesChartAria')) + '">' + buckets.map(function (b) {
          var hpc = b.v > 0 ? Math.max(2, (b.v / maxB) * 100) : 0;
          return '<div class="bar' + (b.v > 0 ? '' : ' zero') + '" tabindex="' + (b.v > 0 ? '0' : '-1') + '" style="height:' + hpc + '%"><span class="tip">' + esc(b.label) + ': ' + esc(moneyText(b.v)) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="bar-axis"><span>' + esc(buckets[0] ? buckets[0].label : '') + '</span><span>' + esc(buckets.length ? buckets[buckets.length - 1].label : '') + '</span></div>' +
      '</section>' +
      '<div class="grid g2 section">' +
        '<section class="panel flush"><div class="panel-head"><h2>' + esc(t('topProducts')) + '</h2></div>' +
          (top.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>' + esc(t('product')) + '</th><th class="num">' + esc(t('qty')) + '</th><th class="num">' + esc(t('revenue')) + '</th><th aria-hidden="true"></th></tr></thead><tbody>' +
            top.slice(0, 10).map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td class="num">' + fmtNumber(p.qty) + '</td><td class="num">' + money(r2(p.revenue)) + '</td><td style="width:22%"><div class="meter"><span style="width:' + (p.revenue / maxRev * 100) + '%"></span></div></td></tr>'; }).join('') +
            '</tbody></table></div>' : emptyState('chart', t('noSalesInRange'), '')) +
        '</section>' +
        '<section class="panel"><div class="panel-head"><h2>' + esc(t('stockValue')) + '</h2><a class="btn sm ghost" href="#/inventory/low">' + esc(t('lowStockN', { n: low.length })) + '</a></div>' +
          '<dl class="dl"><dt>' + esc(t('valueAtCost')) + '</dt><dd class="num">' + money(vc) + '</dd><dt>' + esc(t('valueAtSale')) + '</dt><dd class="num">' + money(vs) + '</dd><dt>' + esc(t('potentialMargin')) + '</dt><dd class="num">' + money(r2(vs - vc)) + '</dd><dt>' + esc(t('items')) + '</dt><dd class="num">' + products.length + '</dd></dl>' +
          '<h3 style="margin:18px 0 8px">' + esc(t('exportCsv')) + '</h3><div class="row">' +
            '<button class="btn sm" type="button" data-csv="sales">' + icon('download', 'sm') + esc(t('csvSales')) + '</button>' +
            '<button class="btn sm" type="button" data-csv="items">' + icon('download', 'sm') + esc(t('csvItems')) + '</button>' +
            '<button class="btn sm" type="button" data-csv="stock">' + icon('download', 'sm') + esc(t('csvStock')) + '</button></div>' +
        '</section>' +
      '</div>';

    $$('[data-range]', root).forEach(function (b) { b.addEventListener('click', function () { st.range = b.getAttribute('data-range'); render(); }); });
    var f = $('#rp-from', root), tt = $('#rp-to', root);
    if (f) f.addEventListener('change', function () { st.from = f.value; render(); });
    if (tt) tt.addEventListener('change', function () { st.to = tt.value; render(); });
    $$('[data-csv]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-csv'), rows, stamp = isoDate(Date.now());
        if (k === 'sales') {
          rows = [['Invoice', 'Date', 'Customer', 'Items', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid', 'Due', 'Method', 'Status']];
          sel.forEach(function (i) { rows.push([i.number, new Date(i.date).toISOString(), i.customerName, (i.items || []).length, i.subtotal, i.discount, i.tax, i.total, i.paid, i.due, i.paymentMethod, i.status]); });
        } else if (k === 'items') {
          rows = [['Product', 'Qty sold', 'Revenue']];
          top.forEach(function (p) { rows.push([p.name, p.qty, r2(p.revenue)]); });
        } else {
          rows = [['Name', 'Potency', 'Form', 'Brand', 'Pack', 'Batch', 'Expiry', 'Stock', 'Reorder level', 'Cost', 'Sale price', 'Rack', 'Barcode']];
          products.forEach(function (p) { rows.push([p.name, p.potency, p.form, p.brand, p.packSize, p.batch, p.expiry, p.stock, p.reorderLevel, p.costPrice, p.salePrice, p.rack, p.barcode]); });
        }
        saveFile('homeostore-' + k + '-' + stamp + '.csv', toCSV(rows), 'text/csv;charset=utf-8').then(function () { toast(t('exported')); });
      });
    });
  };

  /* =====================================================================
   * Sync (UI lives in qrsync.js)
   * ===================================================================== */
  routes.sync = async function (root) {
    await QRSync.mount(root);
    S.cleanup = function () { QRSync.unmount(); };
  };

  /* =====================================================================
   * Settings
   * ===================================================================== */
  routes.settings = async function (root) {
    var s = S.settings;
    var counts = await DB.counts();
    var persisted = null;
    try { if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted(); } catch (e) {}
    var storeFields = [
      { name: 'storeName', label: t('s_storeName'), required: true, span: 'all' },
      { name: 'ownerName', label: t('s_ownerName') },
      { name: 'phone', label: t('f_phone') },
      { name: 'address', label: t('f_address'), span: 'all' }
    ];
    var invFields = [
      { name: 'currency', label: t('s_currency'), required: true },
      { name: 'taxRate', label: t('s_taxRate'), type: 'number', min: 0, step: 'any' },
      { name: 'invoicePrefix', label: t('s_prefix'), hint: t('s_prefixHint') },
      { name: 'nextInvoiceNo', label: t('s_nextNo'), type: 'number', min: 1, step: 1, required: true },
      { name: 'paperSize', label: t('s_paper'), type: 'select', options: [{ v: 'A4', l: 'A4' }, { v: '80mm', l: t('s_thermal') }] },
      { name: 'backupReminderDays', label: t('s_backupRemind'), type: 'select', options: [{ v: 0, l: t('off') }, { v: 1, l: t('daily') }, { v: 7, l: t('weekly') }, { v: 30, l: t('monthly') }] },
      { name: 'invoiceFooter', label: t('s_footer'), type: 'textarea', rows: 2, span: 'all' }
    ];
    root.innerHTML =
      '<form id="st-form" novalidate class="stack">' +
        '<section class="panel"><fieldset class="fs"><legend>' + esc(t('s_store')) + '</legend><div class="grid g2">' + storeFields.map(function (f) { return fieldHTML(f, s[f.name]); }).join('') + '</div></fieldset></section>' +
        '<section class="panel"><fieldset class="fs"><legend>' + esc(t('s_invoices')) + '</legend><div class="grid g2">' + invFields.map(function (f) { return fieldHTML(f, s[f.name]); }).join('') + '</div></fieldset></section>' +
        '<div class="row end"><button class="btn primary" type="submit">' + esc(t('saveSettings')) + '</button></div>' +
      '</form>' +
      '<section class="panel section"><h2 style="margin-bottom:12px">' + esc(t('s_appearance')) + '</h2>' +
        '<div class="row" style="gap:24px;align-items:flex-start">' +
          '<div class="field"><span class="label">' + esc(t('theme')) + '</span><div class="row" role="group" aria-label="' + esc(t('theme')) + '">' + THEMES.map(function (x) { return '<button class="chip" type="button" data-theme-set="' + x.id + '" aria-pressed="' + (currentTheme() === x.id) + '">' + icon(x.ic, 'sm') + esc(t('theme_' + x.id)) + '</button>'; }).join('') + '</div></div>' +
          '<div class="field"><span class="label">' + esc(t('language')) + '</span><div class="row" role="group" aria-label="' + esc(t('language')) + '"><button class="chip" type="button" data-lang="en" aria-pressed="' + !isUr() + '"><span class="en">English</span></button><button class="chip" type="button" data-lang="ur" aria-pressed="' + isUr() + '"><span class="ur" lang="ur" style="line-height:1.6">اردو</span></button></div></div>' +
        '</div></section>' +
      (window.SEED_CONVENTIONAL ? '<section class="panel section"><h2 style="margin-bottom:6px">' + esc(t('s_finder')) + '</h2>' +
        '<label class="check"><input type="checkbox" id="st-conv"' + (s.showConventional === false ? '' : ' checked') + '> <span>' + esc(t('s_showConv')) + '</span></label>' +
        '<p class="muted small">' + esc(t('s_showConvHint')) + '</p></section>' : '') +
      '<section class="panel section" id="st-update"><h2 style="margin-bottom:12px">' + esc(t('upd_title')) + '</h2>' +
        '<div class="upd-head"><div><div class="upd-ver num">' + esc(t('upd_version', { v: (window.Updater && Updater.current) || window.APP_VERSION || '—' })) + '</div>' +
        '<div class="muted small">' + esc(t('plat_' + ((window.Updater && Updater.platform()) || 'web'))) + '</div></div>' +
        '<button class="btn" type="button" id="st-upd-check">' + icon('download', 'sm') + '<span>' + esc(t('upd_check')) + '</span></button></div>' +
        '<div id="st-upd-status" class="upd-status" aria-live="polite"></div></section>' +
      '<section class="panel section"><h2 style="margin-bottom:12px">' + esc(t('s_data')) + '</h2>' +
        '<dl class="dl">' +
          '<dt>' + esc(t('deviceId')) + '</dt><dd class="num">' + esc(s.deviceId || '') + '</dd>' +
          '<dt>' + esc(t('lastSync')) + '</dt><dd>' + esc(s.lastSyncAt ? fmtDateTime(s.lastSyncAt) : t('never')) + '</dd>' +
          '<dt>' + esc(t('lastBackup')) + '</dt><dd>' + esc(s.lastBackupAt ? fmtDateTime(s.lastBackupAt) : t('never')) + '</dd>' +
          '<dt>' + esc(t('storage')) + '</dt><dd>' + esc(persisted === true ? t('storagePersistent') : persisted === false ? t('storageBestEffort') : t('storageUnknown')) + '</dd>' +
          '<dt>' + esc(t('records')) + '</dt><dd class="small">' + Object.keys(counts).map(function (k) { return esc(t('store_' + k)) + ': <span class="num">' + counts[k] + '</span>'; }).join(', ') + '</dd>' +
          '<dt>' + esc(t('seedData')) + '</dt><dd>' + esc(t('seedCounts', { m: (window.SEED_MEDICINES || []).length, c: conditions().length })) + '</dd>' +
        '</dl><div class="row" style="margin-top:14px"><a class="btn" href="#/sync">' + icon('qr', 'sm') + esc(t('openSync')) + '</a></div></section>' +
      '<section class="panel section danger-zone"><h2 style="margin-bottom:6px">' + esc(t('dangerZone')) + '</h2><p class="muted">' + esc(t('eraseHint')) + '</p><button class="btn danger" type="button" id="st-erase">' + icon('trash', 'sm') + esc(t('eraseAll')) + '</button></section>';

    var form = $('#st-form', root);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = readForm(form, storeFields.concat(invFields));
      if (!v) return;
      v.taxRate = v.taxRate || 0;
      v.backupReminderDays = Number(v.backupReminderDays) || 0;
      await DB.setSettings(v);
      S.settings = await DB.getSettings();
      $('#brand-name').textContent = S.settings.storeName;
      toast(t('settingsSaved'));
    });
    $$('[data-lang]', root).forEach(function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang')); buildShell(); render(); });
    });
    var convBox = $('#st-conv', root);
    if (convBox) convBox.addEventListener('change', async function () {
      await DB.setSetting('showConventional', convBox.checked);
      S.settings = await DB.getSettings();
      toast(t('settingsSaved'));
    });
    root.addEventListener('click', function (e) { if (e.target.closest('[data-theme-set]')) setTimeout(function () { $$('[data-theme-set]', root).forEach(function (x) { x.setAttribute('aria-pressed', String(x.getAttribute('data-theme-set') === currentTheme())); }); }, 0); });
    /* ---- in-app updates ---- */
    (function () {
      var btn = $('#st-upd-check', root), box = $('#st-upd-status', root);
      if (!btn || !window.Updater) { if (btn) btn.disabled = true; return; }
      var info = null;
      function msg(kind, text, extra) {
        box.innerHTML = '<div class="upd-msg ' + kind + '">' + (kind === 'ok' ? icon('check', 'sm') : kind === 'err' ? icon('alert', 'sm') : '') + '<span>' + esc(text) + '</span></div>' + (extra || '');
      }
      function errText(e) {
        var code = e && e.code, m = String((e && e.message) || e || '');
        if (code === 'offline') return t('upd_offline');
        if (code === 'rate') return t('upd_rate');
        m = m.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
        return t('upd_failed', { m: m || '—' });
      }
      function setBusy(b) { btn.disabled = b; }
      btn.addEventListener('click', async function () {
        setBusy(true); msg('info', t('upd_checking'));
        try {
          info = await Updater.check();
        } catch (e) { setBusy(false); msg('err', errText(e)); return; }
        setBusy(false);
        if (info.noReleases) { msg('info', t('upd_noReleases')); return; }
        if (info.platform === 'web') {
          msg(info.available ? 'new' : 'ok', info.available ? t('upd_available', { v: info.latest }) : t('upd_latest'),
            '<p class="muted small" style="margin:8px 0 10px">' + esc(t('upd_web')) + '</p><div class="row"><button class="btn primary" type="button" id="st-upd-reload">' + esc(t('upd_reload')) + '</button>' +
            '<a class="btn ghost" href="' + esc(info.pageUrl) + '" target="_blank" rel="noopener">' + esc(t('upd_viewRelease')) + '</a></div>');
          $('#st-upd-reload', root).addEventListener('click', function () { location.reload(); });
          return;
        }
        if (!info.available) { msg('ok', t('upd_latest')); return; }
        var notes = info.notes ? '<details class="upd-notes"><summary>' + esc(t('upd_notes')) + '</summary><pre>' + esc(info.notes) + '</pre></details>' : '';
        msg('new', t('upd_available', { v: info.latest }),
          '<p class="muted small" style="margin:6px 0 10px">' + esc(t('upd_dataSafe')) + ' <a href="#/sync">' + esc(t('openSync')) + '</a></p>' + notes +
          '<div class="row" style="margin-top:10px">' +
            (info.asset ? '<button class="btn primary" type="button" id="st-upd-go">' + icon('download', 'sm') + esc(t('upd_now')) + '</button>' : '') +
            '<a class="btn ghost" href="' + esc(info.pageUrl) + '" target="_blank" rel="noopener">' + esc(t('upd_viewRelease')) + '</a></div>' +
          (info.asset ? '' : '<p class="muted small" style="margin-top:8px">' + esc(t('upd_noAsset')) + '</p>') +
          '<div class="upd-progress" hidden><div class="bar"><span></span></div><div class="small muted upd-ptext"></div></div>');
        var go = $('#st-upd-go', root);
        if (!go) return;
        go.addEventListener('click', async function () {
          var prog = $('.upd-progress', box), bar = $('.upd-progress .bar span', box), ptxt = $('.upd-ptext', box);
          $$('.upd-msg.err', box).forEach(function (x) { x.remove(); });
          go.disabled = true; btn.disabled = true; prog.hidden = false;
          function onProgress(f, phase) {
            if (phase === 'install') { bar.style.width = '100%'; ptxt.textContent = info.platform === 'android' ? t('upd_installerAndroid') : t('upd_installingDesktop'); return; }
            if (typeof f === 'number') { bar.style.width = Math.round(f * 100) + '%'; ptxt.textContent = t('upd_downloading', { p: Math.round(f * 100) + '%' }); }
            else { bar.parentNode.classList.add('indeterminate'); ptxt.textContent = t('upd_downloading', { p: '' }); }
          }
          onProgress(0, 'download');
          try {
            var r = await Updater.install(info, onProgress);
            if (r && r.needsPermission) {
              prog.hidden = true; go.disabled = false; btn.disabled = false;
              var old = $('.upd-msg.perm', box); if (old) old.remove();
              box.insertAdjacentHTML('afterbegin', '<div class="upd-msg perm">' + icon('alert', 'sm') + '<span>' + esc(t('upd_permAndroid')) + '</span></div>');
              return;
            }
            var pm = $('.upd-msg.perm', box); if (pm) pm.remove();
            if (r && r.installerOpened) { ptxt.textContent = t('upd_installerAndroid'); go.disabled = false; btn.disabled = false; return; }
            if (r && r.restarting) { ptxt.textContent = t('upd_installingDesktop'); return; }
          } catch (e) {
            prog.hidden = true; go.disabled = false; btn.disabled = false;
            box.insertAdjacentHTML('afterbegin', '<div class="upd-msg err">' + icon('alert', 'sm') + '<span>' + esc(errText(e)) + '</span></div>');
          }
        });
      });
    })();
    $('#st-erase', root).addEventListener('click', async function () {
      var ok = await confirmDialog({ title: t('eraseAll'), message: t('eraseMsg'), danger: true, typed: 'ERASE', confirmText: t('eraseAll') });
      if (!ok) return;
      await DB.eraseAll();
      try { ['hs-theme', 'hs-lang', 'hs-sidebar'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
      S.cart = null;
      toast(t('erased'));
      setTimeout(function () { location.hash = '#/dashboard'; location.reload(); }, 600);
    });
  };

  /* =====================================================================
   * Init
   * ===================================================================== */
  async function init() {
    var view = $('#view');
    try {
      await DB.open();
      S.settings = await DB.getSettings();
      await DB.deviceId();
      S.settings = await DB.getSettings();
    } catch (e) {
      console.error(e);
      view.innerHTML = emptyState('alert', 'Storage unavailable', 'This browser blocked local storage (IndexedDB). Private mode or strict settings can cause this. ' + (e && e.message ? e.message : ''));
      return;
    }
    var lsTheme = null, lsLang = null;
    try { lsTheme = localStorage.getItem('hs-theme'); lsLang = localStorage.getItem('hs-lang'); } catch (e) {}
    if (!lsTheme && S.settings.theme) { setTheme(S.settings.theme, false); try { localStorage.setItem('hs-theme', S.settings.theme); } catch (e) {} }
    I18N.setLang(lsLang || S.settings.lang || 'en');
    await loadMeds();
    buildShell();
    bindShell();
    window.addEventListener('hashchange', render);
    await render();
    requestAnimationFrame(function () { requestAnimationFrame(function () { document.documentElement.classList.remove('no-transition'); }); });
  }

  /* Public surface used by qrsync.js and tests */
  window.UI = {
    t: t, esc: esc, icon: icon, toast: toast, confirm: confirmDialog, openModal: openModal, closeModal: closeModal,
    money: money, moneyText: moneyText, fmtDate: fmtDate, fmtDateTime: fmtDateTime, saveFile: saveFile, emptyState: emptyState,
    afterMerge: async function () { await loadMeds(); S.settings = await DB.getSettings(); buildShell(); }
  };
  window.App = {
    state: S, render: render, go: go, setTheme: setTheme, setLang: function (l) { setLang(l); buildShell(); return render(); },
    reloadMedicines: loadMeds, saveInvoice: saveInvoice, voidInvoice: voidInvoice, invoiceHTML: invoiceHTML, printInvoice: printInvoice
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
