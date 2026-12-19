# Changelog

All notable changes to HomeoStore. Versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

## [1.0.5] — 2026-12-19

### Added
- **Pharmacy (English) medicines in the remedy finder** (فارمیسی کی دوائیں): below the homeopathic remedies, suitable over-the-counter medicines (44, e.g. paracetamol, ORS, antacids, antihistamines, clotrimazole) with Urdu, cautions, child/pregnancy badges and an *In stock* badge — plus “When to see a doctor” warning signs for all 247 conditions. No doses; none for men's health or most pregnancy issues. Toggle in Settings → Remedy finder. New `scripts/validate-data.js` checks all seed data before each release.

## [1.0.4] — 2026-12-19

### Added
- **Pregnancy & childbirth** section in the remedy finder (حمل اور زچگی, 20 conditions in English and Urdu): heartburn, constipation, piles, varicose veins, back pain, leg cramps, swollen feet, sleeplessness, anxiety, frequent urination and dark facial patches in pregnancy; soreness, afterpains, weakness, hair fall and low mood after delivery; sore nipples, hard painful breasts and low milk while breastfeeding. A red notice reminds users to check with a doctor or midwife and lists warning signs that need urgent care. Emergencies (bleeding, miscarriage, labour, breech, high blood pressure) are deliberately not listed.

## [1.0.3] — 2026-12-19

### Added
- **Men's health** section in the remedy finder (229 conditions in total) (English and Urdu): premature ejaculation (سرعت انزال), nocturnal emissions (احتلام), erectile weakness, low desire, sexual weakness, jaryan (جریان), performance anxiety, low sperm count (supportive), testicle pain (see a doctor). Women's health adds low desire and vaginal dryness.
- New medicines Caladium and Damiana Q; related traditional uses added to Selenium, Lycopodium, Phosphoric acid, Agnus castus and others.

## [1.0.2] — 2026-12-19

### Added
- **Bigger medicine library: 315 remedies** (was 235): 38 more classical single remedies (e.g. Arum triphyllum, Corallium, Mercurius iodatus flavus/ruber, Picric acid, Tellurium, Lachnanthes, Chimaphila, Zincum valerianicum), 12 more mother tinctures (e.g. Brahmi/Bacopa, Ginkgo, Fucus, Phytolacca Berry, Cascara, Tribulus, Valeriana) and **all 38 Bach flower remedies**.
- **Remedy finder: 218 conditions** (was 118) in English and Urdu, e.g. tinnitus, ringworm, uric acid, stage fright, altitude sickness, varicose veins, growing pains, sinus headache, tooth extraction, hot flushes, burnout.
- More remedy suggestions for existing conditions (average 4.8 per condition).

## [1.0.1] — 2026-12-19

### Fixed
- **QR sync from a computer to an Android phone** now works reliably. Scanning uses the ZXing engine (bundled, offline), which reads blurry or low-resolution camera images that the old scanner missed, and is about 20× faster.
- The phone camera now opens in HD with continuous focus, and the scanner adapts its framing to where the code is.

### Changed
- QR codes are simpler and easier to scan by default. A new **QR size** option (Easy to scan / Standard / Dense) trades scan ease for fewer frames.
- The QR code is shown larger on computers, with a **Full screen** button.

## [1.0.0] — 2026-12-18

### Added
- **Settings → App updates**: check for new versions and update in place on Windows, macOS and Android (data is kept).
- Dashboard shows the full store name above today's sales, and a soft, closable note until the first backup.
- Medicines library: 235 remedies (single, mother tinctures, 12 biochemic salts, Bach flowers, patent items) with uses in English and Urdu.
- Remedy finder: 118 conditions in 12 groups, searchable in English or Urdu, with in-stock indicator.
- Inventory with potency, form, brand, batch, expiry, reorder level, low-stock and expiry alerts.
- Point of sale and invoices: discounts, tax, partial payments, customer balances, A4 and 80 mm receipt printing, voiding.
- Customers, suppliers, purchases (stock-in) and reports with CSV export.
- Light, Dark and Reading themes; English and Urdu (RTL) interface.
- Offline device-to-device sync with animated QR codes, plus JSON backup/restore.
- Desktop apps for Windows and macOS (Electron, localhost:47811) and Android app (Capacitor).
- One-line terminal installers for macOS, Windows and Android (adb).
