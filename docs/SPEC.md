# HomeoStore — Shared Specification (contract for all agents)

Offline-first homeopathic store manager. ONE web app in `www/` (plain HTML/CSS/vanilla JS, no framework,
no build step, no CDN — everything must work fully offline). Packaged as:
- **Windows / macOS**: Electron app that starts a tiny HTTP server on `http://localhost:47811` and opens it.
- **Android**: Capacitor app with `webDir: "www"`.
- **Any browser**: `node server.js` → `http://localhost:47811`.
All data lives on the device in **IndexedDB** (database name `homeostore`). Nothing is sent to any server.

## File layout (who owns what)
```
www/
  index.html            UI agent
  css/app.css           UI agent  (themes: light, dark, reading)
  js/i18n.js            UI agent  (UI strings EN + UR, window.I18N, t(key))
  js/db.js              UI agent  (IndexedDB wrapper, window.DB)
  js/qrsync.js          UI agent  (QR export/import, window.QRSync)
  js/app.js             UI agent  (router, screens, invoicing, printing)
  data/medicines.js     DATA agent (window.SEED_MEDICINES)
  data/conditions.js    DATA agent (window.SEED_CONDITIONS)
  data/conventional.js  DATA agent (window.SEED_CONVENTIONAL: OTC medicines + "when to see a doctor" per condition; no doses; checked by scripts/validate-data.js)
  vendor/qrcode.js      provided (kazuhiko qrcode-generator, global `qrcode(typeNumber, ecLevel)`)
  vendor/jsQR.js        provided (global `jsQR(Uint8ClampedArray, w, h)`)
  fonts/noto-nastaliq-urdu-arabic-{400,700}-normal.woff2   provided
server.js, electron/, package.json, capacitor.config.json, .github/workflows, README.md   INTEGRATION agent
```
Script load order in index.html: vendor/qrcode.js, vendor/jsQR.js, data/medicines.js, data/conditions.js, data/conventional.js,
js/i18n.js, js/db.js, js/qrsync.js, js/app.js. Plain `<script>` tags (not modules) so `file://` also works.

## Seed data format (DATA agent produces, UI agent consumes)
`www/data/medicines.js`:
```js
window.SEED_MEDICINES = [
  {
    id: "arnica-montana",            // kebab-case, unique, stable
    name: "Arnica Montana",
    abbr: "Arn.",
    nameUr: "آرنیکا مونٹانا",          // Urdu script transliteration
    type: "single",                   // "single" | "mother-tincture" | "biochemic" | "bach-flower" | "patent"
    potencies: ["30C","200C","1M"],   // common potencies; mother tinctures use ["Q"], biochemic ["3X","6X","12X"]
    usesEn: ["Bruises and injuries", "Muscle soreness after exertion", "Shock after trauma"],
    usesUr: ["چوٹ اور نیل", "مشقت کے بعد پٹھوں کا درد", "حادثے کے بعد صدمہ"],
    keynotes: "Sore, bruised feeling; says he is well when very ill.",   // short EN keynote
    tags: ["injury","bruise","shock","pain","sports"]                    // EN search tags, lowercase
  }
];
```
`www/data/conditions.js`:
```js
window.SEED_CONDITIONS = [
  { id: "fever", en: "Fever", ur: "بخار", group: "General",
    remedies: ["aconitum-napellus","belladonna","ferrum-phosphoricum","gelsemium-sempervirens"] }
];
```
Every id in `remedies` MUST exist in SEED_MEDICINES. Groups: General, Head & Mind, Eyes/Ear/Nose/Throat,
Respiratory, Digestive, Urinary, Skin & Hair, Joints & Muscles, Women's Health, Children, Injuries & First Aid,
Sleep & Nerves.

## IndexedDB schema (version 1) — UI agent implements in db.js
Every record: `id` (string, `crypto.randomUUID()` or fallback), `createdAt`, `updatedAt` (ms epoch numbers),
`deleted` (boolean tombstone; never hard-delete, so QR sync can propagate deletions).

