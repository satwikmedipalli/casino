import type { ReactNode } from 'react';
import type { Poker } from '../net';
import type { TableCore } from '../common/useTableCore';

/**
 * What WebApp hands every web table screen (Party, Picker, Poker, Blackjack, Baccarat, Craps).
 * - core:    useTableCore() result (state, send, talk, toast, settings, card picking, deadline, onLeave).
 * - poker:   the raw connection (SecretBanner needs it; screens rarely do).
 * - overlay: BigWin / EndNight for this moment (from web/screens/Overlays.tsx). Game screens pass it to
 *            WebShell `overlay`; lobby screens render it after their WebPage.
 * - extras:  toasts, Reconnecting, SecretBanner, WinToast, SittingOutNote, host settings. Render it once,
 *            as WebShell children (game screens) or after WebPage (lobby screens).
 */
export interface WebScreenProps {
  core: TableCore;
  poker: Poker;
  overlay: ReactNode;
  extras: ReactNode;
}
