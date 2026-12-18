#!/usr/bin/env bash
# Install HomeoStore on an Android phone over USB from a Mac/Linux terminal.
# Needs adb (macOS: brew install android-platform-tools) and USB debugging enabled on the phone.
# Usage:  curl -fsSL https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-android.sh | bash
set -euo pipefail

REPO="Zeshan495/homeo-store"
FILE="HomeoStore-android.apk"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

command -v adb >/dev/null || { echo "adb not found. On macOS run: brew install android-platform-tools"; exit 1; }
[ "$(adb devices | grep -cw device)" -ge 1 ] || { echo "No phone found. Connect it by USB, enable USB debugging and accept the prompt on the phone."; exit 1; }

echo "▶ Downloading $FILE …"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  gh release download --repo "$REPO" --pattern "$FILE" --dir "$TMP" --clobber
else
  curl -fL --progress-bar -o "$TMP/$FILE" "https://github.com/$REPO/releases/latest/download/$FILE"
fi

echo "▶ Installing on phone (updates keep your data) …"
adb install -r "$TMP/$FILE"
adb shell monkey -p com.homeostore.app -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 || true
echo "✅ HomeoStore installed on your phone."
