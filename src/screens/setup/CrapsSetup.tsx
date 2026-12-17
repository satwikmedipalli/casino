import { useState } from 'react';
import { toCents } from '../Page';
import { SetupFrame, limitsProblem, startLimits } from './Frame';
import type { SetupProps } from './Frame';

/** The house sets the table limits. */
export function CrapsSetup({ s, myChips, send, back, error, botHouse, setBotHouse }: SetupProps) {
  const init = startLimits(s, s.limits.house.craps, myChips);
  const [min, setMin] = useState(init.min);
  const [max, setMax] = useState(init.max);
  const problem = limitsProblem(min, max, myChips, botHouse, 'house');
  return (
    <SetupFrame title="Craps" s={s} bot={botHouse} onBot={setBotHouse} min={min} max={max} setMin={setMin} setMax={setMax}
      intro={`${botHouse ? 'A bot is the house: you bet against it.' : "You're the house: everyone else bets against your chips."} The player on the house's left shoots until they seven out.`}
      problem={problem} error={error} back={back}
      deal={() => send({ t: 'choose', game: 'craps', craps: { min: toCents(min), max: toCents(max), botHouse } })}>
      <p className="m2-muted">Odds go behind line and come bets: 3x on 4 and 10, 4x on 5 and 9, 5x on 6 and 8 (6x laying). No commission bets.</p>
    </SetupFrame>
  );
}
