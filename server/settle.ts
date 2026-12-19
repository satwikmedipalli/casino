/** Settle up: who pays whom at the end of the night. All amounts are integer cents. */
export interface Transfer { from: string; to: string; amount: number }

/**
 * The one place that decides how the house's own win or loss (no-dealer rounds) is shared.
 * It isn't shared: the table's bank is unlimited and nobody pays it or collects from it. Each player's result against the house is taken out, which leaves exactly what
 * they won or lost to each other, and that always sums to zero. The house line is for information only.
 * @param nets each player's net for the night
 * @param vsHouse how much of that net came from the house
 */
export function netsToSettle(nets: Record<string, number>, vsHouse: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(nets).map(([id, n]) => [id, n - (vsHouse[id] ?? 0)]));
}

/**
 * Greedy settle-up: match the biggest loser with the biggest winner, move the smaller of the two
 * amounts, and repeat until everyone is even. Ties are broken by id so the output is stable.
 * Each step zeroes at least one person, so n people need at most n − 1 transfers.
 * Nets are expected to sum to zero (chips are conserved); if they don't, whatever can't be
 * matched is left over rather than invented.
 */
export function settleUp(nets: Record<string, number>): Transfer[] {
  const owe: [string, number][] = [];  // losers: [id, cents owed]
  const due: [string, number][] = [];  // winners: [id, cents due]
  for (const [id, raw] of Object.entries(nets)) {
    const n = Math.trunc(raw);
    if (n < 0) owe.push([id, -n]);
    else if (n > 0) due.push([id, n]);
  }
  const order = (a: [string, number], b: [string, number]) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const out: Transfer[] = [];
  while (owe.length && due.length) {
    owe.sort(order);
    due.sort(order);
    const d = owe[0], c = due[0];
    const amount = Math.min(d[1], c[1]);
    out.push({ from: d[0], to: c[0], amount });
    d[1] -= amount;
    c[1] -= amount;
    if (!d[1]) owe.shift();
    if (!c[1]) due.shift();
  }
  return out;
}
