import { useMemo, useState } from 'react';
import { CATEGORIES, GAMES, categoryOf } from '../../shared/types';
import type { ClientMsg, GameCategory, GameId, TableView } from '../../shared/types';
import { Button } from '../ui/Button';
import { CountdownBar, Timer } from '../ui/Countdown';
import { Icon, type IconName } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Segmented } from '../ui/Switch';
import { LimitsPrompt } from './LimitsPrompt';
import { Page } from './Page';
import { BaccaratSetup } from './setup/BaccaratSetup';
import { BlackjackSetup } from './setup/BlackjackSetup';
import { CrapsSetup } from './setup/CrapsSetup';
import './picker.css';

type House = 'blackjack' | 'baccarat' | 'craps';
const ICON: Record<GameCategory, IconName> = { poker: 'spade', blackjack: 'cards', baccarat: 'diamond', craps: 'dice' };
const ROLE: Record<House, string> = { blackjack: 'bank', baccarat: 'house', craps: 'house' };
const name = (id: GameId) => GAMES.find(g => g.id === id)?.name ?? id;

export function Picker({ s, send, error }: { s: TableView; send: (m: ClientMsg) => void; error?: string | null }) {
  const [view, setView] = useState<'tiles' | 'poker' | 'custom' | House>('tiles');
  const [bots, setBots] = useState<Record<House, boolean>>(() => ({ blackjack: !!s.limits.house.blackjack?.botHouse, baccarat: !!s.limits.house.baccarat?.botHouse, craps: !!s.limits.house.craps?.botHouse }));
  const [target, setTarget] = useState('500');
  const [farthest, setFarthest] = useState(false);
  const seated = s.seats.filter(x => x.chips > 0).length;
  const myChips = s.seats.find(x => x.id === s.you)?.chips ?? 0;
  const mine = s.chooserId === s.you;
  const chooser = s.seats.find(x => x.id === s.chooserId)?.name ?? 'Someone';
  // Server times are relative (turnMsLeft) or absolute; either way this ends up as a clock time.
  const deadline = useMemo(() => Date.now() + (s.turnMsLeft ?? 0), [s.turnMsLeft]);
  const auto = !s.practice && s.turnMsLeft != null;
  const countdown = auto && (
    <div className="pk-auto">
      <div className="pk-timer"><CountdownBar deadline={deadline} total={s.turnMsTotal || 30000} /><Timer deadline={deadline} /></div>
    </div>
  );

  // Someone else is choosing.
  if (!mine) {
    return (
      <Page overlay label="Picking the game">
        <Panel className="pk-head">
          <span className="px-label">Next up</span>
          <h1>{chooser} is picking the game</h1>
        </Panel>
        {s.confirm ? <LimitsPrompt s={s} send={send} error={error} /> : countdown}
      </Page>
    );
  }

  if (s.confirm) {
    return (
      <Page overlay label="Limits">
        <Panel className="pk-head"><span className="px-label">{name(s.confirm.game)}</span><h1>Check the limits</h1></Panel>
        <LimitsPrompt s={s} send={send} error={error} />
      </Page>
    );
  }

  const back = () => setView('tiles');
  const setup = { s, myChips, send, back, error };
  if (view === 'blackjack') return <BlackjackSetup {...setup} botHouse={bots.blackjack} setBotHouse={v => setBots(b => ({ ...b, blackjack: v }))} />;
  if (view === 'baccarat') return <BaccaratSetup {...setup} botHouse={bots.baccarat} setBotHouse={v => setBots(b => ({ ...b, baccarat: v }))} />;
  if (view === 'craps') return <CrapsSetup {...setup} botHouse={bots.craps} setBotHouse={v => setBots(b => ({ ...b, craps: v }))} />;

  const value = Number(target);
  const valid = target.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 999;
  if (view === 'custom') {
    return (
      <Page overlay label="Triple 9 Custom">
        <Panel className="pk-head pk-head--setup"><h1 className="px-title">Triple 9 Custom</h1><p className="m2-muted">Pick the number everyone plays for (0 to 999).</p></Panel>
        <Panel>
          <label className="m2-field">
            <span className="px-label">Target number</span>
            <input className="px-inset" inputMode="numeric" maxLength={3} value={target} onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
          </label>
          <div className="px-label" style={{ margin: '12px 0 8px' }}>Winner</div>
          <Segmented label="Winner" value={farthest ? 'far' : 'near'} onChange={v => setFarthest(v === 'far')}
            options={[{ value: 'near', label: 'Closest wins' }, { value: 'far', label: 'Farthest wins' }]} />
        </Panel>
        {error && <p className="m2-problem" role="alert">{error}</p>}
        <div className="m2-row">
          <Button color="panel" onClick={() => setView('poker')}>Back</Button>
          <Button color="blue" block disabled={!valid} onClick={() => send({ t: 'choose', game: 'triple9_custom', target: value, farthest })}>Deal</Button>
        </div>
      </Page>
    );
  }

  const pick = (id: GameId) => {
    if (id === 'triple9_custom') return setView('custom');
    const cat = categoryOf(id);
    // Stored limits mean the server asks Keep or Change. In practice the setup sheet also carries the house choice, so it always opens.
    if (cat !== 'poker' && (s.practice || !s.limits.house[cat as House])) return setView(cat as House);
    send({ t: 'choose', game: id });
  };
  const again = s.lastPick;
  const againLabel = again ? `${name(again.game)}${again.target != null ? ` · ${again.farthest ? 'farthest from' : 'closest to'} ${again.target}` : ''}` : '';
  const doAgain = () => again && send({ t: 'choose', game: again.game, ...(again.target != null ? { target: again.target, farthest: !!again.farthest } : {}) });

  if (view === 'poker') {
    return (
      <Page overlay label="Poker variants">
        <Panel className="pk-head pk-head--setup"><h1 className="px-title">Poker</h1><p className="m2-muted">Pick a way to play.</p></Panel>
        <div className="pk-variants">
          {GAMES.filter(g => categoryOf(g.id) === 'poker').map(g => {
            const tooMany = seated > g.maxPlayers;
            return (
              <button key={g.id} className="pk-variant" disabled={!g.ready || tooMany} onClick={() => pick(g.id)}>
                <strong>{g.name}</strong>
                <span>{!g.ready ? 'Coming soon' : tooMany ? `Needs ${g.maxPlayers} players or fewer` : g.blurb}</span>
              </button>
            );
          })}
        </div>
        <Button color="panel" onClick={back}>Back</Button>
        {countdown}
      </Page>
    );
  }

  const tag = (c: GameCategory) => c === 'poker' ? '10 ways to play'
    : s.practice ? (bots[c as House] ? `${ROLE[c as House]}: a bot` : `${ROLE[c as House]}: you`) : `you are the ${ROLE[c as House]}`;
  return (
    <Page overlay label="Pick the game">
      <Panel className="pk-head">
        <span className="px-label">{s.practice ? 'Practice' : "It's your deal"}</span>
        <h1>Pick the game</h1>
      </Panel>
      <div className="pk-grid">
        {CATEGORIES.map(c => (
          <button key={c.id} className={`pk-tile pk-tile--${c.id}`} onClick={() => (c.id === 'poker' ? setView('poker') : pick(c.id))}>
            <span className="pk-art" aria-hidden="true"><Icon name={ICON[c.id]} scale={3} /></span>
            <strong>{c.name}</strong>
            <span className="pk-line">{c.blurb}</span>
            <span className="pk-tag">{tag(c.id)}</span>
          </button>
        ))}
      </div>
      {again && <Button color="purple" block onClick={doAgain}>Same again: {againLabel}</Button>}
      {countdown && (
        <div className="pk-auto">
          {countdown}
          <p>Hold'em starts by itself in <Timer deadline={deadline} /></p>
        </div>
      )}
    </Page>
  );
}