| store | key | important fields |
|---|---|---|
| `medicines` | id | custom medicines added by user, same shape as seed + `custom:true`. Seed is NOT copied into DB; app merges SEED_MEDICINES + custom at runtime (custom with same id overrides seed). |
| `products` | id | `medicineId` (nullable), `name`, `potency`, `form` (Dilution, Mother Tincture, Globules/Pills, Tablets, Biochemic Tablets, Drops, Ointment, Syrup, Oil, Other), `brand` (SBL, Schwabe/Dr. Willmar Schwabe, Dr. Reckeweg, Masood, BM Brothers, Kent, Lord's, Bakson, Other — free text allowed), `packSize` (e.g. "30ml","450gm"), `barcode`, `batch`, `expiry` (YYYY-MM), `costPrice`, `salePrice`, `stock` (number), `reorderLevel`, `rack`, `notes` |
| `customers` | id | `name`, `phone`, `address`, `notes`, `balance` (amount owed, computed/updated from invoices) |
| `suppliers` | id | `name`, `phone`, `address`, `notes` |
| `invoices` | id | `number` ("INV-000001"), `date` (ISO), `customerId` (nullable = walk-in), `customerName`, `items:[{productId,name,potency,form,qty,price,discount,total}]`, `subtotal`, `discount`, `tax`, `total`, `paid`, `due`, `paymentMethod` (Cash, Card, JazzCash, EasyPaisa, Bank, Credit), `status` ("paid","partial","unpaid"), `notes` |
| `purchases` | id | `number`, `date`, `supplierId`, `supplierName`, `items:[{productId,name,qty,cost,total}]`, `total`, `paid`, `notes` — saving increases stock |
| `settings` | key | key/value rows: storeName, ownerName, address, phone, currency ("Rs"), invoicePrefix ("INV-"), nextInvoiceNo, taxRate, invoiceFooter, theme ("light"/"dark"/"reading"), lang ("en"/"ur"), paperSize ("A4"/"80mm"), deviceId, lastSyncAt |

Saving an invoice decrements product stock; voiding (deleted:true) restores it.

## Sync / merge rule (QR + file)
Export payload: `{ app:"homeostore", v:1, deviceId, exportedAt, stores:{ medicines:[...], products:[...], customers:[...], suppliers:[...], invoices:[...], purchases:[...], settings:[...] } }`.
Import = per record, **last-write-wins on `updatedAt`** (newer replaces; missing inserts; tombstones propagate).
Settings that are device-specific (theme, lang, deviceId, lastSyncAt) are never imported.
User may choose "everything" or "changes since last sync" (records with updatedAt > lastSyncAt).

## QR transfer protocol (qrsync.js)
1. JSON.stringify payload → gzip via `CompressionStream('gzip')` (fallback: no compression, flag `n`) → base64.
2. Split into chunks of ~1000 base64 chars. Frame text: `HS1|<sid>|<i>|<n>|<c>|<chunk>` where sid = 6-char random session id, i = 1-based index, n = total, c = `g` (gzip) or `n`.
3. Sender shows frames as an auto-cycling animated QR (~350 ms/frame, ec level "L", large, white quiet zone even in dark mode) with pause / prev / next / speed controls and "frame i of n".
4. Receiver opens camera (`navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}})`), decodes with jsQR on a canvas each animation frame, collects unique chunks for the same sid, shows progress bar + grid of received frames, then reassembles → decompress (`DecompressionStream`) → preview counts → "Merge" button.
5. Also: "Scan from image" (pick a photo/screenshot of a QR) and full JSON **file export/import** as a fallback for large datasets, plus "Share" via Web Share API when available.

## UX requirements
- Themes: **Light**, **Dark**, **Reading** (warm sepia paper, serif body, larger font + line-height, low contrast glare). Toggle always in header; persisted.
- Language toggle EN / اردو for UI labels; Urdu uses Noto Nastaliq Urdu with `dir="rtl"` on Urdu blocks and generous line-height (≥2).
- Responsive: phone (bottom nav), tablet/desktop (sidebar). Touch targets ≥44px.
- Screens: Dashboard (today's sales, month sales, low stock, expiring soon, quick actions), Medicines (search/browse seed + custom, detail with EN+UR uses, "add to stock"), Remedy Finder (search a symptom/condition in EN or UR → suggested remedies with uses in both languages), Inventory/Products (CRUD, filters, low-stock), New Invoice / POS (fast search, cart, discount, payment, print), Invoices (list, view, reprint, void), Customers (CRUD, history, balance), Purchases & Suppliers, Reports (sales by day/month, top products, stock value; CSV export), Sync (QR send/receive, file backup/restore), Settings.
- Invoice print: clean print CSS for A4 and 80mm thermal; store name/address header, footer text.
- Disclaimer visible in Remedy Finder and medicine detail: "Traditional homeopathic indications for reference only — not a substitute for advice from a qualified doctor." + Urdu version.
- Keyboard: `/` focuses search, `Ctrl/Cmd+N` new invoice on desktop.
