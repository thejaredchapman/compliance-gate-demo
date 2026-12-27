#!/bin/sh
# Installs the compliance hook as an organization-managed hook on this Mac.
# Run with: sudo sh install-macos.sh
set -e
if [ "$(id -u)" -ne 0 ]; then echo "Run with sudo: sudo sh install-macos.sh"; exit 1; fi
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="/Library/Application Support/ClaudeCode"
mkdir -p "$DEST/compliance-hook"
cp "$SRC/compliance_check.py" "$SRC/rules.md" "$DEST/compliance-hook/"
chown -R root:wheel "$DEST/compliance-hook"
chmod 755 "$DEST/compliance-hook"
chmod 644 "$DEST/compliance-hook/compliance_check.py" "$DEST/compliance-hook/rules.md"
if [ -e "$DEST/managed-settings.json" ]; then
  echo "A managed-settings.json already exists, so this script left it alone."
  echo "Add the hooks entry from managed/managed-settings.json to it by hand."
else
  cp "$SRC/managed-settings.json" "$DEST/managed-settings.json"
  chown root:wheel "$DEST/managed-settings.json"
  chmod 644 "$DEST/managed-settings.json"
  echo "Installed. Start a new Claude Code session and run /status to confirm."
fi
