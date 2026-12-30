import { HOUSE_NAME } from '../../shared/types';
import type { ClientMsg, NightRank, NightSummary, TableView } from '../../shared/types';
import { fmtNet } from '../ui/format';
import { isNightOver } from './nightApi';

/** "1h 05m" / "42m" for the night summary. */
export const duration = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};

/** Shown with the house line. */
export const HOUSE_NOTE = 'Unlimited play chips';
/** "incl. +1.65 from the house": how much of a net came from no-dealer rounds, or '' when nothing. */
export const houseShare = (r: NightRank) => (r.vsHouse ? `incl. ${fmtNet(r.vsHouse).text} vs the house` : '');

/** The plain-text results the Share button sends or copies. */
export function shareText(sm: NightSummary): string {
  if (sm.tournament) {
    return [
      `${sm.roomName} · tournament · ${sm.hands} ${sm.hands === 1 ? 'hand' : 'hands'} · ${duration(sm.ms)}`,
      sm.tournament.winner ? `Winner: ${sm.tournament.winner.name}` : 'Ended early, no winner',
      ...sm.tournament.places.map(p => `${p.place}. ${p.name}`),
    ].join('\n');
  }
  return [
    `${sm.roomName} · ${sm.hands} ${sm.hands === 1 ? 'hand' : 'hands'} · ${duration(sm.ms)}`,
    'Final chip standings',
    ...sm.ranking.map((r, i) => `${i + 1}. ${r.name} ${fmtNet(r.net).text}${r.vsHouse ? ` (${houseShare(r)})` : ''}`),
    ...(sm.house ? [`${HOUSE_NAME} ${fmtNet(sm.house.net).text}`] : []),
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
