import { useState } from 'react';
import { fmt } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';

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
