<div align="center">

<img src="www/icons/icon-512.png" width="112" alt="HomeoStore logo">

# HomeoStore

**The offline homeopathic store manager — medicines, stock, invoices and customers, in English & اردو.**

[![Latest release](https://img.shields.io/github/v/release/Zeshan495/homeo-store?style=flat-square&color=2f7d5b&label=release)](https://github.com/Zeshan495/homeo-store/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/Zeshan495/homeo-store/build.yml?style=flat-square&label=build)](https://github.com/Zeshan495/homeo-store/actions/workflows/build.yml)
[![Downloads](https://img.shields.io/github/downloads/Zeshan495/homeo-store/total?style=flat-square&color=2f7d5b)](https://github.com/Zeshan495/homeo-store/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f7d5b?style=flat-square)](LICENSE)
<br>
![Windows](https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white)
![Android](https://img.shields.io/badge/Android-3DDC84?style=flat-square&logo=android&logoColor=white)
![Offline](https://img.shields.io/badge/100%25-offline-555?style=flat-square)
![Urdu](https://img.shields.io/badge/اردو-supported-555?style=flat-square)

[**⬇️ Download**](#-download) · [**Install from terminal**](#-install-from-the-terminal) · [**Features**](#-features) · [**QR sync**](#-moving-data-between-devices-qr-sync) · [**اردو**](#-اردو-میں-رہنمائی)

<img src="docs/screenshots/dashboard-1440-light.png" width="860" alt="HomeoStore dashboard">

</div>

> [!NOTE]
> No internet, no account, no server. **All data stays on your device** in a local database, and moves between devices only when you send it by QR code or backup file.

---

## ⬇️ Download

Get the latest installers from the **[Releases page](https://github.com/Zeshan495/homeo-store/releases/latest)**:

| Platform | Download | Requirements |
|---|---|---|
| 🪟 **Windows** | [`HomeoStore-Setup-x64.exe`](https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-Setup-x64.exe) | Windows 10 / 11, 64-bit |
| 🍎 **macOS – Apple Silicon** | [`HomeoStore-arm64.dmg`](https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-arm64.dmg) | M1, M2, M3, M4 Macs |
| 🍎 **macOS – Intel** | [`HomeoStore-x64.dmg`](https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-x64.dmg) | Intel Macs |
| 🤖 **Android** | [`HomeoStore-android.apk`](https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-android.apk) | Android 8.0 or newer |
| 🌐 **Any browser** | Run from source | Node.js 22+ → [see below](#-run-from-source-localhost) |

Not sure which Mac you have?  → **Apple menu → About This Mac**. "Chip: Apple M…" = Apple Silicon, "Processor: Intel" = Intel.

> [!IMPORTANT]
> The direct download links work when the repository is **public**. If it's private, use the terminal installers below with the GitHub CLI (`gh auth login`), which download privately.

---

## 💻 Install from the terminal

One line per platform. Each script downloads the latest release, installs it, and starts the app. Re-run it any time to **update — your data is kept**.

### 🍎 macOS (Terminal)

```bash
curl -fsSL https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-mac.sh | bash
```

<details>
<summary>What it does / manual steps</summary>

```bash
ARCH=$(uname -m); [ "$ARCH" = x86_64 ] && ARCH=x64
curl -fL -o /tmp/HomeoStore.dmg "https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-$ARCH.dmg"
hdiutil attach /tmp/HomeoStore.dmg -nobrowse -mountpoint /tmp/hs
cp -R /tmp/hs/HomeoStore.app /Applications/
hdiutil detach /tmp/hs
xattr -dr com.apple.quarantine /Applications/HomeoStore.app   # allow the unsigned app
open -a HomeoStore
```
</details>

### 🪟 Windows (PowerShell)

Open **PowerShell** (Start → type *PowerShell*) and run:

```powershell
irm https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-windows.ps1 | iex
```

<details>
<summary>What it does / manual steps</summary>

```powershell
$f = "$env:TEMP\HomeoStore-Setup-x64.exe"
Invoke-WebRequest https://github.com/Zeshan495/homeo-store/releases/latest/download/HomeoStore-Setup-x64.exe -OutFile $f
Unblock-File $f
Start-Process $f -ArgumentList '/S' -Wait      # silent install for the current user
& "$env:LOCALAPPDATA\Programs\HomeoStore\HomeoStore.exe"
```
Or with the GitHub CLI: `gh release download -R Zeshan495/homeo-store -p "*.exe"`.
</details>

### 🤖 Android

**On the phone (easiest)**
1. Open the [Releases page](https://github.com/Zeshan495/homeo-store/releases/latest) in Chrome and tap **`HomeoStore-android.apk`**.
2. Tap the downloaded file. When asked, allow Chrome to **Install unknown apps** (Settings → Apps → Special app access → Install unknown apps).
3. If Play Protect asks, tap **More details → Install anyway**. Open **HomeoStore**.

**From a Mac / PC over USB (adb)**

```bash
brew install android-platform-tools          # macOS, once (Windows: install "SDK Platform-Tools")
# Phone: Settings → About phone → tap "Build number" 7× → Developer options → USB debugging ON
curl -fsSL https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-android.sh | bash
```
or manually: `adb install -r HomeoStore-android.apk` (`-r` updates and keeps data).

### 🔄 Updating

Open **Settings → App updates → Check for updates**. If a newer release exists, tap **Update now**:

| App | What happens |
|---|---|
| Windows | Downloads the new installer, installs it silently, and reopens HomeoStore |
| macOS | Downloads the DMG for your Mac's chip, replaces the app in Applications, and reopens it |
| Android | Downloads the new APK and opens Android's **Update** screen (the first time, allow "Install unknown apps" for HomeoStore) |
| Running from source | `git pull`, then reload the page |

**Your store data is always kept.** Updates only replace the app, never the database. Re-running the terminal installer also updates.

### ⚠️ First-launch warnings (unsigned apps)

The apps aren't code-signed (that needs paid certificates), so your system asks once:

| System | Message | What to do |
|---|---|---|
| Windows | "Windows protected your PC" | **More info → Run anyway** |
| macOS | "can't be opened / unidentified developer" | Right-click the app → **Open → Open**, or run `xattr -dr com.apple.quarantine /Applications/HomeoStore.app` |
| macOS | "HomeoStore is damaged" | Same `xattr` command — it's only the download quarantine flag |
| Android | "Blocked by Play Protect" | **More details → Install anyway** |

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

**💊 Medicines library**
235 remedies — single remedies, 43 mother tinctures (Q), 12 biochemic tissue salts, Bach flowers and patent items — each with abbreviation, Urdu name, potencies, keynote and **uses in English and Urdu**. Add your own or edit built-ins.

**🔎 Remedy finder**
Type a symptom in English or Urdu (`fever`, `بخار`, `سر درد`) to see remedies traditionally used for it across **118 conditions**, with whether each is in stock.

- **Pharmacy (English) medicines + when to see a doctor:** below the remedies, common over-the-counter medicines (no doses, with child / pregnancy cautions and an *In stock* badge) and warning signs for every condition, in English and Urdu. Can be turned off in Settings.

**📦 Inventory**
Potency, form, brand, pack size, batch, expiry, cost/sale price, rack, barcode, reorder level — plus low-stock and expiry alerts.

</td>
<td width="50%" valign="top">

**🧾 Point of sale & invoices**
Fast search (barcode scanners work), discounts, tax, Cash / Card / JazzCash / EasyPaisa / Bank / Credit, partial payments, A4 or **80 mm thermal** printing, reprint, void (restores stock).

**👥 Customers, suppliers, purchases**
Balances and payment history; purchases add stock automatically.

**📊 Reports**
Sales by day and month, top products, stock value, CSV export.

**🎨 Light · Dark · Reading themes** and a full **اردو right-to-left** interface.

**📲 QR sync** between phone and computer — fully offline.

</td>
</tr>
</table>

## 📸 Screenshots

| | Light | Dark | Reading |
|---|---|---|---|
| **Dashboard** | ![](docs/screenshots/dashboard-1440-light.png) | ![](docs/screenshots/dashboard-1440-dark.png) | ![](docs/screenshots/dashboard-1440-reading.png) |
| **Remedy finder** | ![](docs/screenshots/finder-fever-1440-light.png) | ![](docs/screenshots/finder-fever-1440-dark.png) | ![](docs/screenshots/finder-fever-1440-reading.png) |
| **New invoice** | ![](docs/screenshots/pos-1440-light.png) | ![](docs/screenshots/pos-1440-dark.png) | ![](docs/screenshots/pos-1440-reading.png) |
| **Invoice** | ![](docs/screenshots/invoice-1440-light.png) | ![](docs/screenshots/invoice-1440-dark.png) | ![](docs/screenshots/invoice-1440-reading.png) |

<details>
<summary><b>📱 Phone screenshots · اردو interface · print output</b></summary>

| Dashboard | Remedy finder | POS | Invoice |
|---|---|---|---|
| ![](docs/screenshots/dashboard-390-light.png) | ![](docs/screenshots/finder-fever-390-reading.png) | ![](docs/screenshots/pos-390-dark.png) | ![](docs/screenshots/invoice-390-light.png) |

**Urdu interface**
![](docs/screenshots/finder-bukhar-1440-light-ur.png)

**Print output:** [A4 invoice](docs/screenshots/print-preview-a4.png) · [80 mm receipt](docs/screenshots/print-preview-80mm.png)
</details>

---

## 🔄 Moving data between devices (QR sync)

Works fully offline, **phone → computer** and **computer → phone**.

```
 Sender (has the data)                         Receiver
 ─────────────────────                         ────────
 Sync & backup → Send by QR                    Sync & backup → Receive by QR
 Choose "All data" or "Changes since last"     Start camera, point at the sender's screen
 Animated QR cycles through frames   ──────▶   Progress fills; missed frames caught next loop
 Tap "Done, mark as synced"                    Check preview → "Merge into this device"
```

- Each record keeps whichever copy was **edited most recently**; deletions sync too.
- Theme, language and invoice numbering are **per device**. Give each device its own prefix (e.g. `INV-PC-`, `INV-MOB-`) in **Settings**.
- No camera? Use **Scan from image** with a screenshot of each frame.
- Big store? **Backup file** is faster: export a `.json`, send it by USB / WhatsApp / Nearby Share, then **Restore from a file**.

## 💾 Where your data is stored

| Platform | Location |
|---|---|
| Windows | `%APPDATA%\HomeoStore\` |
| macOS | `~/Library/Application Support/HomeoStore/` |
| Android | App's private storage (backups go to `Documents/HomeoStore/`) |
| Browser | That browser's profile, for `http://localhost:47811` only |

> [!WARNING]
> On Android, **uninstalling the app or "Clear data" deletes everything**. Export a backup before uninstalling or changing phones. Updating (installing a newer APK over the old one) keeps your data.

---

## 🛠 Run from source (localhost)

Requires [Node.js](https://nodejs.org) 22+ (Android builds need 24+).

```bash
git clone https://github.com/Zeshan495/homeo-store.git
cd homeo-store
npm install
npm start            # → open http://localhost:47811 in your browser
npm run electron     # → same app as a desktop window
```

Always use exactly `http://localhost:47811` — browser data belongs to that address, so a different port shows an empty store.

### Build installers yourself

| Target | Command | Output |
|---|---|---|
| Windows | `npm run dist:win` (on Windows) | `dist/HomeoStore-Setup-x64.exe` |
| macOS | `npm run dist:mac` (on a Mac) | `dist/HomeoStore-arm64.dmg`, `dist/HomeoStore-x64.dmg` |
| Android | `npx cap sync android && cd android && ./gradlew assembleDebug` | `android/app/build/outputs/apk/debug/app-debug.apk` |

Android needs JDK 21 + Android SDK (Android Studio installs both); `npm run android:open` opens it in Android Studio.

---

## 🚀 Publishing a release

One command does everything: checks the code, bumps the version, updates `CHANGELOG.md`, writes the release notes, commits, tags, pushes, and waits until GitHub has built the Windows, macOS and Android installers.

```bash
npm run release            # 1.0.0 → 1.0.1   (the very first time it publishes 1.0.0)
npm run release minor      # 1.0.1 → 1.1.0
npm run release major      # 1.1.0 → 2.0.0
npm run release 1.4.0      # exact version
npm run release -- --dry   # preview only
```

**Before releasing**, add a line or two under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md). That text becomes the "What's new" of the release and is shown inside the apps under **Settings → App updates**.

```markdown
## [Unreleased]

### Added
- Customer birthday reminders
### Fixed
- Receipt printing on 80 mm printers
```

The script stops safely if you have uncommitted changes, aren't on `main`, or the version already exists. If a build fails it shows the command to see the log. Every push to `main` also builds installers you can download from the run's **Artifacts** for testing before you release.

<details>
<summary><b>🔐 Optional: sign the Android app with your own key</b></summary>

By default the APK is signed with a fixed debug key from this repo, so updates always install over each other. For a private release key:

```bash
keytool -genkeypair -v -keystore homeostore.keystore -alias homeostore -keyalg RSA -keysize 2048 -validity 10000
base64 -i homeostore.keystore | pbcopy        # macOS: copies it to the clipboard
```

Add repository secrets (**Settings → Secrets and variables → Actions**): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
**Keep the keystore safe and never commit it.** Note: switching from the debug key to your own key means phones must uninstall the old app once (export a backup first).
</details>


## 📁 Project structure

```
www/                 the app (plain HTML/CSS/JS, offline, no build step)
  data/              medicines.js (235 remedies) · conditions.js (118 conditions) · conventional.js (OTC medicines + doctor advice) — EN + UR
  js/                db.js (IndexedDB) · i18n.js · qrsync.js · native.js (Android) · app.js
server.js            zero-dependency localhost server  (npm start → 127.0.0.1:47811)
electron/            desktop shell (Windows / macOS)
android/             Capacitor Android project
scripts/             install-mac.sh · install-windows.ps1 · install-android.sh · icon generator
.github/workflows/   build.yml (installers + releases)
docs/                SPEC.md · screenshots/
```

---

## 🇵🇰 اردو میں رہنمائی

<div dir="rtl">

**ہومیو اسٹور** ہومیوپیتھک دکان کے لیے ایک آف لائن ایپ ہے جو ونڈوز، میک، اینڈرائیڈ اور براؤزر پر چلتی ہے۔ اس میں ادویات کی فہرست (انگریزی اور اردو میں استعمال کے ساتھ)، علاج تلاش، اسٹاک، بل، گاہک، خریداری اور رپورٹس شامل ہیں۔ انٹرنیٹ کی ضرورت نہیں، تمام ڈیٹا آپ کی اپنی ڈیوائس پر محفوظ رہتا ہے۔

- **ڈاؤن لوڈ**: [Releases](https://github.com/Zeshan495/homeo-store/releases/latest) صفحے سے ونڈوز کے لیے `.exe`، میک کے لیے `.dmg` اور اینڈرائیڈ کے لیے `.apk` فائل لیں۔
- **ونڈوز**: انتباہ آئے تو **More info** پھر **Run anyway** دبائیں۔
- **میک**: ایپ پر رائٹ کلک کر کے **Open** دبائیں۔
- **اینڈرائیڈ**: فائل کھولیں اور "نامعلوم ایپس انسٹال کرنے" کی اجازت دیں۔
- **اپ ڈیٹ**: نیا ورژن پرانے کے اوپر انسٹال کریں، آپ کا ڈیٹا محفوظ رہے گا۔
- **کیو آر سے ڈیٹا منتقل کرنا**: ڈیٹا والی ڈیوائس پر **سنک اور بیک اپ ← QR سے بھیجیں** کھولیں۔ دوسری ڈیوائس پر **QR سے وصول کریں ← کیمرہ شروع کریں** دبا کر کیمرا اسکرین کی طرف رکھیں، پھر **اس ڈیوائس میں ملائیں** دبائیں۔
- **بل نمبر**: ہر ڈیوائس کا سابقہ الگ رکھیں (مثلاً `INV-PC-` اور `INV-MOB-`)۔
- **بیک اپ**: باقاعدگی سے بیک اپ فائل محفوظ کریں۔ اینڈرائیڈ پر ایپ ان انسٹال کرنے سے ڈیٹا مٹ جاتا ہے۔

</div>

---

> [!CAUTION]
> **Medical disclaimer.** Remedy suggestions are traditional homeopathic indications for reference only and are not a substitute for advice from a qualified doctor.
> <br>روایتی ہومیوپیتھک استعمالات صرف معلومات کے لیے ہیں — یہ کسی مستند ڈاکٹر کے مشورے کا متبادل نہیں۔

### Third-party components

[jsQR](https://github.com/cozmo/jsQR) (Apache-2.0), [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) / [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (MIT / Apache-2.0), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [Noto Nastaliq Urdu](https://fonts.google.com/noto/specimen/Noto+Nastaliq+Urdu) (OFL).

<div align="center">

**[MIT License](LICENSE)** · Made for homeopathic stores in Pakistan 🇵🇰 · [Changelog](CHANGELOG.md)

</div>
