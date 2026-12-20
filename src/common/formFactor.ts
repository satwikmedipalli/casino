import { useSyncExternalStore } from 'react';
import { isNativeApp } from './device';

/** 'web' at 900px and wider (desktop / laptop, iPad sideways, iPhone Duo open and sideways), 'phone' below.
 * Landscape phones (900+ wide but under 500 tall, e.g. iPhone Pro Max sideways at 932x430) are 'phone' too. */
export type FormFactor = 'web' | 'phone';
export const WEB_MIN_WIDTH = 900;
export const WEB_MIN_HEIGHT = 500;

const QUERY = `(min-width: ${WEB_MIN_WIDTH}px) and (min-height: ${WEB_MIN_HEIGHT}px)`;
/** True in the iPhone / iPad app, never on the website. */
export const IN_APP = isNativeApp();
/** The site says Click, the app says Tap. */
export const CLICK = IN_APP ? 'Tap' : 'Click';

let ff: FormFactor = typeof window !== 'undefined' && window.matchMedia(QUERY).matches ? 'web' : 'phone';
const listeners = new Set<() => void>();
const typing = () => IN_APP && !!document.activeElement?.matches('input:not([type=range]), textarea');

/** app / app-phone / app-typing on <html>: what web/app.css hangs the app's own layout on. The website gets none of them. */
function mark() {
  if (!IN_APP) return;
  const c = document.documentElement.classList;
  c.add('app');
  c.toggle('app-phone', ff === 'phone');
  c.toggle('app-typing', typing());
  // An iPad window has the system's window buttons top left. Full screen, the window is exactly as wide as one side of the screen
  // (a keyboard only shortens it). iPads start at 744; iPhones, the open Duo (669) included, have no windows.
  const is = (side: number) => Math.abs(window.outerWidth - side) <= 8;
  const windowed = Math.min(screen.width, screen.height) >= 700 && !is(screen.width) && !is(screen.height);
  c.toggle('app-win', windowed);
}

if (typeof window !== 'undefined') {
  const mq = window.matchMedia(QUERY);
  let width = window.innerWidth;
  const set = () => {
    // The keyboard makes the screen shorter, not a different device: keep the layout while someone types.
    const keyboard = typing() && window.innerWidth === width;
    if (!keyboard) {
      width = window.innerWidth;
      const next: FormFactor = mq.matches ? 'web' : 'phone';
      if (next !== ff) { ff = next; mark(); listeners.forEach(f => f()); return; }
    }
    mark();
  };
  mq.addEventListener('change', set);
  if (IN_APP) {
    window.addEventListener('resize', set);
    document.addEventListener('focusin', set);
    document.addEventListener('focusout', () => setTimeout(set, 350)); // once the keyboard has gone down
  }
  mark();
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/**
 * Which layout to show. Re-evaluated on every resize, turn and fold. Only the layout switches: the socket, the
 * session and every open choice live in components that stay mounted, so nothing is lost mid-hand.
 */
export const useFormFactor = (): FormFactor => useSyncExternalStore(subscribe, () => ff);

/** The app on a phone-sized screen: same screens as the site, stacked for a narrow (or short) screen by web/app.css. */
export const useCompact = (): boolean => useFormFactor() === 'phone' && IN_APP;
