// Live peel progress from the player squeezing a card. It arrives several times a second, so it goes
// straight to the card on screen instead of through the table state.
import type { PeelMsg } from '../../shared/types';

const listeners = new Set<(p: PeelMsg) => void>();
export const peelFeed = {
  push(p: PeelMsg) { for (const fn of listeners) fn(p); },
  on(fn: (p: PeelMsg) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

/** The app lost a tap: a card you opened goes back face down unless the table has it open too. */
const checks = new Set<() => void>();
export const cardCheck = {
  push() { for (const fn of checks) fn(); },
  on(fn: () => void) { checks.add(fn); return () => { checks.delete(fn); }; },
};
