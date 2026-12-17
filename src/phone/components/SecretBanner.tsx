import { useEffect, useState } from 'react';
import { fmt } from '../../../shared/types';
import type { SecretHit } from '../../../shared/types';
import type { Poker } from '../../net';
import { Icon } from '../../ui/Icon';
import { useReducedMotion } from '../../ui/motion';
import './SecretBanner.css';

const SHOW_MS = 6000;

/**
 * Reveals a secret bet the moment someone hits it, for everyone at the table:
 * "SECRET BET · Seven-Deuce · Satwik hit it · everyone pays 1.00". Tap to close; it also
 * closes itself. Hits that land together queue up one after another.
 */
export function SecretBanner({ poker, me }: { poker: Poker; me: string }) {
  const [queue, setQueue] = useState<(SecretHit & { key: number })[]>([]);
  const reduced = useReducedMotion();

  useEffect(() => {
    let n = 0;
    return poker.onSecret(hit => setQueue(q => [...q, { ...hit, key: ++n }]));
  }, [poker.onSecret]);

  const hit = queue[0];
  useEffect(() => {
    if (!hit) return;
    const t = setTimeout(() => setQueue(q => q.slice(1)), SHOW_MS);
    return () => clearTimeout(t);
  }, [hit?.key]);

  if (!hit) return null;
  const mine = hit.hitter === me;
  const paid = hit.paid[me] ?? 0;
  const who = hit.payers.length >= 2 ? 'everyone pays' : hit.payers.length === 0 ? 'nobody pays' : hit.payers[0] === me ? 'you pay' : `${hit.payerName ?? 'one player'} pays`;
  return (
    <div className="arcade secret-wrap" role="status" aria-live="assertive">
      <button
        type="button"
        key={hit.key}
        className={`secret-banner ${reduced ? '' : 'secret-banner--pop'}`}
        onClick={() => setQueue(q => q.slice(1))}
        aria-label={`Secret bet ${hit.name}. ${mine ? 'You' : hit.hitterName} hit it. ${who} ${fmt(hit.amount)}. Tap to close.`}
      >
        <span className="secret-tag"><Icon name="star" scale={2} /> SECRET BET</span>
        <span className="secret-name">{hit.name}</span>
        <span className="secret-text">{hit.text}</span>
        <span className="secret-line">
          <b>{mine ? 'You' : hit.hitterName}</b> hit it · {who} <span className="secret-amt">{fmt(hit.amount)}</span>
        </span>
        {mine && <span className="secret-you px-gain">+{fmt(hit.total)}</span>}
        {paid > 0 && <span className="secret-you px-loss">−{fmt(paid)}</span>}
      </button>
    </div>
  );
}
