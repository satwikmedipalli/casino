#!/bin/sh
# Xcode build phase. Debug: allow a game server on this Mac or Wi-Fi. Any other build: never, and fail if the bundled
# game was built for one (app/run.sh --server ...).
set -eu
APP="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
PLIST="$TARGET_BUILD_DIR/$INFOPLIST_PATH"
if [ "$CONFIGURATION" = Debug ]; then
  /usr/libexec/PlistBuddy -c 'Delete :NSAppTransportSecurity' "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c 'Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true' "$PLIST"
  exit 0
fi
[ -f "$APP/public/index.html" ] || { echo "error: the game is not in the app. Run app/run.sh --build-only first."; exit 1; }
# Private addresses, .local names, and any http:// address with a port.
LOCAL='(https?|wss?)://(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.|\[|[A-Za-z0-9.-]+\.local[/:"'"'"'`]|[A-Za-z0-9.-]+:[0-9])'
FOUND=$(grep -rhoE --include='*.js' --include='*.html' --include='*.json' "$LOCAL.{0,24}" "$APP/public" "$APP/capacitor.config.json" | sort -u | head -3 || true)
if [ -n "$FOUND" ]; then
  echo "error: this build would talk to a local server ($FOUND). Run app/run.sh --build-only with no --server, then build again."
  exit 1
fi
