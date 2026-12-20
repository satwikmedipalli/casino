/** The iPhone and iPad app: the few values that change when it is signed and listed. Nothing else needs editing. */

/** App Store page, e.g. 'https://apps.apple.com/app/id0000000000'. Empty until the app is listed. */
export const APP_STORE_URL: string = '';
/** Apple team id (10 characters). Empty until the Apple account exists; invite links open the app once it is set. */
export const APPLE_TEAM_ID: string = '';
/** Same as PRODUCT_BUNDLE_IDENTIFIER in app/ios and appId in app/capacitor.config.json. */
export const APP_BUNDLE_ID = 'dev.satwikmedipalli.casino';
/** casinoparty://join?code=ABCD opens the app. Same as CFBundleURLSchemes in app/ios/App/App/Info.plist. */
export const APP_SCHEME = 'casinoparty';
export const SITE_URL = 'https://casino.satwikmedipalli.dev';
