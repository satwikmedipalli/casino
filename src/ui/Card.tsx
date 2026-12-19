import type { CSSProperties } from 'react';
import type { Card } from '../../shared/types';
import { Icon, SUIT_ICON } from './Icon';

type Style = CSSProperties & Record<`--${string}`, string | number>;

/** Stable tilt in whole degrees, -6..6, seeded from the card string so it never jumps between renders. */
export function cardTilt(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 13) - 6;
}

function geometry(width: number) {
  const w = Math.max(14, Math.round(width));
  return {
    w,
    h: Math.round(w * 1.4),
    ol: w < 40 ? 2 : 3,
    bevel: Math.max(2, Math.round(w * 0.06)),
    suitScale: Math.max(1, Math.round(w / 26)),
  };
}

export interface CardProps {
  card: Card | null;
  width: number;
  className?: string;
  style?: Style;
  /** Wild card (AK47 etc.): yellow star badge. */
  wild?: boolean;
  /** Your own cards: a small lift off the felt. */
  ring?: boolean;
  /** Seeded ±6° tilt (default true). */
  tilt?: boolean;
  /** Seed for the tilt of a face-down card. */
  seed?: string;
}

/** Card face (or back when card is null): cream face, ink ring, edge bevel, big VT323 rank with the suit under it. */
export function CardView({ card, width, className = '', style, wild, ring, tilt = true, seed }: CardProps) {
  const g = geometry(width);
  const deg = tilt ? cardTilt(card ?? seed ?? '') : 0;
  const s: Style = {
    '--w': `${g.w}px`, '--h': `${g.h}px`, '--ol': `${g.ol}px`, '--bev': `${g.bevel}px`,
    ...(deg ? { rotate: `${deg}deg` } : {}),
    ...style,
  };
  if (!card) return <CardBack width={width} className={className} style={s} ring={ring} tilt={false} />;
  const r = card[0];
  const rank = r === 'T' ? '10' : r;
  const red = card[1] === 'h' || card[1] === 'd';
  const suitName = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[card[1]] ?? '';
  return (
    <div
      className={`px-card ${red ? 'px-card--red' : ''} ${ring ? 'px-card--ring' : ''} ${className}`}
      style={s}
      role="img"
      aria-label={`${rank} of ${suitName}${wild ? ', wild' : ''}`}
    >
      <span className="px-card-rank" style={{ fontSize: `${Math.max(14, Math.round(g.w * 0.56))}px` }}>{rank}</span>
      <Icon name={SUIT_ICON[card[1]]} outline={false} scale={g.suitScale} className="px-card-suit" />
      {wild && <Icon name="star" scale={Math.max(1, g.suitScale - 1)} className="px-card-wild" />}
    </div>
  );
}

/** Card back: diagonal red stripes inside a cream border. */
export function CardBack({ width, className = '', style, ring, tilt = false, seed = '' }: {
  width: number; className?: string; style?: Style; ring?: boolean; tilt?: boolean; seed?: string;
}) {
  const g = geometry(width);
  const deg = tilt ? cardTilt(seed) : 0;
  const s: Style = {
    '--w': `${g.w}px`, '--h': `${g.h}px`, '--ol': `${g.ol}px`, '--bev': `${g.bevel}px`,
    '--border': `${Math.max(2, Math.round(g.w * 0.09))}px`, '--stripe': `${Math.max(2, Math.round(g.w * 0.07))}px`,
    ...(deg ? { rotate: `${deg}deg` } : {}),
    ...style,
  };
  return <div className={`px-card px-card--back ${ring ? 'px-card--ring' : ''} ${className}`} style={s} role="img" aria-label="Face-down card" />;
}

/** Tiny untilted card for strips and logs: rank over a 1x suit. */
export function MiniCard({ card, className = '' }: { card: Card | null; className?: string }) {
  if (!card) return <CardBack width={20} className={`px-card--mini ${className}`} />;
  const rank = card[0] === 'T' ? '10' : card[0];
  const red = card[1] === 'h' || card[1] === 'd';
  return (
    <span className={`px-card px-card--mini ${red ? 'px-card--red' : ''} ${className}`} role="img" aria-label={`${rank}${card[1]}`}
      style={{ '--w': '20px', '--h': '28px', '--ol': '2px', '--bev': '2px' } as Style}>
      <span className="px-card-rank">{rank}</span>
      <Icon name={SUIT_ICON[card[1]]} outline={false} scale={1} className="px-card-suit" />
    </span>
  );
}

/** A card that turns over in 3D (your own cards, so you can peek). Instant when reduced motion is on. */
export function FlipCard({ card, up, width, wild, ring }: { card: Card | null; up: boolean; width: number; wild?: boolean; ring?: boolean }) {
  const g = geometry(width);
  const deg = card ? cardTilt(card) : 0;
  return (
    <div className={`px-flip ${up ? 'up' : ''}`} style={{ '--w': `${g.w}px`, '--h': `${g.h}px`, rotate: deg ? `${deg}deg` : undefined } as Style}>
      <div className="px-flip-inner">
        <CardBack width={width} ring={ring} />
        <div className="px-flip-front"><CardView card={card} width={width} wild={wild} ring={ring} tilt={false} /></div>
      </div>
    </div>
  );
}
