/**
 * Chip buttons for the house games: the table min, then 2x, 5x and 10x of it,
 * each capped at the table max and at the chips you hold. Returns whole cents,
 * ascending, no duplicates, nothing below the min (empty when you can't cover it).
 */
export function chipSizes(min: number, max: number, chips: number): number[] {
  if (!(min > 0) || chips < min) return [];
  const cap = Math.min(max, chips);
  const out: number[] = [];
  for (const m of [1, 2, 5, 10]) {
    const v = Math.min(min * m, cap);
    if (v >= min && !out.includes(v)) out.push(v);
  }
  return out;
}
