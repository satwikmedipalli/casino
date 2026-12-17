import { useEffect, useRef, useState } from 'react';
import { CRAPS_HELP, CRAPS_POINTS, fmt } from '../shared/types';
import type { ClientMsg, CrapsKey, CrapsView, SeatView, TableView } from '../shared/types';
import { sfx } from './sound';

const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : 'even');

const NAMES: Record<string, string> = {
  pass: 'Pass Line', dontpass: "Don't Pass", passodds: 'Pass Odds', dontodds: "Don't Odds", come: 'Come', dontcome: "Don't Come",
  field: 'Field', any7: 'Any 7', anycraps: 'Any Craps', yo: 'Yo 11', horn: 'Horn',
};
export function crapsName(key: CrapsKey) {
  if (NAMES[key]) return NAMES[key];
  const n = key.replace(/\D/g, '');
  if (key.startsWith('place')) return `Place ${n}`;
  if (key.startsWith('hard')) return `Hard ${n}`;
  if (key.startsWith('comeodds')) return `Come ${n} odds`;
  if (key.startsWith('come')) return `Come ${n}`;
  if (key.startsWith('dcodds')) return `Don't Come ${n} odds`;
  if (key.startsWith('dc')) return `Don't Come ${n}`;
  return key;
}

/** Pips for one die face, in a 3x3 grid. */
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function Die({ n, size, rolling, delay = 0 }: { n: number; size: number; rolling: boolean; delay?: number }) {
  return (
    <div className={`die ${rolling ? 'rolling' : 'landed'}`} style={{ width: size, height: size, animationDelay: `${delay}s` }}>
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[n]?.includes(i) ? 'pip' : ''} />)}
    </div>
  );
}

/** Rattles while the dice tumble, a click when they land. */
export function useCrapsSounds(c: CrapsView | null, you: string) {
  const prev = useRef<CrapsView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = c;
    if (!c || !before) return;
    if (c.step === 'rolling' && before.step !== 'rolling') { sfx.chip(2); sfx.flip(4); }
    if (c.rollNo !== before.rollNo || (before.step === 'rolling' && c.step !== 'rolling')) {
      const mine = c.lastWins.filter(w => w.id === you).reduce((t, w) => t + w.win, 0);
      if (mine > 0) setTimeout(() => sfx.win(), 200);
    }
    if (c.step === 'bet' && c.shooterId === you && before.step !== 'bet') sfx.turn();
  }, [c]);
}

/** Dice, the point puck and the last few rolls in the middle of the table. */
export function CrapsCenter({ c, shooterName, x, y, size }: { c: CrapsView; shooterName: string; x: number; y: number; size: number }) {
  const rolling = c.step === 'rolling';
  const [r1, r2] = rolling ? [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] : c.dice ?? [0, 0];
  const last = c.history[c.history.length - 1];
  return (
    <div className="craps-center" style={{ left: x, top: y }}>
      <div className="craps-pucks">
        {CRAPS_POINTS.map(n => <span key={n} className={`puck-num ${c.point === n ? 'on' : ''}`}>{n}</span>)}
        <span className={`puck ${c.point ? 'on' : 'off'}`}>{c.point ? 'ON' : 'OFF'}</span>
      </div>
      <div className="craps-dice" key={c.rollNo}>
        {c.dice || rolling
          ? <><Die n={r1} size={size} rolling={rolling} /><Die n={r2} size={size} rolling={rolling} delay={0.05} /></>
          : <span className="muted">{shooterName} has the dice</span>}
      </div>
      {!rolling && last && <div className={`craps-note ${last.note === 'Seven out' ? 'bad' : /winner|made/.test(last.note) ? 'good' : ''}`}>{last.note}</div>}
      {c.history.length > 1 && (
        <div className="craps-history">
          {c.history.slice(-10).map((h, i) => <span key={i} className={h.t === 7 ? 'seven' : ''}>{h.t}</span>)}
        </div>
      )}
    </div>
  );
}

