/* HomeoStore — Electron preload. Runs sandboxed with context isolation.
 * The web app needs no Node access: downloads use the normal Save dialog and
 * printing uses window.print() (Chromium's print preview, incl. "Save as PDF").
 * We only expose a tiny, read-only marker so the UI can tell it runs on desktop. */
'use strict';
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('HomeoDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform
}));
