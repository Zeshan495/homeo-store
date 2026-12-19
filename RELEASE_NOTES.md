## ✨ What’s new in 1.0.1

#### Fixed
- **QR sync from a computer to an Android phone** now works reliably. Scanning uses the ZXing engine (bundled, offline), which reads blurry or low-resolution camera images that the old scanner missed, and is about 20× faster.
- The phone camera now opens in HD with continuous focus, and the scanner adapts its framing to where the code is.

#### Changed
- QR codes are simpler and easier to scan by default. A new **QR size** option (Easy to scan / Standard / Dense) trades scan ease for fewer frames.
- The QR code is shown larger on computers, with a **Full screen** button.

## 📥 Download

| Platform | File | Install |
|---|---|---|
| 🪟 **Windows 10/11** (64-bit) | `HomeoStore-Setup-x64.exe` | Run it → *More info → Run anyway* if SmartScreen warns |
| 🍎 **macOS – Apple Silicon** (M1–M4) | `HomeoStore-arm64.dmg` | Drag to Applications → right-click → **Open** |
| 🍎 **macOS – Intel** | `HomeoStore-x64.dmg` | Same as above |
| 🤖 **Android 8+** | `HomeoStore-android.apk` | Open on phone → allow *Install unknown apps* |

**Terminal install (one line):**
- macOS: `curl -fsSL https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-mac.sh | bash`
- Windows (PowerShell): `irm https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-windows.ps1 | iex`

Updating? Just install the new version over the old one — **your data is kept**. Back up first anyway (*Sync & backup → Backup file*).

> ⚕️ Remedy suggestions are traditional homeopathic indications for reference only — not a substitute for a qualified doctor.
