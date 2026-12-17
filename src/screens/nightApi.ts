import type { LastResult, TableView } from '../../shared/types';

/** Fields the server does not send yet. Read defensively so the screens light up when it does. */
export interface LastResultExtras {
  /** Named pot parts for the equation, e.g. Pot + Side pot. */
  pots?: { label: string; amount: number }[];
  /** Ids whose winning hand is the best of the night. */
  bestTonight?: string[];
}

export const lastResultOf = (s: TableView): (LastResult & LastResultExtras) | null => s.lastResult;
export const isNightOver = (s: TableView): boolean => s.phase === 'night_over';
