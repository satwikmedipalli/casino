import { BJ_SIDES, BJ_VARIANTS } from '../../../../shared/types';
import type { BJSide } from '../../../../shared/types';
import { useBlackjackSetup } from '../../../common/lobby';
import { Panel } from '../../../ui/Panel';
import { Segmented, Switch } from '../../../ui/Switch';
import { SetupFrame } from './Frame';
import type { SetupProps } from './Frame';

/** Blackjack: whoever picks it is the bank and sets the table limits. */
export function BlackjackSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const x = useBlackjackSetup(s, send, myChips, botHouse);
  const { rules, set } = x;
  const yesNo = [{ value: 'y', label: 'Yes' }, { value: 'n', label: 'No' }];
  return (
    <SetupFrame title="Blackjack" s={s} bot={botHouse} onBot={setBotHouse} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax}
      intro={x.intro} problem={x.problem} error={error} back={back} deal={x.deal}>
      <Panel>
        <div className="px-label" style={{ marginBottom: 8 }}>Variation</div>
        <Segmented label="Variation" value={rules.variant} onChange={x.setVariant}
          options={BJ_VARIANTS.map(v => ({ value: v.id, label: v.name }))} />
        <p className="m2-muted" style={{ marginTop: 8 }}>{BJ_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Decks</div>
        <Segmented label="Decks" value={rules.decks} onChange={d => set({ decks: d })} options={[2, 4, 6, 8].map(d => ({ value: d, label: `${d}` }))} />
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Bank on soft 17</div>
        <Segmented label="Bank on soft 17" value={rules.h17 ? 'hit' : 'stand'} onChange={v => set({ h17: v === 'hit' })}
          options={[{ value: 'stand', label: 'Stands' }, { value: 'hit', label: 'Hits' }]} />
        <div className="px-label" style={{ margin: '12px 0 8px' }}>Double after split</div>
        <Segmented label="Double after split" value={rules.das ? 'y' : 'n'} onChange={v => set({ das: v === 'y' })} options={yesNo} />
        {!x.freebet && <>
          <div className="px-label" style={{ margin: '12px 0 8px' }}>Surrender</div>
          <Segmented label="Surrender" value={rules.surrender ? 'y' : 'n'} onChange={v => set({ surrender: v === 'y' })} options={yesNo} />
        </>}
      </Panel>
      <Panel>
        <div className="px-label" style={{ marginBottom: 4 }}>Side bets</div>
        {BJ_SIDES.map(sd => (
          <div key={sd.id}>
            <Switch label={sd.name} checked={rules.sides[sd.id]} onChange={v => set({ sides: { ...rules.sides, [sd.id]: v } as Record<BJSide, boolean> })} />
            <small className="m2-hint">{sd.blurb} · {sd.pays}</small>
          </div>
        ))}
      </Panel>
      <p className="m2-muted">{x.note}</p>
    </SetupFrame>
  );
}
