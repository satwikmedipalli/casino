# Casino for iPhone and iPad

A Capacitor 8 project. The game's screens are the website's own (`../src`), built by Vite and bundled in the app;
only the game connection goes to the server. The site's install, build and deploy never touch this folder.

## Run it

    app/run.sh "iPhone 17e"                                   # talks to the live server
    app/run.sh "iPad mini (A17 Pro)" --server http://localhost:3001   # talks to a local one
    app/run.sh "iPhone 17e" --build-only                      # no simulator

It builds the web part, copies it into the Xcode project, builds, installs and launches.
Simulator names: `xcrun simctl list devices available`. Needs Xcode 27 and Node 22 or newer.
For an iPhone on the same Wi-Fi, use the Mac's address instead of `localhost`.

## Change these

| What | Where |
| --- | --- |
| App Store link (phones are sent there once it is set) | `APP_STORE_URL` in `../shared/app.ts` |
| Apple team id for invite links | `APPLE_TEAM_ID` in `../shared/app.ts` |
| Signing team | Xcode: `ios/App/App.xcodeproj`, target App, Signing & Capabilities |
| Bundle id | `PRODUCT_BUNDLE_IDENTIFIER` in the Xcode project, `appId` in `capacitor.config.json`, `APP_BUNDLE_ID` in `../shared/app.ts` (a test checks they agree) |
| Name under the icon | `CFBundleDisplayName` in `ios/App/App/Info.plist` |
| Version and build number | `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` in the Xcode project |
| Icon and launch picture | `art/icon.py`, then `python3 app/art/icon.py` |

Everything the app adds to the game (haptics, sharing, keep awake, shake, reconnecting, invite links) is in
`../src/native.ts`, which does nothing on the website. Its native half is `ios/App/App/CasinoViewController.swift`.

## Before uploading

Run `app/run.sh --build-only` with no `--server`, so the app inside Xcode talks to the live server, then Product > Archive.
A Release build stops with an error if the game inside it was built for a local server.