export function CrapsMine({ c, you }: { c: CrapsView; you: string }) {
  if (c.bankerId === you) {
    return (
      <div className="bj-mine craps-mine">
        <div className="my-hand-name">You're the house</div>
        <div className={`bj-net-big ${c.bankNet >= 0 ? 'up' : 'down'}`}>{signed(c.bankNet)}</div>
      </div>
    );
  }
  const y = c.seats.find(z => z.id === you);
  if (!y) return <div className="bj-mine craps-mine"><div className="my-hand-name">Not enough chips for this round</div></div>;
  const mine = c.lastWins.filter(w => w.id === you && w.win !== 0);
  return (
    <div className="bj-mine craps-mine">
      {c.shooterId === you && c.step !== 'done' && <div className="my-hand-name">You're the shooter</div>}
      {mine.length > 0 && (
        <div className="bj-sides">
          {mine.map((w, i) => <span key={i} className={`bj-side ${w.win > 0 ? 'up' : 'down'}`}>{crapsName(w.key)} {w.win > 0 ? `+${fmt(w.win)}` : 'lost'}</span>)}
        </div>
      )}
      <div className={`bj-net-big ${y.net >= 0 ? 'up' : 'down'}`}>{signed(y.net)}</div>
    </div>
  );
}

export function CrapsBanner({ c, seats, you }: { c: CrapsView; seats: SeatView[]; you: string }) {
  const name = (id: string) => (id === you ? 'You' : seats.find(x => x.id === id)?.name ?? '?');
  return (
    <div className="table-banner win bj-banner">
      <div>{c.ended}</div>
      {[...c.seats.filter(y => y.net).map(y => [y.id, y.net] as const), [c.bankerId, c.bankNet] as const].map(([id, net]) => (
        <span key={id} className={net > 0 ? 'up' : net < 0 ? 'down' : ''}>{name(id)}{id === c.bankerId ? ' (house)' : ''} {signed(net)}</span>
      ))}
    </div>
  );
}

/** Shake the phone to roll, where the browser allows it. */
function useShake(onShake: (() => void) | null) {
  useEffect(() => {
    if (!onShake) return;
    let last = 0;
    const h = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const g = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2);
      if (g > 24 && Date.now() - last > 1500) { last = Date.now(); onShake(); }
    };
    window.addEventListener('devicemotion', h);
    return () => window.removeEventListener('devicemotion', h);
  }, [onShake]);
}

/** The craps layout: pick a chip, tap a spot to add it. "Take down" mode takes bets back. */
export function CrapsActions({ s, c, me, send }: { s: TableView; c: CrapsView; me?: SeatView; send: (m: ClientMsg) => void }) {
  const y = c.seats.find(z => z.id === s.you);
  const chips = me?.chips ?? 0;
  const [chip, setChip] = useState(c.min);
  const [down, setDown] = useState(false);
  const [help, setHelp] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => setChip(c.min), [s.handNo, c.min]);
  const shooter = c.shooterId === s.you && c.step === 'bet';
  useShake(shooter ? () => send({ t: 'craps_roll' }) : null);
  const nameOf = (id: string) => (id === s.you ? 'You' : s.seats.find(x => x.id === id)?.name ?? '?');
  const status = (text: string) => <div className="actions"><div className="status">{text}</div></div>;

  if (c.step === 'done') return status(s.log[s.log.length - 1] ?? '');
  if (!y) return status(c.bankerId === s.you ? `${nameOf(c.shooterId)} is shooting. Everyone bets against your chips.` : 'Watching this round');
  if (me && chips === 0 && !Object.keys(y.bets).length) {
    return <div className="actions"><button className="btn primary" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</button></div>;
  }

  const bets = y.bets;
  const tap = (key: CrapsKey) => {
    if (c.step !== 'bet') return;
    if (down) { if (bets[key]) send({ t: 'craps_remove', key }); return; }
    send({ t: 'craps_bet', key, amount: chip });
  };
  const point = c.point;
  const spot = (key: CrapsKey, label: string, sub: string, cls = '', disabled = false) => (
    <button key={key} className={`craps-spot ${cls} ${bets[key] ? 'on' : ''}`} disabled={disabled || c.step !== 'bet'} onClick={() => tap(key)}>
      <strong>{label}</strong>{sub && <small>{sub}</small>}
      {bets[key] ? <span className="bac-chip">{fmt(bets[key])}</span> : null}
    </button>
  );
  const sizes = [...new Set([c.min, c.min * 2, c.min * 5, c.min * 10, c.max].filter(v => v <= c.max && v <= Math.max(chips, c.min)))];
  const placeSub = (n: number) => (n === 4 || n === 10 ? '9:5' : n === 5 || n === 9 ? '7:5' : '7:6');

  return (
    <div className="actions raise-panel craps-board">
      <div className="row quick">
        {sizes.map(v => <button key={v} className={`chip-btn ${chip === v && !down ? 'on' : ''}`} onClick={() => { setChip(v); setDown(false); }}>{fmt(v)}</button>)}
        <button className={`chip-btn ${down ? 'on warn' : ''}`} onClick={() => setDown(d => !d)}>Take down</button>
        <button className={`chip-btn ${more ? 'on' : ''}`} onClick={() => setMore(m => !m)}>More bets</button>
        <button className="chip-btn" onClick={() => setHelp(h => !h)}>?</button>
      </div>
      {help && (
        <div className="craps-help">
          {CRAPS_HELP.map(h => <p key={h.key}><b>{h.name}:</b> {h.text}</p>)}
        </div>
      )}
      <div className="craps-numbers">
        {CRAPS_POINTS.map(n => (
          <div key={n} className={`craps-num ${point === n ? 'point' : ''}`}>
            {spot(`place${n}`, `${n === 6 ? 'SIX' : n === 9 ? 'NINE' : n}`, `Place ${placeSub(n)}`, 'num')}
            {(bets[`come${n}`] || bets[`dc${n}`]) && (
              <div className="craps-come-chips">
                {bets[`come${n}`] ? <span>C {fmt(bets[`come${n}`])}</span> : null}
                {bets[`come${n}`] ? spot(`comeodds${n}`, 'Odds', '', 'mini') : null}
                {bets[`dc${n}`] ? <span>DC {fmt(bets[`dc${n}`])}</span> : null}
                {bets[`dc${n}`] ? spot(`dcodds${n}`, 'Lay', '', 'mini') : null}
              </div>
            )}
          </div>
        ))}
      </div>
      {point !== null && <div className="craps-row two">
        {spot('come', 'Come', '1:1', 'come')}
        {spot('dontcome', "Don't Come", '1:1 · bar 12', 'dc')}
      </div>}
      {spot('field', 'Field', '2·3·4·9·10·11·12 · 2 pays double, 12 triple', 'field wide')}
      <div className="craps-row two">
        {spot('pass', 'Pass Line', '1:1', 'line', point !== null && !bets.pass)}
        {spot('dontpass', "Don't Pass", '1:1 · bar 12', 'line dont', point !== null && !bets.dontpass)}
      </div>
      {point !== null && (bets.pass || bets.dontpass) && (
        <div className="craps-row two">
          {bets.pass ? spot('passodds', 'Pass Odds', point === 4 || point === 10 ? '2:1' : point === 5 || point === 9 ? '3:2' : '6:5', 'odds') : <span />}
          {bets.dontpass ? spot('dontodds', "Don't Odds", point === 4 || point === 10 ? '1:2' : point === 5 || point === 9 ? '2:3' : '5:6', 'odds') : <span />}
        </div>
      )}
      {(more || [4, 6, 8, 10].some(n => bets[`hard${n}`]) || ['any7', 'anycraps', 'yo', 'horn'].some(k => bets[k])) && <>
      <div className="craps-row four">
        {[4, 6, 8, 10].map(n => spot(`hard${n}`, `Hard ${n}`, n === 4 || n === 10 ? '7:1' : '9:1', 'prop'))}
      </div>
      <div className="craps-row four">
        {spot('any7', 'Any 7', '4:1', 'prop')}
        {spot('anycraps', 'Craps', '7:1', 'prop')}
        {spot('yo', 'Yo 11', '15:1', 'prop')}
        {spot('horn', 'Horn', '2·3·11·12', 'prop')}
      </div>
      </>}
      {shooter
        ? <button className="btn primary roll-btn" onClick={() => send({ t: 'craps_roll' })}>🎲 Roll the dice{'DeviceMotionEvent' in window ? ' (or shake)' : ''}</button>
        : <div className="status">{c.step === 'rolling' ? 'Rolling…' : `${nameOf(c.shooterId)} is shooting…`}</div>}
    </div>
  );
}

