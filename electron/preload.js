/* HomeoStore — Electron preload. Runs sandboxed with context isolation.
 * The web app needs no Node access: downloads use the normal Save dialog and
 * printing uses window.print() (Chromium's print preview, incl. "Save as PDF").
 * Exposed: a read-only platform marker plus the in-app updater bridge. */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('HomeoDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  /* Downloads the release asset and installs it; the app closes and reopens. */
  installUpdate: (opts) => ipcRenderer.invoke('homeostore:update-install', {
    url: String(opts && opts.url || ''),
    name: String(opts && opts.name || ''),
    size: Number(opts && opts.size) || 0,
    version: String(opts && opts.version || '')
  }),
  /* Subscribe to download progress; returns an unsubscribe function. */
  onUpdateProgress: (cb) => {
    const h = (_e, p) => { try { cb(p); } catch (e) { /* ignore */ } };
    ipcRenderer.on('homeostore:update-progress', h);
    return () => ipcRenderer.removeListener('homeostore:update-progress', h);
  }
}));
