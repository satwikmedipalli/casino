#!/bin/bash
# Build the game, put it in the app, and run it on a simulator.
#   app/run.sh "iPhone 17e"                               talks to the live server
#   app/run.sh "iPhone 17e" --server http://localhost:3001  talks to a local one
#   --build-only   stop before starting the simulator
set -euo pipefail
cd "$(dirname "$0")"
DEVICE="iPhone 17e"; SERVER=""; RUN=1
while [ $# -gt 0 ]; do
  case "$1" in
    --server) SERVER="$2"; shift 2 ;;
    --build-only) RUN=0; shift ;;
    *) DEVICE="$1"; shift ;;
  esac
done
[ -d node_modules ] || npm ci
[ -d ../node_modules ] || (cd .. && npm ci)

(cd .. && VITE_SERVER_URL="$SERVER" npx vite build --outDir app/www --emptyOutDir --logLevel warn)
npx cap sync ios

UDID=$(xcrun simctl list devices available | grep -F "    $DEVICE (" | head -1 | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' || true)
[ -n "$UDID" ] || { echo "No simulator named \"$DEVICE\". Names: xcrun simctl list devices available"; exit 1; }
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "id=$UDID" -derivedDataPath build \
  -packageAuthorizationProvider netrc -quiet build   # netrc: never wait on a keychain prompt
[ $RUN = 1 ] || exit 0
APP=build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
xcrun simctl launch --terminate-running-process "$UDID" "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")"
