import { useCallback, useEffect, useRef, useState } from 'react';
import { cardCheck, peelFeed } from './common/peelFeed';
import { isNativeApp } from './common/device';
import { openConnection, type Connection } from './connection';
import { onConnectionChange, socketUrl } from './native';
import type { ClientMsg, LeagueView, ReactKind, SecretHit, ServerMsg, TableView } from '../shared/types';
import { rememberLeague, updateLeagueName } from './common/leagues';

export interface ReactionEvent { from: string; kind: ReactKind; at: number }

const SESSION_KEY = 'poker.session';
export interface Session { code: string; token: string; name: string }

export function loadSession(): Session | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
}
function saveSession(s: Session | null) {
  try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
}

export interface Poker {
  state: TableView | null;
  receivedAt: number;
  connected: boolean;
  hasSession: boolean;
  error: string | null;
  clearError: () => void;
  send: (msg: ClientMsg) => void;
  create: (name: string, startingChips: number, bb: number, bots?: number) => void;
  join: (code: string, name: string) => void;
  /** Listen for reactions as they arrive (they pop for everyone). Returns an unsubscribe. */
  onReaction: (fn: (r: ReactionEvent) => void) => () => void;
  /** Listen for secret-bet hits (the reveal banner). Returns an unsubscribe. */
  onSecret: (fn: (hit: SecretHit) => void) => () => void;
  /** The league last opened, created or joined (standings come back from the server). */
  league: LeagueView | null;
  /** Bumps each time a league answer arrives, so screens can stop showing "Loading". */
  leagueAt: number;
}

export function usePoker(): Poker {
  const [state, setState] = useState<TableView | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSession, setHasSession] = useState(() => !!loadSession());
  const [league, setLeague] = useState<LeagueView | null>(null);
  const [leagueAt, setLeagueAt] = useState(0);
  const conn = useRef<Connection | null>(null);
  const session = useRef<Session | null>(loadSession());
  const pendingName = useRef('');
  const reactionListeners = useRef(new Set<(r: ReactionEvent) => void>());
  const secretListeners = useRef(new Set<(hit: SecretHit) => void>());

  useEffect(() => {
    let check: number | undefined;
    const c = openConnection({
      url: socketUrl,
      native: isNativeApp(),
      rejoin: () => {
        const x = session.current;
        return x && { t: 'join', code: x.code, name: x.name, token: x.token };
      },
      onConnected: setConnected,
      onLost: m => {
        if (m.t === 'bac_peel') return; // only the bend the others watch
        setError('No connection: your last tap did not go through');
        cardCheck.push();
      },
      // A card opened just before the drop gets a moment to reach the server; then the table's own state counts.
      onBack: () => { clearTimeout(check); if (isNativeApp()) check = window.setTimeout(cardCheck.push, 1500); },
      onMessage: msg => {
        if (msg.t === 'joined') {
          session.current = { code: msg.code, token: msg.token, name: pendingName.current || session.current?.name || '' };
          saveSession(session.current);
          setHasSession(true);
        } else if (msg.t === 'state') {
          setState(msg.state);
          setReceivedAt(performance.now());
        } else if (msg.t === 'error') {
          setError(msg.message);
          if (msg.fatal) { session.current = null; saveSession(null); setHasSession(false); setState(null); }
        } else if (msg.t === 'reaction') {
          const r = { from: msg.from, kind: msg.kind, at: msg.at };
          for (const fn of reactionListeners.current) fn(r);
        } else if (msg.t === 'secret') {
          for (const fn of secretListeners.current) fn(msg.hit);
        } else if (msg.t === 'league') {
          // A key comes only with create or join: keep it, it's how this phone is you in the league.
          if (msg.token) rememberLeague({ code: msg.league.code, token: msg.token, name: msg.league.name });
          else updateLeagueName(msg.league.code, msg.league.name);
          setLeague(msg.league);
          setLeagueAt(Date.now());
        } else if (msg.t === 'peel') {
          peelFeed.push(msg);
        } else if (msg.t === 'left') {
          session.current = null; saveSession(null); setHasSession(false); setState(null);
        }
      },
    });
    conn.current = c;
    const offNative = onConnectionChange(c.renew, c.lost);

    // iOS drops sockets when the app is backgrounded; reconnect as soon as it's visible again.
    const onVisible = () => { if (document.visibilityState === 'visible') c.wake(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(check);
      offNative();
      document.removeEventListener('visibilitychange', onVisible);
      c.close();
    };
  }, []);

  const send = useCallback((msg: ClientMsg) => conn.current?.send(msg), []);

  const onReaction = useCallback((fn: (r: ReactionEvent) => void) => {
    reactionListeners.current.add(fn);
    return () => { reactionListeners.current.delete(fn); };
  }, []);

  const onSecret = useCallback((fn: (hit: SecretHit) => void) => {
    secretListeners.current.add(fn);
    return () => { secretListeners.current.delete(fn); };
  }, []);

  return {
    onReaction,
    onSecret,
    league, leagueAt,
    state, receivedAt, connected, hasSession, error,
    clearError: () => setError(null),
    send,
    create: (name, startingChips, bb, bots) => { pendingName.current = name; send({ t: 'create', name, startingChips, bb, bots }); },
    join: (code, name) => { pendingName.current = name; send({ t: 'join', code: code.trim().toUpperCase(), name }); },
  };
}
