// Blackjack cards on the table, for the web and phone screens. BlackjackCard is one card in a hand: it slides
// in, lies face down while it is the card in play, and turns over slowly when the server says so.
// PeelSpot is the large copy of your own card in play, set apart so the hand and its total stay in sight.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { BJTurnView, Card } from '../../shared/types';
import { CardBack, CardView } from '../ui/Card';
import { PeelCard } from '../ui/PeelCard';
import { cardCheck } from './peelFeed';
import './blackjackCard.css';

/** Ends exactly as the landed card will lie (same tilt), so nothing jumps when it lands. */
function Turning({ card, width, ring, seed }: { card: Card; width: number; ring?: boolean; seed?: string }) {
  return (
    <span className="bjc-turner">
      <CardBack width={width} ring={ring} tilt={!!seed} seed={seed} />
      <span className="bjc-front"><CardView card={card} width={width} ring={ring} tilt={!!seed} /></span>
    </span>
  );
}

const boxOf = (w: number, turn?: BJTurnView | null) =>
  ({ width: w, height: Math.round(w * 1.4), ...(turn ? { '--turn': `${turn.ms}ms` } : {}) }) as CSSProperties;

export function BlackjackCard({ card, width, ring, seed, style, turn, you }: {
  card: Card | null; width: number; ring?: boolean; seed: string; style?: CSSProperties;
  /** Set only on the card in play. */
  turn?: BJTurnView | null;
  you: string;
}) {
  const w = Math.round(width);
  const box = { ...boxOf(w, turn), ...style };
  // Already face up when it first shows (a split moved it, or you came back mid-hand): it was dealt before, so it
  // does not slide in again. Fixed for the life of the card.
  const [placed] = useState(() => !turn && !!card);
  const bjc = placed ? 'bjc bjc--placed' : 'bjc';
  // You are holding this one: its place in the hand waits for it.
  if (turn && turn.by === you) return <span className={`${bjc} bjc--held`} style={box} aria-hidden="true" />;
  if (turn?.turning && card) return <span className={`${bjc} bjc--turning`} style={box}><Turning card={card} width={w} ring={ring} seed={seed} /></span>;
  return (
    <span className={`${bjc} ${turn?.big ? 'bjc--big' : ''}`} style={box}>
      <CardView card={card} width={w} ring={ring} seed={seed} />
    </span>
  );
}

/** Your card in play, large. Keep it mounted with key={turn.n} until the card has landed. */
export function PeelSpot({ turn, face, width, onTurn, label, className = '' }: {
  turn: BJTurnView; face: Card | null; width: number; onTurn: (n: number) => void; label: string; className?: string;
}) {
  const [peeled, setPeeled] = useState<Card | null>(null);
  const card = peeled ?? turn.card;
  const opened = useRef(0);
  const [again, setAgain] = useState(0);
  useEffect(() => cardCheck.on(() => {
    if (turn.turning || !opened.current || Date.now() - opened.current < 1000) return;
    opened.current = 0;
    setPeeled(null);
    setAgain(n => n + 1);
  }), [turn.turning]);
  return (
    <span className={`bjc bjc--spot ${turn.turning && !peeled ? 'bjc--turning' : ''} ${className}`} style={boxOf(width, turn)}>
      {turn.turning && !peeled && face
        ? <Turning card={face} width={width} />
        : card && <PeelCard key={again} card={card} width={width} label={label} revealed={!!peeled} onReveal={() => { opened.current = Date.now(); setPeeled(card); onTurn(turn.n); }} />}
    </span>
  );
}
