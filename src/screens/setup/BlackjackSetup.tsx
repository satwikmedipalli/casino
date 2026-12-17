import { useState } from 'react';
import { BJ_SIDES, BJ_VARIANTS, fmt } from '../../../shared/types';
import type { BJRules, BJSide, ClientMsg, TableView } from '../../../shared/types';

/** Blackjack: whoever picks it is the bank and sets the table limits. */
export function BlackjackSetup({ s, myChips, send, back }: { s: TableView; myChips: number; send: (m: ClientMsg) => void; back: () => void }) {
  const toCents = (v: string) => Math.round(parseFloat(v) * 100);
  const [min, setMin] = useState(fmt(s.blinds.bb));
  const [max, setMax] = useState(fmt(Math.min(s.blinds.bb * 10, myChips)));
  const lo = toCents(min);
  const hi = toCents(max);
  const [rules, setRules] = useState<BJRules>({ variant: 'classic', decks: 2, h17: false, das: true, surrender: false, sides: { pp: false, t213: false, buster: false } });
  const set = (r: Partial<BJRules>) => setRules(v => ({ ...v, ...r }));
  const freebet = rules.variant === 'freebet';
  const [botHouse, setBotHouse] = useState(false);
  const Toggle = ({ on, label, flip }: { on: boolean; label: string; flip: () => void }) => (
    <button className={`chip-btn ${on ? 'on' : ''}`} onClick={flip}>{label}</button>
  );
  const problem = !(lo > 0) ? 'Set a min bet'
    : !(hi >= lo) ? 'Max bet must be at least the min bet'
    : !botHouse && hi > myChips ? `As the bank you need the max bet in chips (you have ${fmt(myChips)})`
    : null;
  return (
    <div className="sheet">
      <div className="sheet-title">Blackjack</div>
      <p className="muted">{botHouse ? 'A bot is the bank: you play against it.' : "You're the bank: everyone else plays against your chips."} Set the table limits.</p>
      <div className="row">
        <label className="field"><span>Min bet</span><input inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} /></label>
        <label className="field"><span>Max bet</span><input inputMode="decimal" value={max} onChange={e => setMax(e.target.value)} /></label>
      </div>
      <div className="bj-opts">
        {s.practice && <div className="bj-opt"><span>Bank</span><div className="row quick"><Toggle on={!botHouse} label="You" flip={() => setBotHouse(false)} /><Toggle on={botHouse} label="A bot" flip={() => setBotHouse(true)} /></div></div>}
        <div className="row">
          {BJ_VARIANTS.map(v => <Toggle key={v.id} on={rules.variant === v.id} label={v.name} flip={() => set({ variant: v.id, surrender: v.id === 'freebet' ? false : rules.surrender })} />)}
        </div>
        <p className="muted">{BJ_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="bj-opt"><span>Decks</span><div className="row quick">{[2, 4, 6, 8].map(d => <Toggle key={d} on={rules.decks === d} label={`${d}`} flip={() => set({ decks: d })} />)}</div></div>
        <div className="bj-opt"><span>Bank on soft 17</span><div className="row quick"><Toggle on={!rules.h17} label="Stands" flip={() => set({ h17: false })} /><Toggle on={rules.h17} label="Hits" flip={() => set({ h17: true })} /></div></div>
        <div className="bj-opt"><span>Double after split</span><div className="row quick"><Toggle on={rules.das} label="Yes" flip={() => set({ das: true })} /><Toggle on={!rules.das} label="No" flip={() => set({ das: false })} /></div></div>
        {!freebet && <div className="bj-opt"><span>Surrender</span><div className="row quick"><Toggle on={rules.surrender} label="Yes" flip={() => set({ surrender: true })} /><Toggle on={!rules.surrender} label="No" flip={() => set({ surrender: false })} /></div></div>}
        <div className="bj-opt col"><span>Side bets</span>
          {BJ_SIDES.map(x => (
            <label key={x.id} className="bj-side-toggle">
              <input type="checkbox" checked={rules.sides[x.id]} onChange={e => set({ sides: { ...rules.sides, [x.id]: e.target.checked } as Record<BJSide, boolean> })} />
              <span><b>{x.name}</b> · {x.blurb}<small>{x.pays}</small></span>
            </label>
          ))}
        </div>
      </div>
      <p className="muted">Blackjack pays 3 to 2. The bank draws to 16 and {rules.h17 ? 'hits' : 'stands on'} soft 17. You pay winning side bets from the bank too.</p>
      {problem && <p className="muted bj-problem">{problem}</p>}
      <div className="row">
        <button className="btn" onClick={back}>Back</button>
        <button className="btn primary" disabled={!!problem} onClick={() => send({ t: 'choose', game: 'blackjack', bj: { min: lo, max: hi, rules, botHouse: s.practice && botHouse } })}>Deal</button>
      </div>
    </div>
  );
}
