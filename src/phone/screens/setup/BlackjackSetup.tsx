import { useState } from 'react';
import { BJ_SIDES, BJ_VARIANTS } from '../../../../shared/types';
import type { BJRules, BJSide } from '../../../../shared/types';
import { Panel } from '../../../ui/Panel';
import { Segmented, Switch } from '../../../ui/Switch';
import { toCents } from '../Page';
import { SetupFrame, limitsProblem, startLimits } from './Frame';
import type { SetupProps } from './Frame';

const DEFAULT_RULES: BJRules = { variant: 'classic', decks: 2, h17: false, das: true, surrender: false, sides: { pp: false, t213: false, buster: false } };

/** Blackjack: whoever picks it is the bank and sets the table limits. */
export function BlackjackSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const stored = s.limits.house.blackjack;
  const init = startLimits(s, stored, myChips);
  const [min, setMin] = useState(init.min);
  const [max, setMax] = useState(init.max);
  const [rules, setRules] = useState<BJRules>({ ...DEFAULT_RULES, ...((stored?.rules as Partial<BJRules> | undefined) ?? {}) });
  const set = (r: Partial<BJRules>) => setRules(v => ({ ...v, ...r }));
  const freebet = rules.variant === 'freebet';
  const problem = limitsProblem(min, max, myChips, botHouse, 'bank');
  const yesNo = [{ value: 'y', label: 'Yes' }, { value: 'n', label: 'No' }];
  return (
    <SetupFrame title="Blackjack" s={s} bot={botHouse} onBot={setBotHouse} min={min} max={max} setMin={setMin} setMax={setMax}
      intro={botHouse ? 'A bot is the bank: you play against it. Set the table limits.' : "You're the bank: everyone else plays against your chips. Set the table limits."}
      problem={problem} error={error} back={back}
      deal={() => send({ t: 'choose', game: 'blackjack', bj: { min: toCents(min), max: toCents(max), rules, ...(s.practice ? { botHouse } : {}) } })}>
      <Panel>
        <div className="px-label" style={{ marginBottom: 8 }}>Variation</div>
        <Segmented label="Variation" value={rules.variant} onChange={v => set({ variant: v, surrender: v === 'freebet' ? false : rules.surrender })}
          options={BJ_VARIANTS.map(v => ({ value: v.id, label: v.name }))} />
        <p className="m2-muted" style={{ marginTop: 8 }}>{BJ_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Decks</div>
        <Segmented label="Decks" value={rules.decks} onChange={d => set({ decks: d })} options={[2, 4, 6, 8].map(d => ({ value: d, label: `${d}` }))} />
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Bank on soft 17</div>
        <Segmented label="Bank on soft 17" value={rules.h17 ? 'hit' : 'stand'} onChange={v => set({ h17: v === 'hit' })}
          options={[{ value: 'stand', label: 'Stands' }, { value: 'hit', label: 'Hits' }]} />
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Double after split</div>
        <Segmented label="Double after split" value={rules.das ? 'y' : 'n'} onChange={v => set({ das: v === 'y' })} options={yesNo} />
        {!freebet && <>
          <div className="px-label" style={{ margin: '12px 0 8px' }}>Surrender</div>
          <Segmented label="Surrender" value={rules.surrender ? 'y' : 'n'} onChange={v => set({ surrender: v === 'y' })} options={yesNo} />
        </>}
      </Panel>
      <Panel>
        <div className="px-label" style={{ marginBottom: 4 }}>Side bets</div>
        {BJ_SIDES.map(x => (
          <div key={x.id}>
            <Switch label={x.name} checked={rules.sides[x.id]} onChange={v => set({ sides: { ...rules.sides, [x.id]: v } as Record<BJSide, boolean> })} />
            <small className="m2-hint">{x.blurb} · {x.pays}</small>
          </div>
        ))}
      </Panel>
      <p className="m2-muted">Blackjack pays 3 to 2. The bank draws to 16 and {rules.h17 ? 'hits' : 'stands on'} soft 17. You pay winning side bets from the bank too.</p>
    </SetupFrame>
  );
}
