import { useEffect, useRef, useState } from 'react';
import { GAMES } from '../../shared/types';
import type { ClientMsg, GameId, SeatView, TableView } from '../../shared/types';
import type { Poker } from '../net';
import { useTableTalk, type Talk } from '../TableTalk';
import { sfx } from '../sound';

/** Everything a table screen needs that is not layout. Both shells (web and phone) call this once. */
export interface TableCore {
  s: TableView;
  send: (m: ClientMsg) => void;
  connected: boolean;
  me: SeatView | undefined;
  isHost: boolean;
  /** Poker hand on, or the dealer is choosing after a poker hand (the poker table stays up). */
  pokerView: boolean;
  /** Game name for headers ("Casino" before one is picked). */
  gameName: string;
  /** Error from the server or a local toast, cleared after 2.5s. */
  shownToast: string | null;
  toast: (m: string) => void;
  /** Host settings sheet / modal. */
  settingsOpen: boolean;
  setSettingsOpen: (v: boolean) => void;
  /** Opens settings for the host, undefined for everyone else. */
  onSettings?: () => void;
  talk: Talk;
  /** Card picking for drop / arrange steps (indexes into your hole cards). */
  picked: number[];
  setPicked: (v: number[] | ((cur: number[]) => number[])) => void;
  tapCard: (i: number) => void;
  /** House-game turn deadline in Date.now() ms (undefined when no clock runs). */
  deadline: number | undefined;
  /** Confirm, then leave the table. */
  onLeave: () => void;
}

export const gameNameOf = (id: GameId | null) => GAMES.find(g => g.id === id)?.name ?? 'Casino';
const HOUSE_GAMES = new Set<GameId>(['blackjack', 'baccarat', 'craps']);
/** True for the 10 poker variants. */
export const isPokerGameId = (g: GameId | null | undefined): boolean => !!g && !HOUSE_GAMES.has(g);

export function useTableCore(poker: Poker): TableCore {
  const s = poker.state!;
  const send = poker.send;
  const [toastMsg, setToast] = useState<string | null>(null);
  const shownToast = poker.error ?? toastMsg;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const talk = useTableTalk(s, send, poker.onReaction);
  const pokerView = !s.bj && !s.bac && !s.craps && s.phase !== 'lobby' && (s.phase !== 'choosing' || isPokerGameId(s.game));

  useEffect(() => {
    if (!shownToast) return;
    const t = setTimeout(() => { poker.clearError(); setToast(null); }, 2500);
    return () => clearTimeout(t);
  }, [shownToast]);

  // ---- poker sounds driven by state changes (the house games play their own) ----
  const prevRef = useRef<TableView | null>(null);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = s;
    if (!prev || s.bj || s.bac || s.craps) return;
    const sameHand = prev.handNo === s.handNo;
    let chips = !sameHand && s.phase === 'playing';
    const count = (v: TableView) => v.seats.reduce((n, x) => n + x.cards.length, 0);
    const onBoard = (v: TableView) => v.board.length + v.board2.length;
    const shown = (v: TableView) => v.seats.filter(x => x.shown).length;
    if (s.dealing?.kind === 'hole' && count(s) > (sameHand ? count(prev) : 0)) sfx.card(); // one card, one sound
    if (s.dealing?.kind === 'board' && s.dealing.down != null && (prev.dealing?.kind !== 'board' || prev.dealing.down == null)) sfx.card();
    if (sameHand && (onBoard(s) > onBoard(prev) || shown(s) > shown(prev))) sfx.flip();
    for (const p of prev.seats) {
      const now = s.seats.find(x => x.id === p.id);
      if (now && sameHand && now.bet > p.bet) chips = true;
    }
    if (chips) sfx.chip();
    if (s.winners.length && !(sameHand && prev.winners.length)) setTimeout(() => sfx.win(), 500);
    if (s.toAct === s.you && prev.toAct !== s.you) sfx.turn();
  }, [s]);

  const me = s.seats.find(x => x.id === s.you);

  // Card picking for drop / arrange steps. Indexes into your hole cards.
  const [picked, setPicked] = useState<number[]>([]);
  const choosing = !!s.pending && !s.myReady && !!me && !me.folded;
  useEffect(() => setPicked([]), [s.pending?.kind, s.street, s.handNo, s.myReady]);
  const tapCard = (i: number) => {
    const p = s.pending;
    if (!choosing || !p) return;
    if (p.kind === 'drop') {
      setPicked(cur => cur.includes(i) ? cur.filter(x => x !== i) : cur.length < p.count ? [...cur, i] : [...cur.slice(1), i]);
    } else if (p.kind === 'drop_pair') {
      const a = i - (i % 2);
      setPicked(cur => cur[0] === a ? [] : [a, a + 1]);
    } else {
      // Arrange: first two taps make pair 1, next two pair 2, the rest is pair 3.
      setPicked(cur => {
        if (cur.includes(i)) return cur.slice(0, cur.indexOf(i));
        return cur.length < 4 ? [...cur, i] : cur;
      });
    }
  };

  // receivedAt is performance.now(); the shared Timer counts in Date.now().
  const deadline = s.turnMsLeft != null
    ? Date.now() - (performance.now() - poker.receivedAt) + Math.min(s.turnMsLeft, s.turnMsTotal) - 1
    : undefined;
  const isHost = s.hostId === s.you;

  return {
    s, send, connected: poker.connected, me, isHost, pokerView,
    gameName: gameNameOf(s.game),
    shownToast, toast: (m: string) => setToast(m),
    settingsOpen, setSettingsOpen,
    onSettings: isHost ? () => setSettingsOpen(true) : undefined,
    talk, picked, setPicked, tapCard, deadline,
    onLeave: () => { if (confirm('Leave the table?')) send({ t: 'leave' }); },
  };
}
