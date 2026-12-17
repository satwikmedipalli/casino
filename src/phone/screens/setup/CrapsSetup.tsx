import { useCrapsSetup } from '../../../common/lobby';
import { SetupFrame } from './Frame';
import type { SetupProps } from './Frame';

/** The house sets the table limits. */
export function CrapsSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const x = useCrapsSetup(s, send, myChips, botHouse);
  return (
    <SetupFrame title="Craps" s={s} bot={botHouse} onBot={setBotHouse} min={x.min} max={x.max} setMin={x.setMin} setMax={x.setMax}
      intro={x.intro} problem={x.problem} error={error} back={back} deal={x.deal}>
      <p className="m2-muted">{x.note}</p>
    </SetupFrame>
  );
}
