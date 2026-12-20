import { isNativeApp } from './device';

/**
 * Tablets below the web breakpoint (iPad portrait: 744–834 wide) get the phone-size screens. Instead of
 * a phone layout stretched across a tablet, the page is laid out at a big-phone size (about 820 tall)
 * and the browser scales it up to fill the screen: cards, buttons and text all grow with the screen.
 * The unfolded iPhone Duo (669 wide) counts as a tablet. Phones (shorter side under 600), and anything 900+ wide (web front end), stay at device-width.
 * Driven by the viewport meta tag, so dvh, fixed sheets and touch all keep working unscaled in CSS.
 */
const DEVICE = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
const LOGICAL_H = 820;

function target(): string {
  if (typeof screen === 'undefined') return DEVICE;
  // The app's window can be smaller than the iPad's screen; outerWidth/Height are the window's, whatever the scale.
  const a = isNativeApp() ? outerWidth : screen.width, b = isNativeApp() ? outerHeight : screen.height;
  if (!a || !b || Math.min(a, b) < 600) return DEVICE;
  const type = isNativeApp() ? (a > b ? 'landscape' : 'portrait') : screen.orientation?.type;
  const landscape = type ? type.startsWith('landscape') : matchMedia('(orientation: landscape)').matches;
  const w = landscape ? Math.max(a, b) : Math.min(a, b);
  const h = landscape ? Math.min(a, b) : Math.max(a, b);
  if (w >= 900) return DEVICE;
  const z = Math.min(1.5, h / LOGICAL_H);
  if (z <= 1.05) return DEVICE;
  const s = z.toFixed(3);
  return `width=${Math.round(w / z)}, initial-scale=${s}, minimum-scale=${s}, maximum-scale=${s}, user-scalable=no, viewport-fit=cover`;
}

export function installTabletViewport() {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  const apply = () => { const t = target(); if (meta.content !== t) meta.content = t; };
  apply();
  screen.orientation?.addEventListener?.('change', apply);
  addEventListener('orientationchange', apply);
  addEventListener('resize', apply);
}
