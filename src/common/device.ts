/**
 * The website is for laptops and desktops only; phones, iPads and Surface Duos use the app.
 * The app's web view sets the "CasinoApp" user agent marker (or runs inside Capacitor), and only
 * there does the phone front end show.
 */
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true || /CasinoApp/.test(navigator.userAgent);
}

/** Phones and tablets, including iPadOS (which reports itself as a Mac with a touch screen). */
export function isPhoneOrTablet(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android|Mobi|Silk|Kindle|PlayBook|BlackBerry|Windows Phone/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

/** iPhone, iPad (which can report itself as a Mac) or iPhone Duo: the devices the app is for. */
export function isAppleMobile(): boolean {
  return isPhoneOrTablet() && !/Android/i.test(navigator.userAgent) && (/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel');
}
