import { useState } from 'react';
import { CATEGORIES, GAMES, categoryOf } from '../../shared/types';
import type { ClientMsg, GameId, TableView } from '../../shared/types';
import { BlackjackSetup } from './setup/BlackjackSetup';
import { BaccaratSetup } from './setup/BaccaratSetup';
import { CrapsSetup } from './setup/CrapsSetup';

export function Picker({ s, send }: { s: TableView; send: (m: ClientMsg) => void }) {
  const [custom, setCustom] = useState(false);
  const [blackjack, setBlackjack] = useState(false);
  const [baccarat, setBaccarat] = useState(false);
  const [craps, setCraps] = useState(false);
  const [poker, setPoker] = useState(false);
  const seated = s.seats.filter(x => x.chips > 0).length;
  const myChips = s.seats.find(x => x.id === s.you)?.chips ?? 0;

  const [target, setTarget] = useState('500');
  const [farthest, setFarthest] = useState(false);
  const value = Number(target);
  const valid = target.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 999;
  if (blackjack) return <BlackjackSetup s={s} myChips={myChips} send={send} back={() => setBlackjack(false)} />;
  if (baccarat) return <BaccaratSetup s={s} myChips={myChips} send={send} back={() => setBaccarat(false)} />;
  if (craps) return <CrapsSetup s={s} myChips={myChips} send={send} back={() => setCraps(false)} />;

  if (custom) {
    return (
      <div className="sheet">
        <div className="sheet-title">Triple 9 Custom</div>
        <p className="muted">Pick the number everyone plays for (0 to 999).</p>
        <input className="target-input" inputMode="numeric" maxLength={3} value={target}
          onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
        <div className="row">
          <button className={`chip-btn ${!farthest ? 'on' : ''}`} onClick={() => setFarthest(false)}>Closest wins</button>
          <button className={`chip-btn ${farthest ? 'on' : ''}`} onClick={() => setFarthest(true)}>Farthest wins</button>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setCustom(false)}>Back</button>
          <button className="btn primary" disabled={!valid}
            onClick={() => send({ t: 'choose', game: 'triple9_custom', target: value, farthest })}>Deal</button>
        </div>
      </div>
    );
  }

  const pick = (id: GameId) => (id === 'triple9_custom' ? setCustom(true) : id === 'blackjack' ? setBlackjack(true) : id === 'baccarat' ? setBaccarat(true) : id === 'craps' ? setCraps(true) : send({ t: 'choose', game: id }));
  const auto = !s.practice && s.turnMsLeft != null && <p className="muted center">Hold'em starts automatically if you don't pick.</p>;

  if (poker) {
    return (
      <div className="sheet">
        <div className="sheet-title">Poker: pick a way to play</div>
        <div className="games">
          {GAMES.filter(g => categoryOf(g.id) === 'poker').map(g => {
            const tooMany = seated > g.maxPlayers;
            return (
              <button key={g.id} className="game" disabled={!g.ready || tooMany} onClick={() => pick(g.id)}>
                <strong>{g.name}</strong>
                <span>{!g.ready ? 'Coming soon' : tooMany ? `Max ${g.maxPlayers} players` : g.blurb}</span>
              </button>
            );
          })}
        </div>
        <div className="row"><button className="btn" onClick={() => setPoker(false)}>Back</button></div>
        {auto}
      </div>
    );
  }

  return (
    <div className="sheet">
      <div className="sheet-title">{s.practice ? 'Pick the next game' : "You're dealing, pick the game"}</div>
      <div className="categories">
        {CATEGORIES.map(c => (
          <button key={c.id} className={`category cat-${c.id}`} onClick={() => (c.id === 'poker' ? setPoker(true) : pick(c.id))}>
            <span className="cat-icon">{c.icon}</span>
            <strong>{c.name}</strong>
            <span>{c.blurb}</span>
          </button>
        ))}
      </div>
      {auto}
    </div>
  );
}
