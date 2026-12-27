#!/bin/sh
# Removes what install-macos.sh added. Run with: sudo sh uninstall-macos.sh
set -e
if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo: sudo sh uninstall-macos.sh"; exit 1; fi
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="/Library/Application Support/ClaudeCode"
rm -rf "$DEST/compliance-hook"
if cmp -s "$SRC/managed-settings.json" "$DEST/managed-settings.json"; then
  rm "$DEST/managed-settings.json"
  echo "Removed the hook and its managed-settings.json."
else
  echo "Removed the hook folder. managed-settings.json wasn't the one this script installed,"
  echo "so remove the compliance hook entry from it by hand."
fi
