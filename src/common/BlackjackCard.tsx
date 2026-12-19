// One Blackjack card on the table, for the web and phone screens: it slides in, lies face down while it is
// the card in play, peels if it is yours, and turns over slowly when the server says so.
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { BJTurnView, Card } from '../../shared/types';
import { CardBack, CardView } from '../ui/Card';
import { PeelCard } from '../ui/PeelCard';
import './blackjackCard.css';

const PEEL_MIN = 104; // a card you peel is at least this wide, whatever size the hand is drawn at

export function BlackjackCard({ card, width, ring, seed, style, turn, onTurn, label, side = 'mid' }: {
  card: Card | null; width: number; ring?: boolean; seed: string; style?: CSSProperties;
  /** Set only on the card in play. */
  turn?: BJTurnView | null;
  onTurn: (n: number) => void;
  label: string;
  /** Which way the larger peel card grows from the card's place in the hand. */
  side?: 'mid' | 'down';
}) {
  const [peeled, setPeeled] = useState<{ n: number; card: Card } | null>(null);
  const w = Math.round(width);
  const box = { width: w, height: Math.round(w * 1.4), ...style };
  const own = turn && (turn.card ?? (peeled?.n === turn.n ? peeled.card : null));
  // Yours to peel: it stays on your screen, open, while the table sees it turn.
  if (turn && own && (!turn.turning || peeled?.n === turn.n)) {
    const pw = Math.max(w, PEEL_MIN);
    return (
      <span className={`bjc bjc--peel bjc--${side}`} style={box}>
        <span className="bjc-peel">
          <PeelCard key={turn.n} card={own} width={pw} label={label} revealed={peeled?.n === turn.n}
            onReveal={() => { setPeeled({ n: turn.n, card: own }); onTurn(turn.n); }} />
        </span>
      </span>
    );
  }
  if (turn?.turning && card) {
    return (
      <span className="bjc bjc--turning" style={{ ...box, '--turn': `${turn.ms}ms` } as CSSProperties}>
        <span className="bjc-turner">
          <CardBack width={w} ring={ring} />
          <span className="bjc-front"><CardView card={card} width={w} ring={ring} tilt={false} /></span>
        </span>
      </span>
    );
  }
  return (
    <span className={`bjc ${turn ? 'bjc--wait' : ''} ${turn?.big ? 'bjc--big' : ''}`} style={box}>
      <CardView card={card} width={w} ring={ring} seed={seed} />
    </span>
  );
}
