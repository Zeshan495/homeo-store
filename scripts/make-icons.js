/* Renders scripts/icon.svg to the PNG icons used by Electron, the PWA and Android.
 * Run: npm i --no-save @resvg/resvg-js && npm run icons */
'use strict';
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const root = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
// Maskable/adaptive variant: full-bleed green background, artwork scaled into the safe zone.
const maskable = svg
  .replace('<rect x="64" y="64" width="896" height="896" rx="200" fill="url(#bg)"/>', '<rect width="1024" height="1024" fill="url(#bg)"/><g transform="translate(512 512) scale(.78) translate(-512 -512)">')
  .replace('</svg>', '</g></svg>');
const foreground = maskable.replace('<rect width="1024" height="1024" fill="url(#bg)"/>', '');

function render(src, size, out) {
  const png = new Resvg(src, { fitTo: { mode: 'width', value: size }, background: 'rgba(0,0,0,0)' }).render().asPng();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, png);
  console.log('wrote', path.relative(root, out), size + 'px');
}

render(svg, 1024, path.join(root, 'build/icon.png'));
render(svg, 192, path.join(root, 'www/icons/icon-192.png'));
render(svg, 512, path.join(root, 'www/icons/icon-512.png'));
render(maskable, 512, path.join(root, 'www/icons/icon-maskable-512.png'));

// Android launcher icons (legacy + adaptive foreground) if the Capacitor project exists.
const res = path.join(root, 'android/app/src/main/res');
if (fs.existsSync(res)) {
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    render(svg, Math.round(48 * k), path.join(res, 'mipmap-' + d, 'ic_launcher.png'));
    render(svg, Math.round(48 * k), path.join(res, 'mipmap-' + d, 'ic_launcher_round.png'));
    // Adaptive icon foreground is 108dp with a 72dp safe zone.
    const fg = foreground.replace('scale(.78)', 'scale(.62)');
    render(fg, Math.round(108 * k), path.join(res, 'mipmap-' + d, 'ic_launcher_foreground.png'));
  }
  // Splash screens: icon centred on the brand green.
  const iconPng = new Resvg(svg, { fitTo: { mode: 'width', value: 512 } }).render().asPng().toString('base64');
  for (const dir of fs.readdirSync(res).filter((d) => d.startsWith('drawable'))) {
    const f = path.join(res, dir, 'splash.png');
    if (!fs.existsSync(f)) continue;
    const b = fs.readFileSync(f);
    const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    const s = Math.round(Math.min(w, h) * 0.42);
    const splash = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect width="100%" height="100%" fill="#174a37"/>' +
      '<image x="' + (w - s) / 2 + '" y="' + (h - s) / 2 + '" width="' + s + '" height="' + s + '" href="data:image/png;base64,' + iconPng + '"/></svg>';
    fs.writeFileSync(f, new Resvg(splash).render().asPng());
    console.log('wrote', path.relative(root, f));
  }
  const bgXml = path.join(res, 'values/ic_launcher_background.xml');
  fs.writeFileSync(bgXml, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#22704F</color>\n</resources>\n');
  console.log('wrote', path.relative(root, bgXml));
}
