import type { CSSProperties } from 'react';
import { fmt } from '../../shared/types';
import { AvatarTile } from './Avatar';

type Style = CSSProperties & Record<`--${string}`, string | number>;

export type ChipTone = 'cream' | 'blue' | 'red' | 'green' | 'purple';

/** Denomination colour: under 0.40 cream, 0.40 blue, 1 red, 2 green, 5 and up purple. */
export function chipTone(cents: number): ChipTone {
  if (cents >= 500) return 'purple';
  if (cents >= 200) return 'green';
  if (cents >= 100) return 'red';
  if (cents >= 40) return 'blue';
  return 'cream';
}

/** A chip seen from above: denomination colour, ink ring, cream inner ring. */
export function Chip({ cents, size = 24, className = '', label }: { cents: number; size?: number; className?: string; label?: string }) {
  const px = Math.max(12, Math.round(size));
  return (
    <span
      className={`px-chip px-chip--${chipTone(cents)} ${className}`}
      style={{ width: px, height: px, '--ring-w': `${Math.max(2, Math.round(px / 8))}px` } as Style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

const DENOMS = [500, 200, 100, 40, 10];

function discs(amount: number): ChipTone[] {
  const out: ChipTone[] = [];
  let left = amount;
  for (const v of DENOMS) while (left >= v && out.length < 10) { out.push(chipTone(v)); left -= v; }
  if (left > 0 && out.length < 10) out.push('cream');
  return out;
}

/**
 * A stack of chips (side view) with its amount. Keeps the legacy `stack / discs / amt`
 * class names so the existing table layout still positions it.
 */
export function ChipStack({ amount, className = '', style, label }: {
  amount: number; className?: string; style?: Style; label?: string;
}) {
  const ds = discs(amount);
  return (
    <div className={`stack px-chipstack ${className}`} style={style}>
      <div className="discs px-discs" style={{ '--n': ds.length } as Style}>
        {ds.map((t, i) => <span key={i} className={`px-disc px-chip--${t}`} style={{ bottom: i * 4 }} />)}
      </div>
      <span className="amt">{label ? `${label} ` : ''}{fmt(amount)}</span>
    </div>
  );
}

/** Who bet what: the player's avatar, a chip in the bet's colour and the amount. */
export function ChipTag({ name, seat, amount, className = '' }: { name: string; seat: number; amount: number; className?: string }) {
  return (
    <span className={`px-chiptag ${className}`} aria-label={`${name} ${fmt(amount)}`}>
      <AvatarTile name={name} seat={seat} size={16} />
      <Chip cents={amount} size={14} />
      <span className="px-num">{fmt(amount)}</span>
    </span>
  );
}
