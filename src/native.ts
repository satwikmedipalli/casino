// Everything the iPhone/iPad app adds on top of the game. On the website every function here does nothing.
// The plugins come from the app's own project (app/), so the site needs no extra packages.
import { useEffect, useRef, useState } from 'react';
import { SITE_URL } from '../shared/app';
import { isNativeApp } from './common/device';

type Handle = { remove: () => Promise<void> };
type Plugin = Record<string, (arg?: unknown) => Promise<any>>
  & { addListener: (event: string, fn: (data: any) => void) => Promise<Handle> | Handle };
const NATIVE = isNativeApp();
const plugin = (name: string): Plugin | undefined =>
  (NATIVE ? (window as any).Capacitor?.Plugins?.[name] : undefined);
const call = (name: string, method: string, arg?: unknown) => {
  try { plugin(name)?.[method]?.(arg)?.catch?.(() => { /* not on this device */ }); } catch { /* same */ }
};
function listen(name: string, event: string, fn: (data: any) => void): () => void {
  const h = plugin(name)?.addListener(event, fn);
  return () => { void Promise.resolve(h).then(x => x?.remove()); };
}

// ---------- where the game is ----------

/** The app's pages are inside the app; the game is on the server. VITE_SERVER_URL points a test build elsewhere. */
const SERVER: string = ((import.meta as any).env?.VITE_SERVER_URL || SITE_URL).replace(/\/+$/, '');
export const socketUrl = () => NATIVE
  ? `${SERVER.replace(/^http/, 'ws')}/ws`
  : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
/** Start of an invite link. */
export const siteOrigin = () => (NATIVE ? SERVER : location.origin);

/** Away longer than this and iOS has probably dropped the connection without telling the page. */
const AWAY_MS = 4000;
/**
 * The app came back after a while or the network changed: `renew` the connection now.
 * The network went away: `lost`.
 */
export function onConnectionChange(renew: () => void, lost: () => void): () => void {
  if (!NATIVE) return () => {};
  let away = 0;
  let net = '';
  const offs = [
    listen('App', 'pause', () => { away = Date.now(); }),
    listen('App', 'resume', () => { if (away && Date.now() - away > AWAY_MS) renew(); away = 0; }),
    listen('Network', 'networkStatusChange', (s: { connected: boolean; connectionType: string }) => {
      const next = s.connected ? s.connectionType : '';
      if (next === net) return;
      net = next;
      if (s.connected) renew(); else lost();
    }),
  ];
  void plugin('Network')?.getStatus?.().then(s => { net = s.connected ? s.connectionType : ''; });
  return () => offs.forEach(off => off());
}

// ---------- haptics ----------

const LEVELS = ['chip', 'card', 'open', 'turn', 'win'] as const;
export type Pulse = (typeof LEVELS)[number];
let pending = -1;
/** One tap of the phone. Moments that land together (a card opens and wins) are felt as the strongest one. */
export function pulse(kind: Pulse, after = 0) {
  if (!NATIVE) return;
  if (after > 0) { setTimeout(() => pulse(kind), after * 1000); return; }
  const first = pending < 0;
  pending = Math.max(pending, LEVELS.indexOf(kind));
  if (first) setTimeout(fire, 20);
}
function fire() {
  const kind = LEVELS[pending];
  pending = -1;
  if (kind === 'turn') call('Haptics', 'notification', { type: 'WARNING' });
  else if (kind === 'win') call('Haptics', 'notification', { type: 'SUCCESS' });
  else call('Haptics', 'impact', { style: kind === 'open' ? 'HEAVY' : kind === 'card' ? 'MEDIUM' : 'LIGHT' });
}

// ---------- set up, once ----------

export function installNative() {
  if (!NATIVE) return;
  // Sound follows the silent switch and mixes with the player's own music.
  try { (navigator as any).audioSession.type = 'ambient'; } catch { /* older iOS: already the default */ }
  const own = (name: string, value: unknown) => {
    try { Object.defineProperty(navigator, name, { value, configurable: true }); } catch { /* keep the browser's */ }
  };
  // The screens already call these two; in the app they reach the phone. Only the card peel vibrates.
  own('vibrate', () => { pulse('open'); return true; });
  // Closing the sheet is an answer too, so it is not an error.
  own('share', (d: ShareData) => plugin('Share')!.share({ title: d.title, text: d.text, url: d.url }).catch(() => {}));
  // The first screen is drawn, pixel font and all: take the launch picture away.
  setTimeout(() => { void document.fonts.ready.then(() => requestAnimationFrame(() => call('Shell', 'ready'))); }, 50);
}

/** Shake to roll. iOS itself reports the shake, so nobody is asked for permission. One made while an alert was up arrives late and is ignored. */
export function useShake(onShake: (() => void) | null) {
  const cb = useRef(onShake);
  cb.current = onShake;
  const on = !!onShake;
  useEffect(() => (NATIVE && on ? listen('Shell', 'shake', ({ at }: { at: number }) => { if (Date.now() - at < 500) cb.current?.(); }) : undefined), [on]);
}

/** Keep the screen on while `on`. */
export function useKeepAwake(on: boolean) {
  useEffect(() => {
    if (!NATIVE || !on) return;
    call('Shell', 'keepAwake', { on: true });
    return () => call('Shell', 'keepAwake', { on: false });
  }, [on]);
}

// ---------- invite links ----------

const codeIn = (url: string): string => {
  const code = /[?&]code=([A-Za-z]{4})(?:&|#|$)/.exec(url)?.[1] ?? '';
  return code.toUpperCase();
};
export interface Invite {
  /** Goes up with every link opened: Home then takes the code from ?code=. */
  n: number;
  /** The party the link is for, while you sit at another one; '' otherwise. */
  other: string;
  /** Forget the link. */
  drop: () => void;
}
/** An invite link opened the app: its code goes where Home looks for it (?code=). At another table the player is asked first. */
export function useInviteLink(tableCode: string | undefined, atHome: boolean): Invite {
  const [link, setLink] = useState({ n: 0, code: '' });
  useEffect(() => {
    if (!NATIVE) return;
    return listen('App', 'appUrlOpen', ({ url }: { url: string }) => {
      const code = codeIn(url);
      if (!code) return;
      history.replaceState(null, '', `/?code=${code}`);
      setLink(x => ({ n: x.n + 1, code }));
    });
  }, []);
  const drop = () => { history.replaceState(null, '', '/'); setLink(x => ({ ...x, code: '' })); };
  // Used: the next visit to Home starts empty.
  useEffect(() => {
    if (NATIVE && tableCode && codeIn(location.search) === tableCode) drop();
  }, [tableCode, link.n]);
  // On Home the code is simply filled in: nothing left to ask about later.
  useEffect(() => { if (atHome && link.code) setLink(x => ({ ...x, code: '' })); }, [atHome, link.code]);
  return { n: link.n, other: tableCode && link.code !== tableCode ? link.code : '', drop };
}
