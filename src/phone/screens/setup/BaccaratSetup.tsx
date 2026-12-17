import { useState } from 'react';
import { BAC_SIDE_GROUPS, BAC_VARIANTS } from '../../../../shared/types';
import type { BacRules, BacSideGroup } from '../../../../shared/types';
import { Panel } from '../../../ui/Panel';
import { Segmented, Switch } from '../../../ui/Switch';
import { toCents } from '../Page';
import { SetupFrame, limitsProblem, startLimits } from './Frame';
import type { SetupProps } from './Frame';

const DEFAULT_RULES: BacRules = { variant: 'classic', sides: { pairs: false, dragon: false, bigsmall: false }, mini: false };

/** The house sets up the table: variation, limits, side bets and speed. */
export function BaccaratSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const stored = s.limits.house.baccarat;
  const init = startLimits(s, stored, myChips);
  const [min, setMin] = useState(init.min);
  const [max, setMax] = useState(init.max);
  const [rules, setRules] = useState<BacRules>({ ...DEFAULT_RULES, ...((stored?.rules as Partial<BacRules> | undefined) ?? {}) });
  const problem = limitsProblem(min, max, myChips, botHouse, 'house');
  return (
    <SetupFrame title="Baccarat" s={s} bot={botHouse} onBot={setBotHouse} min={min} max={max} setMin={setMin} setMax={setMax}
      intro={`${botHouse ? 'A bot is the house: you bet against it.' : "You're the house: everyone else bets against your chips."} No commission at this table.`}
      problem={problem} error={error} back={back}
      deal={() => send({ t: 'choose', game: 'baccarat', bac: { min: toCents(min), max: toCents(max), rules, botHouse } })}>
      <Panel>
        <div className="px-label" style={{ marginBottom: 8 }}>Variation</div>
        <Segmented label="Variation" value={rules.variant} onChange={v => setRules(r => ({ ...r, variant: v }))}
          options={BAC_VARIANTS.map(v => ({ value: v.id, label: v.name }))} />
        <p className="m2-muted" style={{ marginTop: 8 }}>{BAC_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Speed</div>
        <Segmented label="Speed" value={rules.mini ? 'mini' : 'normal'} onChange={v => setRules(r => ({ ...r, mini: v === 'mini' }))}
          options={[{ value: 'normal', label: 'Normal' }, { value: 'mini', label: 'Mini (fast)' }]} />
      </Panel>
      <Panel>
        <div className="px-label" style={{ marginBottom: 4 }}>Side bets</div>
        {BAC_SIDE_GROUPS.map(g => (
          <div key={g.id}>
            <Switch label={g.name} checked={rules.sides[g.id]}
              onChange={v => setRules(r => ({ ...r, sides: { ...r.sides, [g.id]: v } as Record<BacSideGroup, boolean> }))} />
            <small className="m2-hint">{g.blurb}</small>
          </div>
        ))}
      </Panel>
    </SetupFrame>
  );
}
