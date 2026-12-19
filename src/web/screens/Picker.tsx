import type { CSSProperties } from 'react';
// Web dealer's pick: a header band, the four games in one row filling the width, and a footer row.
// Poker opens the 10 variants as a 5x2 grid; house games open the setup modal; stored limits open Keep / Change.
import { CATEGORIES, CATEGORY_ICON, POKER_VARIANTS, VARIANT_DEAL, gameName, useCustomTarget, usePicker, type House } from '../../common/lobby';
import { Button } from '../../ui/Button';
import { CardBack } from '../../ui/Card';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { Icon, iconScaleFor } from '../../ui/Icon';
import { Segmented } from '../../ui/Switch';
import { CLICK } from '../../common/formFactor';
import { WebPage } from '../WebPage';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import { WebLimits } from './Limits';
import { WebSetup } from './Setup';
import { useViewport } from './lobbyKit';

export function WebPicker({ core, poker, overlay, extras }: WebScreenProps) {
  const { s, send } = core;
  const pk = usePicker(s, send);
  const custom = useCustomTarget(send);
  const { w, h } = useViewport();
  const artPx = Math.max(92, Math.min(h * 0.2, w * 0.14));
  const backW = Math.round(Math.max(20, Math.min(48, h * 0.034)));
  const { view, setView, mine } = pk;

  const clock = pk.auto && (
    <div className="wk-clock"><CountdownBar deadline={pk.deadline} total={s.turnMsTotal || 30000} /><Timer deadline={pk.deadline} /></div>
  );
  const top = (
    <>
      <span className="wk-room">{s.roomName}</span>
      <WebHostMenu s={s} send={send} onSettings={core.onSettings} />
      <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
    </>
  );

  // Band text for every state.
  const band = !mine
    ? { label: 'Next up', title: s.confirm ? `${pk.chooser} is setting the limits` : `${pk.chooser} is picking the game` }
    : s.confirm ? { label: gameName(s.confirm.game), title: 'Check the limits' }
    : view === 'poker' ? { label: 'Poker', title: 'Pick a way to play' }
    : view === 'custom' ? { label: 'Triple 9 Custom', title: 'Pick the number everyone plays for' }
    : { label: s.practice ? 'Practice' : "It's your deal", title: 'Pick the game' };

  const tiles = (
    <div className="wk-tiles">
      {CATEGORIES.map(c => {
        const body = <>
          <span className="wk-art" aria-hidden="true"><Icon name={CATEGORY_ICON[c.id]} scale={iconScaleFor(CATEGORY_ICON[c.id], artPx)} /></span>
          <strong className="wk-name">{c.name}</strong>
          <span className="wk-line">{c.blurb}</span>
        </>;
        const locked = pk.catLocked(c.id);
        return mine
          ? <button key={c.id} className={`wk-tile wk-tile--${c.id}${locked ? ' wk-tile--locked' : ''}`} disabled={locked} onClick={() => pk.openCategory(c.id)}>{body}</button>
          : <div key={c.id} className={`wk-tile wk-tile--${c.id} wk-tile--static${locked ? ' wk-tile--locked' : ''}`}>{body}</div>;
      })}
    </div>
  );

  let main = tiles;
  let foot = (
    <>
      {mine && !s.confirm && pk.again && <Button color="purple" onClick={pk.doAgain}>Same again: {pk.againLabel}</Button>}
      <span className="wk-foot-note">
        {pk.oneNote && <>{pk.oneNote} · </>}
        {pk.auto ? <>{pk.autoName} starts by itself in <Timer deadline={pk.deadline} /></> : mine ? `${CLICK} a game to deal it` : 'The game starts as soon as it is picked'}
      </span>
    </>
  );
  if (mine && !s.confirm && view === 'poker') {
    main = (
      <div className="wk-variants">
        {POKER_VARIANTS.map((g, i) => {
          const tooMany = pk.tooMany(g.maxPlayers);
          const locked = pk.gameLocked(g.id);
          const deal = VARIANT_DEAL[g.id];
          return (
            <button key={g.id} className="wk-variant pk-variant" style={{ '--accent': `var(--player-${i % 9})` } as CSSProperties}
              disabled={!g.ready || tooMany || locked} onClick={() => pk.pick(g.id)}>
              {deal && <span className="wk-v-cards" aria-hidden="true">
                {Array.from({ length: deal.hole }, (_, k) => <CardBack key={k} width={backW} />)}
              </span>}
              <strong>{g.name}</strong>
              <span className="wk-v-blurb">{!g.ready ? 'Coming soon' : locked ? pk.oneNote : tooMany ? `Needs ${g.maxPlayers} players or fewer` : g.blurb}</span>
              {deal && <span className="wk-v-meta">{deal.hole} cards{deal.boards > 1 ? ` · ${deal.boards} boards` : ''} · up to {g.maxPlayers} players</span>}
            </button>
          );
        })}
      </div>
    );
    foot = <><Button color="panel" onClick={() => setView('tiles')}>Back</Button>{pk.auto && <span className="wk-foot-note">{pk.autoName} starts by itself in <Timer deadline={pk.deadline} /></span>}</>;
  }
  if (mine && !s.confirm && view === 'custom') {
    const t9 = POKER_VARIANTS.find(g => g.id === 'triple9');
    main = (
      <div className="wk-custom">
        <section className="wk-custom-panel px-panel">
          <label className="wl-field wk-target-field">
            <span className="px-label">Target number (0 to 999)</span>
            <input className="px-inset wk-target" inputMode="numeric" maxLength={3} value={custom.target} onChange={e => custom.setTarget(e.target.value)} />
          </label>
        </section>
        <section className="wk-custom-panel px-panel">
          <span className="px-label">Winner</span>
          <Segmented label="Winner" value={custom.farthest ? 'far' : 'near'} onChange={v => custom.setFarthest(v === 'far')}
            options={[{ value: 'near', label: 'Closest wins' }, { value: 'far', label: 'Farthest wins' }]} />
          <p className="wl-note wl-note--big">Triple 9: {t9?.blurb}. You pick the number everyone plays for instead of 999.</p>
          {poker.error && <p className="wl-problem" role="alert">{poker.error}</p>}
        </section>
      </div>
    );
    foot = <>
      <Button color="panel" onClick={() => setView('poker')}>Back</Button>
      <Button color="blue" className="wl-grow" disabled={!custom.valid} onClick={custom.deal}>Deal</Button>
    </>;
  }
  const house = mine && !s.confirm && (view === 'blackjack' || view === 'baccarat' || view === 'craps') ? view as House : null;

  return (
    <>
      <WebPage label="Pick the game" right={top}>
        <div className="wk">
          <header className={`wk-band px-panel ${mine && view === 'tiles' && !s.confirm ? 'wk-band--deal' : ''}`}>
            <div className="wk-band-text">
              <span className="px-label">{band.label}</span>
              <h1 className="wk-title">{band.title}</h1>
            </div>
            {clock}
          </header>
          {main}
          <footer className="wk-foot">{foot}</footer>
        </div>
        {house && <WebSetup game={house} s={s} send={send} myChips={pk.myChips} back={() => setView('tiles')} error={poker.error}
          bank={pk.banks[house]} setBank={pk.setBank(house)} />}
        {s.confirm && <WebLimits s={s} send={send} error={poker.error} />}
      </WebPage>
      {overlay}
      {extras}
    </>
  );
}
