// Reads the B1 (lastResult) and B5 (summary) fields off the table view. Until those branches are
// merged the fields are not in TableView, so everything goes through these typed accessors.
// After the merge, swap the casts for the real types from shared/types.ts.
import type { Card, TableView } from '../../shared/types';

export interface WinnerRow { id: string; amount: number; handName?: string; cards?: Card[] }
export interface LastResultView {
  handNo: number;
  game: string;
  winners: WinnerRow[];
  nets: Record<string, number>;
  big: string[];
  foldWin?: boolean;
  /** Optional extras: named pot parts for the equation, and who holds the best hand of the night. */
  pots?: { label: string; amount: number }[];
  bestTonight?: string[];
}
export interface Award { id?: string; name: string; value?: string | number; detail?: string }
export interface NightSummary {
  roomName: string;
  hands: number;
  ms: number;
  ranking: { id: string; name: string; net: number }[];
  transfers: { from: string; to: string; amount: number }[];
  awards: { best: Award | null; hotDice: Award | null; mostHands: Award | null };
}

export const lastResultOf = (s: TableView): LastResultView | null => (s as unknown as { lastResult?: LastResultView | null }).lastResult ?? null;
export const summaryOf = (s: TableView): NightSummary | null => (s as unknown as { summary?: NightSummary | null }).summary ?? null;
export const isNightOver = (s: TableView): boolean => (s.phase as string) === 'night_over';
