// Leagues: your crew's season. Create or join one, then see this month's standings, last month's
// recap (shareable), the trophy case and recent nights. Opens from the front page; same screen in the app.
import { useEffect, useState } from 'react';
import type { LeagueRecap, LeagueRow, LeagueView } from '../../../shared/types';
import type { Poker } from '../../net';
import { cleanLeagueCode, forgetLeague, myLeagues, recapText, shareRecap, tz, type Membership } from '../../common/leagues';
import { readName, saveName } from '../../common/lobby';
import { fmtNet } from '../../ui/format';
import { Button } from '../../ui/Button';
import { Block, LobbyModal } from './lobbyKit';
import '../leagues.css';

const dateOf = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function WebLeagues({ poker, onClose, toast, name }: { poker: Poker; onClose: () => void; toast: (m: string) => void; name?: string }) {
  const [mine, setMine] = useState<Membership[]>(myLeagues);
  const [open, setOpen] = useState<string | null>(() => myLeagues()[0]?.code ?? null);
  // The name typed on the front page, if any, else the one saved last time.
  const [you, setYou] = useState(() => name?.trim() || readName());
  const [newName, setNewName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  // A league answer (or an error) ends whatever we were waiting for. Create/join opens the new league.
  useEffect(() => {
    setBusy(false);
    const list = myLeagues();
    setMine(list);
    if (poker.league && list.some(m => m.code === poker.league!.code)) setOpen(poker.league.code);
  }, [poker.leagueAt]);
  useEffect(() => { if (poker.error) setBusy(false); }, [poker.error]);

  // Opening a league asks for fresh standings.
  useEffect(() => {
    const m = mine.find(x => x.code === open);
    if (m && poker.connected) poker.send({ t: 'league_get', code: m.code, token: m.token, tz: tz() });
  }, [open, poker.connected]);

  const nameOk = you.trim().length > 0;
  const create = () => {
    if (!nameOk || !newName.trim()) return;
    saveName(you.trim());
    setBusy(true);
    poker.send({ t: 'league_create', name: newName.trim(), you: you.trim(), tz: tz() });
    setNewName('');
  };
  const join = () => {
    if (!nameOk || code.length !== 6) return;
    saveName(you.trim());
    setBusy(true);
    poker.send({ t: 'league_join', code, you: you.trim(), tz: tz() });
    setCode('');
  };
  const view = poker.league && poker.league.code === open ? poker.league : null;

  return (
    <LobbyModal title="Leagues" sub="Your crew's season: standings, trophies and bragging rights. Play chips only."
      onClose={onClose} label="Leagues" foot={<Button color="panel" onClick={onClose}>Close</Button>}>
      <div className="wl-cols wl-cols--2 lg-cols">
        <Block title="Your leagues">
          {mine.length > 0 ? (
            <ul className="lg-mine">
              {mine.map(m => (
                <li key={m.code}>
                  <button type="button" className={`wl-option ${m.code === open ? 'on' : ''}`} aria-pressed={m.code === open} onClick={() => setOpen(m.code)}>
                    <span className="lg-mine-name">{m.name}</span><span className="lg-mine-code">{m.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="wl-note">No leagues on this phone yet. Start one for your group, or join with a friend's code.</p>}

          <label className="wl-field">
            <span className="px-label">Your name in the league</span>
            <input className="px-inset" value={you} maxLength={14} autoComplete="nickname" placeholder="What your crew calls you" onChange={e => setYou(e.target.value)} />
          </label>
          <div className="lg-form">
            <input className="px-inset" aria-label="New league name" value={newName} maxLength={24} placeholder="League name, e.g. Friday Club"
              onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') create(); }} />
            <Button color="blue" disabled={busy || !nameOk || !newName.trim()} onClick={create}>Start</Button>
          </div>
          <div className="lg-form">
            <input className="px-inset lg-code" aria-label="League code" value={code} maxLength={6} placeholder="CODE" autoCapitalize="characters" autoComplete="off"
              onChange={e => setCode(cleanLeagueCode(e.target.value))} onKeyDown={e => { if (e.key === 'Enter') join(); }} />
            <Button color="orange" disabled={busy || !nameOk || code.length !== 6} onClick={join}>Join</Button>
          </div>
          <p className="wl-note">Your spot in a league lives on this phone. There's no account to sign in to.</p>
        </Block>

        <Block title={view ? view.name : 'Standings'}>
          {!open ? <p className="wl-note">Pick or start a league to see its standings.</p>
            : !view ? <p className="wl-note" role="status">Loading the standings…</p>
            : <LeagueDetail view={view} toast={toast} onForget={() => {
                if (!confirm(`Leave ${view.name} on this phone? Your results stay in the league.`)) return;
                forgetLeague(view.code);
                const list = myLeagues();
                setMine(list);
                setOpen(list[0]?.code ?? null);
              }} />}
        </Block>
      </div>
    </LobbyModal>
  );
}

function LeagueDetail({ view, toast, onForget }: { view: LeagueView; toast: (m: string) => void; onForget: () => void }) {
  const invite = `Join my league ${view.name} on Casino: open the app, tap Leagues, and enter code ${view.code}`;
  return (
    <div className="lg-detail">
      <div className="lg-code-row">
        <span className="px-label">Code</span>
        <span className="lg-tiles" aria-label={`League code ${view.code.split('').join(' ')}`}>{view.code.split('').map((c, i) => <span key={i} className="wp-tile">{c}</span>)}</span>
        <Button size="sm" color="orange" onClick={() => shareRecap(invite, toast)}>Invite</Button>
      </div>

      <Season title={`${view.season.label} so far`} r={view.season} you={view.you} empty="No league nights this month yet. Pick this league in a party's lobby before the first hand." />
      <Button size="sm" color="panel" disabled={!view.season.rows.length} onClick={() => shareRecap(recapText(view, view.season, false), toast)}>Share standings</Button>

      {view.lastSeason && <RecapCard view={view} r={view.lastSeason} toast={toast} />}

      {view.trophyCase.length > 0 && (
        <section className="lg-section" aria-label="Trophy case">
          <h4 className="px-label">Trophy case · all time</h4>
          <ul className="lg-trophies">
            {view.trophyCase.map(t => <li key={t.name}><span className="lg-cup" aria-hidden="true" />{t.name}<b className="px-num">×{t.count}</b></li>)}
          </ul>
        </section>
      )}

      {view.nights.length > 0 && (
        <section className="lg-section" aria-label="Recent nights">
          <h4 className="px-label">Recent nights</h4>
          <ul className="lg-nights">
            {view.nights.slice(0, 6).map(n => (
              <li key={n.id}>
                <span className="lg-night-head">{dateOf(n.at)} · {n.roomName}{n.tournament ? ' · Tournament' : ''}</span>
                <span className="lg-night-line">
                  {n.tournament
                    ? `${n.results.find(r => r.place === 1)?.name ?? 'No winner'} ${n.results.some(r => r.place === 1) ? 'won the trophy' : '(ended early)'}`
                    : n.results.slice(0, 3).map(r => `${r.name} ${fmtNet(r.net).text}`).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" className="lg-forget" onClick={onForget}>Leave this league on this phone</button>
    </div>
  );
}

function Season({ title, r, you, empty }: { title: string; r: LeagueRecap; you: string; empty: string }) {
  if (!r.rows.length) return <section className="lg-section"><h4 className="px-label">{title}</h4><p className="wl-note">{empty}</p></section>;
  return (
    <section className="lg-section" aria-label={title}>
      <h4 className="px-label">{title}</h4>
      <table className="lg-table">
        <thead><tr><th>#</th><th>Name</th><th title="Nights played">Nights</th><th title="Cash nights won">Wins</th><th title="Tournaments won">Cups</th><th>Net</th></tr></thead>
        <tbody>
          {r.rows.map((x: LeagueRow, i) => {
            const n = fmtNet(x.net);
            return (
              <tr key={x.memberId} className={x.memberId === you ? 'lg-you' : ''}>
                <td>{i + 1}</td>
                <td className="lg-name">{x.name}{x.memberId === you ? ' (you)' : ''}</td>
                <td>{x.nights}</td>
                <td>{x.wins}</td>
                <td>{x.trophies || ''}</td>
                <td className={`px-num ${n.cls}`}>{n.text}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Last month, as a card to screenshot or share: the champion up top, then the highlights. */
function RecapCard({ view, r, toast }: { view: LeagueView; r: LeagueRecap; toast: (m: string) => void }) {
  return (
    <section className="lg-recap px-panel" aria-label={`${r.label} recap`}>
      <span className="px-label">{r.label} · season recap</span>
      <div className="lg-champ">
        <span className="lg-cup lg-cup--big" aria-hidden="true" />
        <div>
          <span className="px-label">Champion</span>
          <b className="lg-champ-name">{r.champion ? r.champion.name : 'Nobody came out ahead'}</b>
          {r.champion && <span className={`px-num ${fmtNet(r.champion.net).cls}`}>{fmtNet(r.champion.net).text}</span>}
        </div>
      </div>
      <dl className="lg-high">
        {r.biggestNight && <div><dt>Biggest night</dt><dd>{r.biggestNight.name} {fmtNet(r.biggestNight.net).text}</dd></div>}
        {r.mostNights && <div><dt>Most nights</dt><dd>{r.mostNights.name} · {r.mostNights.nights}</dd></div>}
        {r.trophies[0] && <div><dt>Tournament wins</dt><dd>{r.trophies.map(t => `${t.name} ×${t.count}`).join(', ')}</dd></div>}
      </dl>
      <ol className="lg-recap-rows">
        {r.rows.slice(0, 5).map((x, i) => <li key={x.memberId}><span>{i + 1}. {x.name}</span><span className={`px-num ${fmtNet(x.net).cls}`}>{fmtNet(x.net).text}</span></li>)}
      </ol>
      <div className="lg-recap-foot">
        <span className="lg-brand">CASINO · {view.name}</span>
        <Button size="sm" color="orange" onClick={() => shareRecap(recapText(view, r, true), toast)}>Share recap</Button>
      </div>
    </section>
  );
}
