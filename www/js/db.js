/* HomeoStore — IndexedDB wrapper (window.DB)
 * Every record: id, createdAt, updatedAt, deleted (tombstone, never hard-deleted).
 * Settings store is key/value: { key, value, updatedAt }.
 */
(function () {
  'use strict';
  var DB_NAME = 'homeostore';
  var VERSION = 1;
  var RECORD_STORES = ['medicines', 'products', 'customers', 'suppliers', 'invoices', 'purchases'];
  var ALL_STORES = RECORD_STORES.concat(['settings']);
  var DEVICE_SETTINGS = ['theme', 'lang', 'deviceId', 'lastSyncAt', 'lastBackupAt', 'backupNoteClosed', 'showConventional'];
  /* Numbering is per device: importing another device's prefix/counter would make
   * both devices issue the same invoice numbers. Exported, but never imported. */
  var LOCAL_ONLY_SETTINGS = DEVICE_SETTINGS.concat(['invoicePrefix', 'nextInvoiceNo', 'nextPurchaseNo']);

  var DEFAULT_SETTINGS = {
    storeName: 'My Homeopathic Store',
    ownerName: '',
    address: '',
    phone: '',
    currency: 'Rs',
    invoicePrefix: 'INV-',
    nextInvoiceNo: 1,
    nextPurchaseNo: 1,
    taxRate: 0,
    invoiceFooter: 'Thank you for your visit. Get well soon!',
    paperSize: 'A4',
    backupReminderDays: 7,
    lastSyncAt: 0,
    lastBackupAt: 0,
    backupNoteClosed: false,
    showConventional: true
  };

  var dbPromise = null;

  function uuid() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    var s = '', i, r;
    for (i = 0; i < 32; i++) {
      r = (Math.random() * 16) | 0;
      if (i === 12) r = 4; else if (i === 16) r = (r & 3) | 8;
      s += r.toString(16);
      if (i === 7 || i === 11 || i === 15 || i === 19) s += '-';
    }
    return s;
  }

  function reqP(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('Transaction aborted')); };
    });
  }

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB is not available in this browser')); return; }
      var req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = function () {
        var d = req.result;
        RECORD_STORES.forEach(function (s) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
        });
        if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'key' });
      };
      req.onsuccess = function () {
        var d = req.result;
        d.onversionchange = function () { d.close(); dbPromise = null; };
        resolve(d);
      };
      req.onerror = function () { dbPromise = null; reject(req.error); };
      req.onblocked = function () { console.warn('IndexedDB open blocked by another tab'); };
    });
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then(function (p) { if (!p) return navigator.storage.persist(); }).catch(function () {});
    }
    return dbPromise;
  }

  function stamp(obj, now) {
    var rec = Object.assign({}, obj);
    if (!rec.id) rec.id = uuid();
    if (!rec.createdAt) rec.createdAt = now;
    rec.updatedAt = now;
    if (typeof rec.deleted !== 'boolean') rec.deleted = false;
    return rec;
  }

  async function get(store, id) {
    var d = await open();
    return reqP(d.transaction(store, 'readonly').objectStore(store).get(id));
  }

  async function getAll(store, opts) {
    var d = await open();
    var rows = await reqP(d.transaction(store, 'readonly').objectStore(store).getAll());
    if (opts && opts.includeDeleted) return rows;
    return rows.filter(function (r) { return !r.deleted; });
  }

  async function put(store, obj) {
    var d = await open();
    var rec = stamp(obj, Date.now());
    var tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).put(rec);
    await txDone(tx);
    return rec;
  }

  /** Atomically write several records across stores: { products:[...], invoices:[...] } */
  async function putMulti(map) {
    var d = await open();
    var names = Object.keys(map);
    var now = Date.now();
    var out = {};
    var tx = d.transaction(names, 'readwrite');
    names.forEach(function (n) {
      out[n] = map[n].map(function (o) {
        var rec = n === 'settings' ? Object.assign({}, o, { updatedAt: now }) : stamp(o, now);
        tx.objectStore(n).put(rec);
        return rec;
      });
    });
    await txDone(tx);
    return out;
  }

  async function softDelete(store, id) {
    var rec = await get(store, id);
    if (!rec) return null;
    rec.deleted = true;
    return put(store, rec);
  }

  /* ---------- settings ---------- */
  async function getSetting(key, def) {
    var row = await get('settings', key);
    if (row) return row.value;
    if (def !== undefined) return def;
    return DEFAULT_SETTINGS[key];
  }
  async function setSetting(key, value) {
    var d = await open();
    var tx = d.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ key: key, value: value, updatedAt: Date.now() });
    await txDone(tx);
    return value;
  }
  async function setSettings(obj) {
    var d = await open();
    var tx = d.transaction('settings', 'readwrite');
    var now = Date.now();
    Object.keys(obj).forEach(function (k) {
      tx.objectStore('settings').put({ key: k, value: obj[k], updatedAt: now });
    });
    await txDone(tx);
  }
  async function getSettings() {
    var rows = await getAll('settings', { includeDeleted: true });
    var s = Object.assign({}, DEFAULT_SETTINGS);
    rows.forEach(function (r) { s[r.key] = r.value; });
    return s;
  }
  async function deviceId() {
    var id = await getSetting('deviceId', null);
    if (!id) { id = uuid().slice(0, 8); await setSetting('deviceId', id); }
    return id;
  }

  /* ---------- sync ---------- */
  async function exportAll(sinceTs) {
    sinceTs = Number(sinceTs) || 0;
    var stores = {};
    for (var i = 0; i < ALL_STORES.length; i++) {
      var s = ALL_STORES[i];
      var rows = await getAll(s, { includeDeleted: true });
      rows = rows.filter(function (r) { return (r.updatedAt || 0) > sinceTs; });
      if (s === 'settings') rows = rows.filter(function (r) { return DEVICE_SETTINGS.indexOf(r.key) < 0; });
      stores[s] = rows;
    }
    return { app: 'homeostore', v: 1, deviceId: await deviceId(), exportedAt: Date.now(), stores: stores };
  }

  /** Dry-run or apply last-write-wins merge. Returns per-store {inserted, updated, skipped}. */
  async function bulkMerge(payload, opts) {
    if (!payload || payload.app !== 'homeostore' || !payload.stores) throw new Error('Not a HomeoStore export');
    var dryRun = opts && opts.dryRun;
    var d = await open();
    var names = ALL_STORES.filter(function (s) { return Array.isArray(payload.stores[s]); });
    var stats = {};
    var tx = d.transaction(names, dryRun ? 'readonly' : 'readwrite');
    var done = txDone(tx);
    await Promise.all(names.map(function (s) {
      var os = tx.objectStore(s);
      var key = s === 'settings' ? 'key' : 'id';
      stats[s] = { inserted: 0, updated: 0, skipped: 0 };
      return reqP(os.getAll()).then(function (existing) {
        var map = {};
        existing.forEach(function (r) { map[r[key]] = r; });
        payload.stores[s].forEach(function (rec) {
          if (!rec || rec[key] == null) { stats[s].skipped++; return; }
          if (s === 'settings' && LOCAL_ONLY_SETTINGS.indexOf(rec.key) >= 0) { stats[s].skipped++; return; }
          var cur = map[rec[key]];
          if (!cur) { stats[s].inserted++; if (!dryRun) os.put(rec); }
          else if ((rec.updatedAt || 0) > (cur.updatedAt || 0)) { stats[s].updated++; if (!dryRun) os.put(rec); }
          else stats[s].skipped++;
        });
      });
    }));
    await done;
    return stats;
  }

  async function counts() {
    var out = {};
    for (var i = 0; i < RECORD_STORES.length; i++) {
      out[RECORD_STORES[i]] = (await getAll(RECORD_STORES[i])).length;
    }
    return out;
  }

  async function eraseAll() {
    var d = await open();
    var tx = d.transaction(ALL_STORES, 'readwrite');
    ALL_STORES.forEach(function (s) { tx.objectStore(s).clear(); });
    await txDone(tx);
  }

  window.DB = {
    STORES: ALL_STORES,
    RECORD_STORES: RECORD_STORES,
    DEVICE_SETTINGS: DEVICE_SETTINGS,
    LOCAL_ONLY_SETTINGS: LOCAL_ONLY_SETTINGS,
    DEFAULTS: DEFAULT_SETTINGS,
    uuid: uuid,
    open: open,
    get: get,
    getAll: getAll,
    put: put,
    putMulti: putMulti,
    softDelete: softDelete,
    getSetting: getSetting,
    setSetting: setSetting,
    setSettings: setSettings,
    getSettings: getSettings,
    deviceId: deviceId,
    exportAll: exportAll,
    bulkMerge: bulkMerge,
    counts: counts,
    eraseAll: eraseAll
  };
})();
