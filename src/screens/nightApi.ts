import type { LastResult, TableView } from '../../shared/types';

export const lastResultOf = (s: TableView): LastResult | null => s.lastResult;
export const isNightOver = (s: TableView): boolean => s.phase === 'night_over';
