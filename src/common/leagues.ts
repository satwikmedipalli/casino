// The leagues this phone belongs to. Each one's key is private to this phone: it is how the
// server knows it's you, so there's no account to sign in to.
import { SITE_URL } from '../../shared/app';
import type { LeagueRecap, LeagueView } from '../../shared/types';
import { fmtNet } from '../ui/format';

export interface Membership { code: string; token: string; name: string }

const KEY = 'casino.leagues';

export function myLeagues(): Membership[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(m => m && typeof m.code === 'string' && typeof m.token === 'string') : [];
  } catch { return []; }
}

function saveLeagues(list: Membership[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode: lasts this visit only */ }
}

/** Remember (or rename) a league after creating or joining it. */
export function rememberLeague(m: Membership) {
  saveLeagues([m, ...myLeagues().filter(x => x.code !== m.code)]);
}

export function updateLeagueName(code: string, name: string) {
  const list = myLeagues();
  const m = list.find(x => x.code === code);
  if (m && m.name !== name) { m.name = name; saveLeagues(list); }
}

/** Leave on this phone only: the league keeps your results. */
export function forgetLeague(code: string) {
  saveLeagues(myLeagues().filter(x => x.code !== code));
}

export const membershipFor = (code: string | null | undefined) => (code ? myLeagues().find(m => m.code === code) ?? null : null);

export const cleanLeagueCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);

export const tz = () => new Date().getTimezoneOffset();

/** The season recap as text for the share sheet: standings, highlights, and where to get the app. */
export function recapText(league: Pick<LeagueView, 'name' | 'code'>, r: LeagueRecap, final: boolean): string {
  const lines = [
    `${league.name} · ${r.label}${final ? ' final standings' : ' so far'}`,
    ...r.rows.slice(0, 10).map((x, i) => `${i + 1}. ${x.name} ${fmtNet(x.net).text}${x.trophies ? ` · ${x.trophies} ${x.trophies === 1 ? 'trophy' : 'trophies'}` : ''}`),
  ];
  if (r.champion && final) lines.push(`Champion: ${r.champion.name}`);
  if (r.biggestNight) lines.push(`Biggest night: ${r.biggestNight.name} ${fmtNet(r.biggestNight.net).text}`);
  lines.push('', `Join us on Casino with league code ${league.code}: ${SITE_URL}`);
  return lines.join('\n');
}

export async function shareRecap(text: string, toast: (m: string) => void) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled: copy instead */ } }
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy'); }
}
