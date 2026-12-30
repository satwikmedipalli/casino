// Web landing page: hero + Play panel side by side, the four games in a row underneath. Fills any desktop size.
import { useEffect, useState, type CSSProperties } from 'react';
import { fmt } from '../../../shared/types';
import type { Poker } from '../../net';
import {
  CATEGORIES, CATEGORY_ICON, MAX_PLAYERS, PRACTICE_BOTS, START_BB, START_CHIPS,
  cleanCode, codeFromLink, readName, saveName, startOver,
} from '../../common/lobby';
import { Button } from '../../ui/Button';
import { CardView } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon, iconScaleFor } from '../../ui/Icon';
import { IN_APP } from '../../common/formFactor';
import { WebPage } from '../WebPage';
import { useViewport } from './lobbyKit';
import { WebLeagues } from './Leagues';

const STEPS = ['Start a party', 'Send friends the code', 'The dealer picks the game each round'];

function Hero() {
  const { w, h } = useViewport();
  // Card size follows the window: ~96px on a 1280x650 laptop window, ~190px on a 2560x1440 screen.
  const card = Math.round(Math.max(80, Math.min(w * 0.075, h * 0.16, 220)));
  const chip = Math.round(card * 0.42);
  return (
    <section className="wh-hero px-panel" aria-label="Casino">
      <div className="wh-hero-text">
        <h1 className="wh-logo">CASINO</h1>
        <p className="wh-tagline">Cards and dice with your crew</p>
        <p className="wh-lede">Start a party, send the code, and play Poker, Blackjack, Baccarat and Craps together{IN_APP ? '' : ' in the browser'}. No sign-up.</p>
      </div>
      <div className="wh-hero-art" aria-hidden="true" style={{ '--hc': `${card}px` } as CSSProperties}>
        <CardView card="As" width={card} className="h1" tilt={false} />
        <CardView card="Qc" width={Math.round(card * 1.1)} className="h2" ring tilt={false} />
        <CardView card="Kh" width={card} className="h3" tilt={false} />
        <Chip cents={100} size={chip} className="c1" />
        <Chip cents={500} size={chip} className="c2" />
      </div>
      <ol className="wh-steps" aria-label="How a night works">
        {STEPS.map((t, i) => <li key={t} className="wh-step"><span className="wh-step-n" aria-hidden="true">{i + 1}</span>{t}</li>)}
      </ol>
    </section>
  );
}

function GameCards() {
  const { w, h } = useViewport();
  // Narrow windows (900-1199) have a slim art column: the width caps the icon so it never spills.
  const artPx = Math.max(40, Math.min(h * 0.095, w * 0.055));
  return (
    <section className="wh-games" aria-label="The games">
      {CATEGORIES.map(c => (
        <article key={c.id} className={`wh-game wh-game--${c.id} px-panel`}>
          <div className="wh-game-art"><Icon name={CATEGORY_ICON[c.id]} scale={iconScaleFor(CATEGORY_ICON[c.id], artPx)} /></div>
          <div className="wh-game-text">
            <h2 className="wh-game-name">{c.name}</h2>
            <p className="wh-game-blurb">{c.blurb}</p>
          </div>
        </article>
      ))}
    </section>
  );
}

/** Landing page (no table yet). */
export function WebHome({ poker, invite = 0 }: { poker: Poker; invite?: number }) {
  const [name, setName] = useState(readName);
  const [code, setCode] = useState(codeFromLink);
  const [leagues, setLeagues] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 2000); return () => clearTimeout(t); }, [note]);
  // App: an invite link opened while this page is up fills in the code and touches nothing else.
  useEffect(() => { if (invite) setCode(codeFromLink()); }, [invite]);
  const rejoining = poker.hasSession && !poker.state;
  const nameOk = name.trim().length > 0;
  const go = (bots?: number) => {
    if (!nameOk) return;
    saveName(name.trim());
    poker.create(name.trim(), START_CHIPS, START_BB, bots);
  };
  const join = () => {
    if (!nameOk || code.length !== 4) return;
    saveName(name.trim());
    poker.join(code, name.trim());
  };

  return (
    <WebPage label="Casino" legal right={<span className="wh-top-note">Play chips only · up to {MAX_PLAYERS} players</span>}>
      <div className="wh">
        <Hero />
        <section className="wh-play px-panel" aria-label="Play">
          <h2 className="px-title wh-play-title">Play</h2>
          {rejoining ? (
            <div className="wh-play-body wh-rejoin">
              <p className="wh-big" role="status">{poker.connected ? 'Rejoining your table…' : 'Connecting…'}</p>
              <Button color="panel" block onClick={startOver}>Start over</Button>
            </div>
          ) : (
            <div className="wh-play-body">
              <label className="wl-field">
                <span className="px-label">Your name</span>
                <input className="px-inset" value={name} maxLength={14} autoComplete="nickname" placeholder="What should the table call you?"
                  onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go(); }} />
              </label>
              <div className="wh-split">
                <Button color="blue" block disabled={!nameOk} onClick={() => go()}>Start a party</Button>
                <div className="wh-join">
                  <input className="px-inset wh-code" aria-label="Party code" value={code} maxLength={4} placeholder="CODE"
                    autoCapitalize="characters" autoComplete="off"
                    onChange={e => setCode(cleanCode(e.target.value))} onKeyDown={e => { if (e.key === 'Enter') join(); }} />
                  <Button color="orange" disabled={!nameOk || code.length !== 4} onClick={join}>Join</Button>
                </div>
              </div>
              <Button color="panel" block disabled={!nameOk} onClick={() => go(PRACTICE_BOTS)}>Practice with bots</Button>
              <Button color="purple" block onClick={() => setLeagues(true)}>Leagues: season standings</Button>
              <p className="wh-note">Everyone starts with {fmt(START_CHIPS)} in chips</p>
            </div>
          )}
        </section>
        <GameCards />
      </div>
      {leagues && <WebLeagues poker={poker} name={name} onClose={() => setLeagues(false)} toast={setNote} />}
      {poker.error && <button className="wl-toast" role="alert" onClick={poker.clearError}>{poker.error}</button>}
      {note && <div className="toast" role="status">{note}</div>}
    </WebPage>
  );
}
