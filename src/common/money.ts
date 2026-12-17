/** Chip amounts typed as text ("1.50") to whole cents. */
export const toCents = (v: string) => Math.round(parseFloat(v) * 100);
/** True when the text is a positive amount of chips. */
export const okCents = (v: string) => Number.isFinite(toCents(v)) && toCents(v) > 0;

/** Milliseconds from a server value that is either an absolute time or a time left. */
export function deadlineOf(value: number, receivedAt = Date.now()): number {
  return value > 1e12 ? value : receivedAt + value;
}
