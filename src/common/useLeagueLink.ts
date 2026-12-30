import { useEffect, useRef } from 'react';
import type { Poker } from '../net';
import { membershipFor } from './leagues';

/**
 * At a league table, count this phone in the league night automatically when it holds that league's key.
 * Asks once per table and league (again after a reconnect, or right after joining the league).
 */
export function useLeagueLink(poker: Poker) {
  const s = poker.state;
  const asked = useRef('');
  const code = s?.league?.code ?? null;
  const linked = !!s?.league?.linked;
  useEffect(() => {
    if (!s || !code || linked || !poker.connected) return;
    const m = membershipFor(code);
    if (!m) return;
    const key = `${s.code}:${code}:${m.token.slice(0, 6)}:${poker.leagueAt}`;
    if (asked.current === key) return;
    asked.current = key;
    poker.send({ t: 'league_link', code, token: m.token });
  }, [s?.code, code, linked, poker.connected, poker.leagueAt]);
}
