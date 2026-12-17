import { BAC_SIDE_GROUPS, BAC_VARIANTS } from '../../../../shared/types';
import type { BacSideGroup } from '../../../../shared/types';
import { useBaccaratSetup } from '../../../common/lobby';
import { Panel } from '../../../ui/Panel';
import { Segmented, Switch } from '../../../ui/Switch';
import { SetupFrame } from './Frame';
import type { SetupProps } from './Frame';

/** The house sets up the table: variation, limits, side bets and speed. */
export function BaccaratSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const x = useBaccaratSetup(s, send, myChips, botHouse);
  const { rules, setRules } = x;
  return (
    <SetupFrame title="Baccarat" s={s} bot={botHouse} onBot={setBotHouse} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax}
      intro={x.intro} problem={x.problem} error={error} back={back} deal={x.deal}>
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
