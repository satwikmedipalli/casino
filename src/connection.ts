// The game connection, apart from React so it can be tested (server/connection.test.ts).
// On the website it opens, reconnects a second after a drop and sends waiting taps once it is back. In the app it also
// moves to a new socket when the phone comes back or changes network: the new one sits down first, then the old one goes,
// so the server never thinks the player left.
import type { ClientMsg, ServerMsg } from '../shared/types';

/** In the app a tap made while the connection was down is only worth sending for this long: later it could land on another turn. */
export const STALE_MS = 3000;
/** In the app, give up on a connection that never opens (a dead network) and try again. */
const OPEN_MS = 15_000;
const RETRY_MS = 1000;
/** Moving to a new socket normally takes a moment; past this, say so. */
const SLOW_MS = 1000;
/** The server closes the old socket itself when the new one sits down; this is only for one that never hears back. */
const OLD_MS = 5000;

type Ask = Extract<ClientMsg, { t: 'create' | 'join' }>;

export interface ConnectionOptions {
  url: () => string;
  native: boolean;
  /** The join message that takes your own seat back, if you have one. */
  rejoin: () => ClientMsg | null;
  onMessage: (m: ServerMsg) => void;
  onConnected: (on: boolean) => void;
  /** A tap that never reached the server and no longer will. */
  onLost?: (m: ClientMsg) => void;
  /** Back at the table with fresh state: anything shown as done that the server never heard of is wrong. */
  onBack?: () => void;
}
export interface Connection {
  send: (m: ClientMsg) => void;
  /** Move to a new socket now. */
  renew: () => void;
  /** The network went away: try a new socket until one opens. */
  lost: () => void;
  /** The page is on screen again. */
  wake: () => void;
  close: () => void;
}

const newRef = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function openConnection(o: ConnectionOptions): Connection {
  let stopped = false;
  let live: WebSocket | null = null; // carries the game
  let next: WebSocket | null = null; // being opened, to become `live`
  let moving = false;                // `live` may be dead: taps wait for `next`
  let retry: ReturnType<typeof setTimeout> | undefined;
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  let slow: ReturnType<typeof setTimeout> | undefined;
  let queue: { m: ClientMsg; at: number }[] = [];
  /** A party asked for and not answered yet. Its ref stays the same, so the server makes or joins one party however often it hears it. */
  let asking: { m: Ask; on: WebSocket | null } | null = null;
  /** In the app: Leave was tapped and the server has not said so yet. */
  let leaving = false;

  const put = (sock: WebSocket, m: ClientMsg) => sock.send(JSON.stringify(m));
  const free = () => (live && live.readyState === WebSocket.OPEN && !moving ? live : null);
  const letGo = (sock: WebSocket) => { sock.onopen = sock.onmessage = sock.onclose = null; sock.close(); };

  /** In the app, taps that waited too long are dropped and the player is told. */
  const dropStale = () => {
    if (!o.native) return;
    const old = queue.filter(q => Date.now() - q.at >= STALE_MS);
    if (!old.length) return;
    queue = queue.filter(q => !old.includes(q));
    for (const { m } of old) o.onLost?.(m);
  };

  const open = () => {
    if (stopped) return;
    clearTimeout(retry);
    clearTimeout(giveUp);
    if (next) letGo(next);
    const sock = new WebSocket(o.url());
    next = sock;
    if (o.native) giveUp = setTimeout(() => { if (next === sock) open(); }, OPEN_MS);
    sock.onopen = () => {
      clearTimeout(giveUp);
      clearTimeout(slow);
      const old = live;
      live = sock;
      next = null;
      moving = false;
      o.onConnected(true);
      const seat = o.rejoin();
      if (seat) put(sock, seat);
      if (asking) { asking.on = sock; put(sock, asking.m); }
      dropStale();
      for (const { m } of queue.splice(0)) put(sock, m);
      if (leaving) { if (seat) put(sock, { t: 'leave' }); else leaving = false; }
      if (old) {
        // Closing it before the server has seated the new one would look like leaving.
        old.onmessage = old.onclose = null;
        setTimeout(() => letGo(old), OLD_MS);
      }
      let back = false;
      sock.onmessage = e => {
        const m: ServerMsg = JSON.parse(String(e.data));
        if (m.t === 'left' || (m.t === 'error' && m.fatal)) leaving = false;
        if (m.t === 'joined' || m.t === 'error' || m.t === 'left') asking = null;
        o.onMessage(m);
        if (seat && m.t === 'state' && !back) { back = true; o.onBack?.(); }
      };
    };
    sock.onclose = () => {
      if (next === sock) { next = null; clearTimeout(giveUp); }
      else if (live === sock) { live = null; o.onConnected(false); }
      if (stopped || next) return;
      clearTimeout(retry);
      retry = setTimeout(open, RETRY_MS);
    };
  };

  open();
  return {
    send: m => {
      const sock = free();
      if (m.t === 'create' || m.t === 'join') {
        // The same tap twice is one party.
        const same = asking && JSON.stringify({ ...asking.m, ref: undefined }) === JSON.stringify({ ...m, ref: undefined });
        if (!same) asking = { m: { ...m, ref: newRef() }, on: null };
        if (sock && asking!.on !== sock) { asking!.on = sock; put(sock, asking!.m); }
      } else if (m.t === 'leave' && o.native) { leaving = true; if (sock) put(sock, m); }
      else if (sock) put(sock, m);
      else {
        queue.push({ m, at: Date.now() });
        if (o.native) setTimeout(dropStale, STALE_MS + 20);
      }
    },
    renew: () => {
      moving = true;
      clearTimeout(slow);
      slow = setTimeout(() => o.onConnected(false), SLOW_MS);
      open();
    },
    lost: () => {
      moving = true;
      clearTimeout(slow);
      o.onConnected(false);
      if (next) { letGo(next); next = null; }
      clearTimeout(giveUp);
      clearTimeout(retry);
      retry = setTimeout(open, RETRY_MS);
    },
    wake: () => { if (!live && !next) open(); },
    close: () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(giveUp);
      clearTimeout(slow);
      if (next) letGo(next);
      live?.close();
    },
  };
}
