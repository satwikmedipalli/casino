// The party lobby's league + tournament block. Host: pick the league and switch the tournament on.
// Everyone: see what tonight counts for, and join the league from here if you're not in it yet.
import { useState } from 'react';
import { TOURNAMENT_LEVEL_MINS } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';
import type { Poker } from '../../net';
import { membershipFor, myLeagues, tz } from '../../common/leagues';
import { Button } from '../../ui/Button';
import { Segmented, Switch } from '../../ui/Switch';
import '../leagues.css';

export function LeagueLobby({ s, send, poker }: { s: TableView; send: (m: ClientMsg) => void; poker: Poker }) {
  const isHost = s.hostId === s.you;
  const t = s.tournament;
  const mine = myLeagues();
  const [joining, setJoining] = useState(false);
  const me = s.seats.find(x => x.id === s.you);
  const member = membershipFor(s.league?.code);

  const pickLeague = (code: string) => {
    if (!code) return send({ t: 'league_table', code: null });
    const m = mine.find(x => x.code === code);
    if (m) send({ t: 'league_table', code: m.code, token: m.token });
  };

  return (
    <div className="lg-lobby" aria-label="League and tournament">
      {isHost ? (
        <>
          <label className="wl-field">
            <span className="px-label">League night</span>
            <select className="px-inset" value={s.league?.code ?? ''} onChange={e => pickLeague(e.target.value)}>
              <option value="">Not a league night</option>
              {mine.map(m => <option key={m.code} value={m.code}>{m.name}</option>)}
            </select>
          </label>
          {!mine.length && <p className="lg-join-note">Start a league from the front page to keep season standings.</p>}
          <Switch label="Tournament" checked={!!t} onChange={on => send({ t: 'tournament', on, levelMins: t?.levelMins })} />
          {t && (
            <>
              <Segmented label="Blinds go up every" value={t.levelMins} onChange={m => send({ t: 'tournament', on: true, levelMins: m })}
                options={TOURNAMENT_LEVEL_MINS.map(m => ({ value: m, label: `${m} min` }))} />
              <p className="lg-join-note">Poker only, no rebuys. Last one with chips wins{s.league ? ` the ${s.league.name} trophy` : ''}.</p>
            </>
          )}
        </>
      ) : null}

      {s.league && (
        s.league.linked
          ? <p className="lg-join-note">Tonight counts for <b>{s.league.name}</b> · {s.league.members} {s.league.members === 1 ? 'member' : 'members'} here</p>
          : member
            ? <p className="lg-join-note" role="status">Adding you to {s.league.name}'s night…</p>
            : (
              <>
                <p className="lg-join-note">Tonight counts for <b>{s.league.name}</b>. Join to get on the standings.</p>
                <Button size="sm" color="purple" disabled={joining || !me} onClick={() => {
                  setJoining(true);
                  poker.send({ t: 'league_join', code: s.league!.code, you: me!.name, tz: tz() });
                  setTimeout(() => setJoining(false), 4000);
                }}>Join {s.league.name}</Button>
              </>
            )
      )}
    </div>
  );
}
