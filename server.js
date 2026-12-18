#!/usr/bin/env node
/* HomeoStore — tiny zero-dependency static server for www/.
 * Usage: `node server.js` (or `npm start`) then open http://localhost:47811
 * Bound to 127.0.0.1 only: nothing is reachable from the network.
 * The port is fixed on purpose: browser storage (IndexedDB) belongs to the origin
 * (http://localhost:47811), so a different port would show an empty store. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const DEFAULT_PORT = 47811;
const HOST = '127.0.0.1';
const APP_ID = 'homeostore';
const VERSION = (() => { try { return require('./package.json').version; } catch (e) { return '0.0.0'; } })();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm'
};

function createServer(rootDir) {
  const root = path.resolve(rootDir || path.join(__dirname, 'www'));
  return http.createServer((req, res) => {
    const send = (code, body, type) => {
      res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (e) {
      return send(400, 'Bad request');
    }
    // Identity probe so the desktop app can tell whether the port is already ours.
    if (pathname === '/__homeostore') {
      res.setHeader('Cache-Control', 'no-store');
      return send(200, JSON.stringify({ app: APP_ID, version: VERSION, pid: process.pid }), MIME['.json']);
    }
    if (pathname.indexOf('\0') >= 0) return send(400, 'Bad request');
    if (pathname.endsWith('/')) pathname += 'index.html';

    const file = path.resolve(root, '.' + path.posix.normalize('/' + pathname));
    if (file !== root && !file.startsWith(root + path.sep)) return send(403, 'Forbidden');

    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(404, 'Not found');
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });
}

/** Resolves with the server once listening; rejects with the listen error (e.g. EADDRINUSE). */
function start(opts) {
  opts = opts || {};
  const port = Number(opts.port || process.env.PORT || DEFAULT_PORT);
  const server = createServer(opts.root);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, opts.host || HOST, () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}

module.exports = { createServer, start, DEFAULT_PORT, HOST, APP_ID };

if (require.main === module) {
  start().then((server) => {
    const port = server.address().port;
    console.log('HomeoStore is running at http://localhost:' + port);
    console.log('Data is stored in this browser (IndexedDB) for that address. Press Ctrl+C to stop.');
  }).catch((err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('Port ' + (process.env.PORT || DEFAULT_PORT) + ' is already in use. Is HomeoStore already running? Open http://localhost:' + (process.env.PORT || DEFAULT_PORT));
      console.error('(To use another port: PORT=48000 npm start, but note your data is tied to the port.)');
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}
