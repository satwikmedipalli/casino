import type { ClientMsg, TableView } from '../../../shared/types';
import { CATEGORIES, CATEGORY_ICON, POKER_VARIANTS, gameName, useCustomTarget, usePicker } from '../../common/lobby';
import { Button } from '../../ui/Button';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { Icon } from '../../ui/Icon';
import { Panel } from '../../ui/Panel';
import { Segmented } from '../../ui/Switch';
import { LimitsPrompt } from './LimitsPrompt';
import { Page } from './Page';
import { BaccaratSetup } from './setup/BaccaratSetup';
import { BlackjackSetup } from './setup/BlackjackSetup';
import { CrapsSetup } from './setup/CrapsSetup';
import './picker.css';

export function Picker({ s, send, error }: { s: TableView; send: (m: ClientMsg) => void; error?: string | null }) {
  const pk = usePicker(s, send);
  const { view, setView, bots, setBot, myChips, mine, chooser, deadline, auto, pick, again, againLabel, doAgain, tag } = pk;
  const custom = useCustomTarget(send);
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
          {pk.oneNote && <p className="m2-muted">{pk.oneNote}</p>}
        </Panel>
        {s.confirm ? <LimitsPrompt s={s} send={send} error={error} /> : countdown}
      </Page>
    );
  }

  if (s.confirm) {
    return (
      <Page overlay label="Limits">
        <Panel className="pk-head"><span className="px-label">{gameName(s.confirm.game)}</span><h1>Check the limits</h1></Panel>
        <LimitsPrompt s={s} send={send} error={error} />
      </Page>
    );
  }

  const back = () => setView('tiles');
  const setup = { s, myChips, send, back, error };
  if (view === 'blackjack') return <BlackjackSetup {...setup} botHouse={bots.blackjack} setBotHouse={setBot('blackjack')} />;
  if (view === 'baccarat') return <BaccaratSetup {...setup} botHouse={bots.baccarat} setBotHouse={setBot('baccarat')} />;
  if (view === 'craps') return <CrapsSetup {...setup} botHouse={bots.craps} setBotHouse={setBot('craps')} />;

  if (view === 'custom') {
    return (
      <Page overlay label="Triple 9 Custom" foot={<>
        <Button color="panel" onClick={() => setView('poker')}>Back</Button>
        <Button color="blue" block disabled={!custom.valid} onClick={custom.deal}>Deal</Button>
      </>}>
        <Panel className="pk-head pk-head--setup"><h1 className="px-title">Triple 9 Custom</h1><p className="m2-muted">Pick the number everyone plays for (0 to 999).</p></Panel>
        <Panel>
          <label className="m2-field">
            <span className="px-label">Target number</span>
            <input className="px-inset" inputMode="numeric" maxLength={3} value={custom.target} onChange={e => custom.setTarget(e.target.value)} />
          </label>
          <div className="px-label" style={{ margin: '12px 0 8px' }}>Winner</div>
          <Segmented label="Winner" value={custom.farthest ? 'far' : 'near'} onChange={v => custom.setFarthest(v === 'far')}
            options={[{ value: 'near', label: 'Closest wins' }, { value: 'far', label: 'Farthest wins' }]} />
        </Panel>
        {error && <p className="m2-problem" role="alert">{error}</p>}
      </Page>
    );
  }

  if (view === 'poker') {
    return (
      <Page overlay label="Poker variants" foot={<Button color="panel" block onClick={back}>Back</Button>}>
        <Panel className="pk-head pk-head--setup"><h1 className="px-title">Poker</h1><p className="m2-muted">Pick a way to play.</p></Panel>
        <div className="pk-variants">
          {POKER_VARIANTS.map(g => {
            const tooMany = pk.tooMany(g.maxPlayers);
            const locked = pk.gameLocked(g.id);
            return (
              <button key={g.id} className="pk-variant" disabled={!g.ready || tooMany || locked} onClick={() => pick(g.id)}>
                <strong>{g.name}</strong>
                <span>{!g.ready ? 'Coming soon' : locked ? pk.oneNote : tooMany ? `Needs ${g.maxPlayers} players or fewer` : g.blurb}</span>
              </button>
            );
          })}
        </div>
        {countdown}
      </Page>
    );
  }

  return (
    <Page overlay label="Pick the game">
      <Panel className="pk-head">
        <span className="px-label">{s.practice ? 'Practice' : "It's your deal"}</span>
        <h1>Pick the game</h1>
        {pk.oneNote && <p className="m2-muted">{pk.oneNote}</p>}
      </Panel>
      <div className="pk-grid">
        {CATEGORIES.map(c => (
          <button key={c.id} className={`pk-tile pk-tile--${c.id}${pk.catLocked(c.id) ? ' pk-tile--locked' : ''}`} disabled={pk.catLocked(c.id)} onClick={() => pk.openCategory(c.id)}>
            <span className="pk-art" aria-hidden="true"><Icon name={CATEGORY_ICON[c.id]} scale={3} /></span>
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
          <p>{pk.autoName} starts by itself in <Timer deadline={deadline} /></p>
        </div>
      )}
    </Page>
  );
}
