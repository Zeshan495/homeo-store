#!/usr/bin/env bash
# HomeoStore installer for macOS (Apple Silicon + Intel)
# Usage:  curl -fsSL https://raw.githubusercontent.com/Zeshan495/homeo-store/main/scripts/install-mac.sh | bash
set -euo pipefail

REPO="Zeshan495/homeo-store"
ARCH="$(uname -m)"; [ "$ARCH" = "x86_64" ] && ARCH="x64"
FILE="HomeoStore-${ARCH}.dmg"
TMP="$(mktemp -d)"; DMG="$TMP/$FILE"; MNT="$TMP/mnt"
trap 'hdiutil detach "$MNT" -quiet 2>/dev/null || true; rm -rf "$TMP"' EXIT

echo "▶ Downloading $FILE …"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  gh release download --repo "$REPO" --pattern "$FILE" --dir "$TMP" --clobber   # works for private repos too
else
  curl -fL --progress-bar -o "$DMG" "https://github.com/$REPO/releases/latest/download/$FILE"
fi

echo "▶ Installing to /Applications …"
mkdir -p "$MNT"
hdiutil attach "$DMG" -nobrowse -quiet -mountpoint "$MNT"
pkill -x HomeoStore 2>/dev/null || true
rm -rf /Applications/HomeoStore.app
cp -R "$MNT/HomeoStore.app" /Applications/
xattr -dr com.apple.quarantine /Applications/HomeoStore.app 2>/dev/null || true

echo "✅ HomeoStore installed. Your data is kept between updates."
open -a HomeoStore