/** The house sets the table limits. */
export function CrapsSetup({ s, myChips, send, back }: { s: TableView; myChips: number; send: (m: ClientMsg) => void; back: () => void }) {
  const toCents = (v: string) => Math.round(parseFloat(v) * 100);
  const [min, setMin] = useState(fmt(s.blinds.bb));
  const [max, setMax] = useState(fmt(Math.min(s.blinds.bb * 10, myChips)));
  const [botHouse, setBotHouse] = useState(false);
  const lo = toCents(min);
  const hi = toCents(max);
  const problem = !(lo > 0) ? 'Set a min bet'
    : !(hi >= lo) ? 'Max bet must be at least the min bet'
    : !botHouse && hi > myChips ? `As the house you need the max bet in chips (you have ${fmt(myChips)})`
    : null;
  const Toggle = ({ on, label, flip }: { on: boolean; label: string; flip: () => void }) => (
    <button className={`chip-btn ${on ? 'on' : ''}`} onClick={flip}>{label}</button>
  );
  return (
    <div className="sheet">
      <div className="sheet-title">Craps</div>
      <p className="muted">{botHouse ? 'A bot is the house: you bet against it.' : "You're the house: everyone else bets against your chips."} The player on the house's left shoots until they seven out, then the dice move on.</p>
      {s.practice && (
        <div className="bj-opt"><span>House</span><div className="row quick"><Toggle on={!botHouse} label="You" flip={() => setBotHouse(false)} /><Toggle on={botHouse} label="A bot" flip={() => setBotHouse(true)} /></div></div>
      )}
      <div className="row">
        <label className="field"><span>Min bet</span><input inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} /></label>
        <label className="field"><span>Max bet</span><input inputMode="decimal" value={max} onChange={e => setMax(e.target.value)} /></label>
      </div>
      <p className="muted">Odds go behind line and come bets: 3x on 4 and 10, 4x on 5 and 9, 5x on 6 and 8 (6x laying). No commission bets.</p>
      {problem && <p className="muted bj-problem">{problem}</p>}
      <div className="row">
        <button className="btn" onClick={back}>Back</button>
        <button className="btn primary" disabled={!!problem} onClick={() => send({ t: 'choose', game: 'craps', craps: { min: lo, max: hi, botHouse } })}>Deal</button>
      </div>
    </div>
  );
}
