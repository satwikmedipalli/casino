import { HOUSE_NAME, fmt } from '../../shared/types';
import type { ClientMsg, NightRank, NightSummary, TableView } from '../../shared/types';
import { fmtNet } from '../ui/format';
import { isNightOver } from './nightApi';

/** "1h 05m" / "42m" for the night summary. */
export const duration = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};

/** Shown with the house line: its chips are not part of the transfers. */
export const HOUSE_NOTE = 'Unlimited bank. Nobody pays it back.';
/** "incl. +1.65 from the house": how much of a net isn't in the transfers, or '' when nothing. */
export const houseShare = (r: NightRank) => (r.vsHouse ? `incl. ${fmtNet(r.vsHouse).text} vs the house` : '');

/** The plain-text results the Share button sends or copies. */
export function shareText(sm: NightSummary): string {
  return [
    `${sm.roomName} · ${sm.hands} ${sm.hands === 1 ? 'hand' : 'hands'} · ${duration(sm.ms)}`,
    ...sm.ranking.map((r, i) => `${i + 1}. ${r.name} ${fmtNet(r.net).text}${r.vsHouse ? ` (${houseShare(r)})` : ''}`),
    ...(sm.house ? [`${HOUSE_NAME} ${fmtNet(sm.house.net).text} (not settled)`] : []),
    ...(sm.transfers.length ? [sm.house ? 'Settle up between players:' : 'Settle up:', ...sm.transfers.map(t => `${t.fromName} → ${t.toName} ${fmt(t.amount)}`)] : []),
  ].join('\n');
}

/** Share with the system sheet when there is one, else copy. */
export async function shareNight(sm: NightSummary, toast: (m: string) => void) {
  const text = shareText(sm);
  if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled: fall through to copy */ } }
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy'); }
}

/** End the night for everyone, after the same confirm the table menu always used. */
export function endNight(send: (m: ClientMsg) => void) {
  if (confirm('End the night for everyone?')) send({ t: 'end_night', tz: new Date().getTimezoneOffset() });
}

/** End night is for a real party only: not in practice, not in the lobby, not twice. */
export const canEndNight = (s: TableView) => s.hostId === s.you && !s.practice && s.phase !== 'lobby' && !isNightOver(s);
