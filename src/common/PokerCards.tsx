// Cards that arrive face down and turn over: the board, hands turning over at showdown, and your own hole cards.
// Shared by the web and phone poker tables. The server decides when; this only draws it.
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Card, SeatView, TableView } from '../../shared/types';
import { CardBack, CardView, cardTilt } from '../ui/Card';
import { PeelCard } from '../ui/PeelCard';
import { sfx } from '../sound';
import './pokerCards.css';

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** One card that stays mounted from face down (null) to face up, and turns over in `turnMs`. */
export function TurnCard({ card, width, wild, seed, turnMs = 450, slow = 0, className = '' }: {
  card: Card | null; width: number; wild?: boolean; seed?: string; turnMs?: number; slow?: 0 | 1 | 2 | 3; className?: string;
}) {
  const w = Math.max(14, Math.round(width));
  const style: Vars = { '--w': `${w}px`, '--h': `${Math.round(w * 1.4)}px`, '--turn': `${turnMs}ms`, rotate: seed ? `${cardTilt(seed)}deg` : undefined };
  return (
    <div className={`pkc-card ${card ? '' : `pkc-card--down pkc-slow-${slow}`} ${className}`} style={style}>
      <div className={`px-flip pkc-flip ${card ? 'up' : ''}`}>
        <div className="px-flip-inner">
          <CardBack width={w} />
          <div className="px-flip-front">{card && <CardView card={card} width={w} wild={wild} tilt={false} />}</div>
        </div>
      </div>
    </div>
  );
}

/** Slot i of a board: a turned card, the face-down card waiting to turn, or an empty outline. */
export function BoardSlot({ s, board, i, width, wild, emptyClass }: {
  s: TableView; board: 0 | 1; i: number; width: number; wild: (c: Card) => boolean; emptyClass: string;
}) {
  const cards = board ? s.board2 : s.board;
  const d = s.dealing?.kind === 'board' ? s.dealing : null;
  const card = cards[i] ?? null;
  if (!card && !(d && d.down === board && i === cards.length)) {
    return <div className={emptyClass} style={{ width, height: Math.round(width * 1.4) }} aria-hidden="true" />;
  }
  return <TurnCard key={s.handNo} card={card} width={width} wild={!!card && wild(card)} seed={`${s.handNo}${board}${i}`} turnMs={d?.turnMs} slow={d?.slow} />;
}

/** How many hole cards a seat's row should leave room for (the deal fills it one by one). */
export const holeSlots = (s: TableView, x?: SeatView): number =>
  !x || !x.inHand ? 0 : s.dealing?.kind === 'hole' && !x.folded ? Math.max(s.dealing.cards, x.cards.length) : x.cards.length;

export interface Opened {
  is: (c: Card) => boolean;
  /** Every card you hold is open (and no more are on the way). */
  all: boolean;
  open: (c: Card) => void;
  openAll: () => void;
}

const KEY = 'casino-opened';
interface Saved { hand: string; cards: Card[]; all: boolean }
const load = (hand: string): Saved => {
  try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; if (v?.hand === hand) return v; } catch { /* private mode */ }
  return { hand, cards: [], all: false };
};

/** Which of your own cards you have turned over this hand. They stay open, through a reload too. */
export function useOpened(s: TableView, me?: SeatView): Opened {
  const hand = `${s.code}-${s.you}-${s.handNo}`;
  const [state, setState] = useState<Saved>(() => load(hand));
  const cur = state.hand === hand ? state : load(hand);
  useEffect(() => {
    if (state.hand === hand && (state.cards.length || state.all)) { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ } }
  }, [state, hand]);
  // Once the table can see them, so can you.
  const up = cur.all || !!me?.shown;
  const is = (c: Card) => up || cur.cards.includes(c);
  const set = (f: (v: Saved) => Saved) => setState(v => f(v.hand === hand ? v : load(hand)));
  return {
    is,
    all: s.dealing?.kind !== 'hole' && !!me && me.cards.every(c => !!c && is(c)),
    open: c => set(v => ({ ...v, cards: v.cards.includes(c) ? v.cards : [...v.cards, c] })),
    openAll: () => { sfx.flip(me?.cards.length ?? 1); set(v => ({ ...v, all: true })); },
  };
}

/**
 * One of your own cards. Face down: drag a corner, swipe or tap to peel it open. Open: a button when there
 * is something to pick (drop, pair up, swap), otherwise just the card.
 */
export function OwnCard({ card, i, opened, width, wild, className, onPick, pressed, label, children }: {
  card: Card | null | undefined; i: number; opened: Opened; width: number; wild?: boolean; className: string;
  onPick?: () => void; pressed?: boolean; label?: string; children?: ReactNode;
}) {
  if (!card) return <div className={`${className} pkc-own`}><div className="pkc-empty" style={{ width, height: Math.round(width * 1.4) }} aria-hidden="true" /></div>;
  const open = opened.is(card);
  // The same PeelCard stays mounted from face down to face up, so it turns over however it is opened;
  // once it lies flat it settles into the same big-rank face as the board.
  return (
    <div className={`${className} ${open && onPick ? '' : 'pkc-own'} pkc-mine`}>
      <div className="pkc-tilt" style={{ rotate: open ? `${cardTilt(card)}deg` : undefined }}>
        <PeelCard card={card} width={width} revealed={open} onReveal={() => opened.open(card)} label={`Your card ${i + 1}`} />
        {open && <div className="pkc-face pkc-late"><CardView card={card} width={width} wild={wild} ring tilt={false} /></div>}
      </div>
      {open && onPick && <button type="button" className="pkc-hit" aria-label={label} aria-pressed={pressed} onClick={onPick} />}
      {open && children}
    </div>
  );
}
