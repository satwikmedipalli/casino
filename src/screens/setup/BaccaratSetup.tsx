import { useState } from 'react';
import { BAC_SIDE_GROUPS, BAC_VARIANTS, fmt } from '../../../shared/types';
import type { BacRules, BacSideGroup, ClientMsg, TableView } from '../../../shared/types';

/** The house sets up the table: variation, limits, side bets and speed. */
export function BaccaratSetup({ s, myChips, send, back }: { s: TableView; myChips: number; send: (m: ClientMsg) => void; back: () => void }) {
  const toCents = (v: string) => Math.round(parseFloat(v) * 100);
  const [min, setMin] = useState(fmt(s.blinds.bb));
  const [max, setMax] = useState(fmt(Math.min(s.blinds.bb * 10, myChips)));
  const [rules, setRules] = useState<BacRules>({ variant: 'classic', sides: { pairs: false, dragon: false, bigsmall: false }, mini: false });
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
      <div className="sheet-title">Baccarat</div>
      <p className="muted">{botHouse ? 'A bot is the house: you bet against it.' : "You're the house: everyone else bets against your chips."} No commission at this table.</p>
      {s.practice && (
        <div className="bj-opt"><span>House</span><div className="row quick"><Toggle on={!botHouse} label="You" flip={() => setBotHouse(false)} /><Toggle on={botHouse} label="A bot" flip={() => setBotHouse(true)} /></div></div>
      )}
      <div className="row">
        <label className="field"><span>Min bet</span><input inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} /></label>
        <label className="field"><span>Max bet</span><input inputMode="decimal" value={max} onChange={e => setMax(e.target.value)} /></label>
      </div>
      <div className="bj-opts">
        <div className="bac-variants">
          {BAC_VARIANTS.map(v => <Toggle key={v.id} on={rules.variant === v.id} label={v.name} flip={() => setRules(r => ({ ...r, variant: v.id }))} />)}
        </div>
        <p className="muted">{BAC_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="bj-opt"><span>Speed</span><div className="row quick"><Toggle on={!rules.mini} label="Normal" flip={() => setRules(r => ({ ...r, mini: false }))} /><Toggle on={rules.mini} label="Mini (fast)" flip={() => setRules(r => ({ ...r, mini: true }))} /></div></div>
        <div className="bj-opt col"><span>Side bets</span>
          {BAC_SIDE_GROUPS.map(g => (
            <label key={g.id} className="bj-side-toggle">
              <input type="checkbox" checked={rules.sides[g.id]} onChange={e => setRules(r => ({ ...r, sides: { ...r.sides, [g.id]: e.target.checked } as Record<BacSideGroup, boolean> }))} />
              <span><b>{g.name}</b><small>{g.blurb}</small></span>
            </label>
          ))}
        </div>
      </div>
      {problem && <p className="muted bj-problem">{problem}</p>}
      <div className="row">
        <button className="btn" onClick={back}>Back</button>
        <button className="btn primary" disabled={!!problem} onClick={() => send({ t: 'choose', game: 'baccarat', bac: { min: lo, max: hi, rules, botHouse } })}>Deal</button>
      </div>
    </div>
  );
}
