import { fmt } from '../../shared/types';

export type NetClass = 'px-gain' | 'px-loss' | 'px-even';

/** A signed amount for results: "+1.20" (gain), "−0.60" (loss, true minus sign) or "0.00". */
export function fmtNet(cents: number): { text: string; cls: NetClass } {
  if (cents > 0) return { text: `+${fmt(cents)}`, cls: 'px-gain' };
  if (cents < 0) return { text: `\u2212${fmt(-cents)}`, cls: 'px-loss' };
  return { text: fmt(0), cls: 'px-even' };
}
