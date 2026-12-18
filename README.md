# HomeoStore

**Offline homeopathic store manager** for Windows, macOS, Android and any web browser.
Medicines library with uses in **English and Urdu**, a remedy finder, stock, invoicing (A4 and 80 mm receipts),
customers with balances, purchases and suppliers, reports, and **device-to-device sync by animated QR code**. No internet,
no account and no server: all data stays on the device.

> ⚕️ **Medical disclaimer.** The remedy suggestions are traditional homeopathic indications for reference only.
> They are not a substitute for advice from a qualified doctor.
> روایتی ہومیوپیتھک استعمالات صرف معلومات کے لیے ہیں — یہ کسی مستند ڈاکٹر کے مشورے کا متبادل نہیں۔

---

## Features

- **Medicines library**: 235 remedies (single remedies, mother tinctures, biochemic salts, Bach flowers, patent items), each with
  its abbreviation, Urdu name, common potencies (or product form for patent items), keynote and uses in English and Urdu. You can add your own medicines or edit the built-in ones.
- **Remedy finder**: type a symptom in English or Urdu (e.g. `fever` or `بخار`) and see the remedies traditionally used for it,
  with uses in both languages and whether you have them in stock. It covers 118 conditions in 12 groups.
- **Inventory**: potency, form, brand, pack size, batch, expiry, cost and sale price, rack, barcode, reorder level. Shows low-stock and expiry alerts.
- **Point of sale and invoices**: fast search (barcode scanners work as keyboards), discounts, tax, cash, card, JazzCash, EasyPaisa, bank or credit,
  partial payments, customer balances, printing on A4 or 80 mm thermal paper, reprinting, and voiding (which puts the stock back).
- **Purchases and suppliers**: saving a purchase adds the items to stock.
- **Reports**: sales by day and by month, top products, stock value, and CSV export.
- **Themes**: Light, Dark and Reading (warm sepia paper with larger text). **Languages**: English and اردو (right-to-left, Noto Nastaliq Urdu).
- **Sync and backup**: send data to another device as an animated QR code, or as a JSON backup file. Merging keeps the most recently edited version of each record.

## Screenshots

| | Light | Dark | Reading |
|---|---|---|---|
| Dashboard | ![](docs/screenshots/dashboard-1440-light.png) | ![](docs/screenshots/dashboard-1440-dark.png) | ![](docs/screenshots/dashboard-1440-reading.png) |
| Remedy finder | ![](docs/screenshots/finder-fever-1440-light.png) | ![](docs/screenshots/finder-fever-1440-dark.png) | ![](docs/screenshots/finder-fever-1440-reading.png) |
| New invoice (POS) | ![](docs/screenshots/pos-1440-light.png) | ![](docs/screenshots/pos-1440-dark.png) | ![](docs/screenshots/pos-1440-reading.png) |
| Invoice | ![](docs/screenshots/invoice-1440-light.png) | ![](docs/screenshots/invoice-1440-dark.png) | ![](docs/screenshots/invoice-1440-reading.png) |

Phone (390 px):

| Dashboard | Remedy finder | POS | Invoice |
|---|---|---|---|
| ![](docs/screenshots/dashboard-390-light.png) | ![](docs/screenshots/finder-fever-390-reading.png) | ![](docs/screenshots/pos-390-dark.png) | ![](docs/screenshots/invoice-390-light.png) |

Urdu UI: ![](docs/screenshots/finder-bukhar-1440-light-ur.png)

Print output: [A4](docs/screenshots/print-preview-a4.png) · [80 mm receipt](docs/screenshots/print-preview-80mm.png).
All screenshots are in [`docs/screenshots/`](docs/screenshots/).

---

## Run it locally

You need [Node.js](https://nodejs.org) 22 or newer (Android builds need Node 24 or newer).

```bash
npm install
npm start            # web version → open http://localhost:47811
npm run electron     # desktop window (same app, Electron)
```

`npm start` runs `server.js`, a small static server with no dependencies. It listens only on `127.0.0.1:47811`, so other computers on the network can't reach it.
Always open it as **`http://localhost:47811`**. Browser storage belongs to the exact address, so `127.0.0.1:47811` or another port would show an empty store.
(`PORT=48000 npm start` changes the port, but the data stays with the old address.)

You can also open `www/index.html` directly, because it uses no modules and no build step. Some browsers limit storage and the camera for `file://` pages, though.

## Build installers yourself

| Target | Command | Output |
|---|---|---|
| Windows (x64 NSIS installer) | `npm run dist:win` (run on Windows) | `dist/HomeoStore-Setup-<ver>-x64.exe` |
| macOS (Intel + Apple Silicon DMG) | `npm run dist:mac` (run on a Mac) | `dist/HomeoStore-<ver>-x64.dmg`, `…-arm64.dmg` |
| Linux (AppImage, optional) | `npm run dist:linux` | `dist/HomeoStore-<ver>-x86_64.AppImage` |
| Android APK | `npx cap sync android` then `cd android && ./gradlew assembleDebug` | `android/app/build/outputs/apk/debug/app-debug.apk` |

Android needs JDK 21 and the Android SDK (Android Studio installs both). You can also run `npm run android:open` and press ▶ in Android Studio.
App icons are made from `scripts/icon.svg` with `npm i --no-save @resvg/resvg-js && npm run icons`.

## Put it on GitHub and get installers automatically

1. Create an **empty** repository on GitHub (for example `homeostore`).
2. Push this folder. It already has a local git repository with one commit:
   ```bash
   git remote add origin https://github.com/<you>/homeostore.git
   git branch -M main
   git push -u origin main
   ```
3. Open the **Actions** tab. The *Build installers* workflow builds Windows, macOS and Android on every push to `main`.
   When it finishes, download the installers from the run's **Artifacts** section.
4. To publish a **Release** with all installers attached, push a version tag:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   The installers then appear under **Releases**.
5. *(Optional)* Sign the Android release APK. Without signing secrets, CI builds a debug APK, which installs fine but can't be updated by a differently signed build.
   ```bash
   keytool -genkeypair -v -keystore homeostore.keystore -alias homeostore -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 homeostore.keystore   # macOS: base64 -i homeostore.keystore
   ```
   Add these repository secrets (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. **Keep the keystore file safe and never commit it.** Every future update must be signed with the same key.
6. *(Optional)* For a **web version** on GitHub Pages, open Settings → Pages and set Source to **GitHub Actions**. The *Deploy web version* workflow then publishes `www/`.
   Data in the web version is stored separately in each browser.

## Installing the unsigned apps

The installers are not code-signed, because that needs paid certificates, so the operating system warns you the first time:

- **Windows**: SmartScreen shows "Windows protected your PC". Click **More info → Run anyway**.
- **macOS**: right-click (or Control-click) **HomeoStore.app** in Applications and choose **Open**, then **Open** again.
  If macOS says the app "is damaged", run `xattr -dr com.apple.quarantine /Applications/HomeoStore.app` in Terminal.
  Download `arm64` for Apple Silicon (M1–M4) or `x64` for Intel Macs.
- **Android**: open the `.apk`. When asked, allow your browser or file manager to **install unknown apps**
  (Settings → Apps → Special access → Install unknown apps). Play Protect may ask you to confirm. Choose **Install anyway**.

## Moving data between devices (QR sync)

QR sync works fully offline, in both directions: phone → computer or computer → phone.

1. On the device that **has** the data, open **Sync & backup → Send by QR**.
   Choose **All data** for the first time, or **Changes since last sync** after that, then tap **Show QR code**.
   An animated QR code appears and cycles through its frames. You can pause it, step through it, or change the speed.
2. On the **receiving** device, open **Sync & backup → Receive by QR → Start camera** and point the camera at the screen.
   Hold steady. The progress bar fills as frames are captured, and any missed frames are picked up on the next loop.
   (If there is no camera, use **Scan from image** with a screenshot or photo of each frame.)
3. When all frames are in, check the preview (new, updated and unchanged records) and tap **Merge into this device**.
4. On the sender, tap **Done, mark as synced** so the next transfer only sends newer changes.

Rules: each record keeps whichever copy was edited most recently, and deletions sync too.
Theme, language and invoice numbering (prefix and next number) are **per device** and never imported.
**Give each device its own invoice prefix** (for example `INV-PC-` and `INV-MOB-`) in Settings, so two devices never issue the same number.
If a number already exists anyway, the app skips to the next free one.

For large stores, **Backup file** is faster. Export a `.json` file and move it by USB, email, WhatsApp or Nearby Share, then use **Restore from a file** on the other device. Restoring uses the same merge rules.

## Where your data is stored

Everything is kept in the device's local browser database (IndexedDB, database `homeostore`). No data leaves the device unless you export it.

| Platform | Location |
|---|---|
| Windows app | `%APPDATA%\HomeoStore\` (IndexedDB folder inside) |
| macOS app | `~/Library/Application Support/HomeoStore/` |
| Linux app | `~/.config/HomeoStore/` |
| Android app | The app's private storage. **It is deleted when you uninstall the app or use "Clear data"**. Backups you export go to `Documents/HomeoStore/` and/or the share sheet. |
| Browser (`npm start` / Pages) | That browser's profile, for that exact address. Clearing site data deletes it. |

The desktop app and a browser on the same computer keep **separate** data. Use QR sync or a backup file to copy between them.

**Back up regularly.** Use **Sync & backup → Backup file** and keep the file somewhere else (USB drive, cloud, another phone).
The dashboard reminds you when a backup is due. Before uninstalling or changing phones, always export a backup first.

## Project layout

```
www/                 the whole app (plain HTML/CSS/JS, works offline, no build step)
  data/              medicines.js (235 remedies) and conditions.js (118 conditions), EN + UR
  js/                db.js (IndexedDB), i18n.js, qrsync.js, native.js (Android bridges), app.js
server.js            zero-dependency localhost server (npm start)
electron/            desktop shell: main.js (starts the server on 127.0.0.1:47811), preload.js
android/             Capacitor Android project (camera permission, print plugin HomeoPrintPlugin.java)
capacitor.config.json
scripts/             icon source (icon.svg) and generator
.github/workflows/   build.yml (installers + releases), pages.yml (optional web version)
docs/                SPEC.md, screenshots/
```

---

## اردو میں مختصر رہنمائی

**ہومیو اسٹور** ہومیوپیتھک دکان کے لیے ایک آف لائن ایپ ہے جو ونڈوز، میک، اینڈرائیڈ اور براؤزر پر چلتی ہے۔ اس میں ادویات کی فہرست (انگریزی اور اردو میں استعمال کے ساتھ)، علاج تلاش، اسٹاک، بل، گاہک، خریداری اور رپورٹس شامل ہیں۔ انٹرنیٹ کی ضرورت نہیں۔ تمام ڈیٹا آپ کی اپنی ڈیوائس پر محفوظ رہتا ہے۔

- **انسٹال**: GitHub کے **Releases** صفحے سے اپنی ڈیوائس کے لیے فائل ڈاؤن لوڈ کریں: ونڈوز کے لیے `.exe`، میک کے لیے `.dmg` اور اینڈرائیڈ کے لیے `.apk`۔ ونڈوز پر انتباہ آئے تو **More info ← Run anyway** دبائیں۔ اینڈرائیڈ پر "نامعلوم ایپس انسٹال کرنے" کی اجازت دیں۔
- **کمپیوٹر پر چلانا**: `npm install` کے بعد `npm start` چلائیں اور براؤزر میں `http://localhost:47811` کھولیں۔
- **کیو آر سے ڈیٹا منتقل کرنا**: ڈیٹا والی ڈیوائس پر **سنک اور بیک اپ ← QR سے بھیجیں** کھولیں۔ دوسری ڈیوائس پر **QR سے وصول کریں ← کیمرہ شروع کریں** دبا کر کیمرا اسکرین کی طرف رکھیں۔ تمام فریم وصول ہونے کے بعد **اس ڈیوائس میں ملائیں** دبائیں۔
- **بل نمبر**: ہر ڈیوائس کا بل نمبر کا سابقہ الگ رکھیں (مثلاً `INV-PC-` اور `INV-MOB-`)۔
- **بیک اپ**: باقاعدگی سے بیک اپ فائل محفوظ کریں۔ اینڈرائیڈ پر ایپ ان انسٹال کرنے سے اس کا ڈیٹا بھی مٹ جاتا ہے۔
- **انتباہ**: ادویات کے استعمالات صرف روایتی معلومات کے لیے ہیں۔ علاج کے لیے کسی مستند ڈاکٹر سے مشورہ کریں۔

## License

[MIT](LICENSE). Remedy data is compiled from traditional homeopathic materia medica for reference only.
