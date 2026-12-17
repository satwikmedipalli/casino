import type { ReactNode } from 'react';
import type { TableView } from '../../../../shared/types';
import { Button } from '../../../ui/Button';
import { Panel } from '../../../ui/Panel';
import { Segmented } from '../../../ui/Switch';
import { MoneyField, Page } from '../Page';
export { limitsProblem, startLimits } from '../../../common/lobby';
import '../picker.css';

export interface SetupProps {
  s: TableView;
  myChips: number;
  send: (m: import('../../../../shared/types').ClientMsg) => void;
  back: () => void;
  error?: string | null;
  botHouse: boolean;
  setBotHouse: (v: boolean) => void;
}

/** Shared look of the three house setup sheets: title, house segment (practice only), min and max, then Back and Deal. */
export function SetupFrame({ title, intro, s, bot, onBot, min, max, setMin, setMax, problem, error, back, deal, children }: {
  title: string; intro: string; s: TableView; bot: boolean; onBot: (v: boolean) => void;
  min: string; max: string; setMin: (v: string) => void; setMax: (v: string) => void;
  problem: string | null; error?: string | null; back: () => void; deal: () => void; children?: ReactNode;
}) {
  return (
    <Page overlay label={`${title} setup`} foot={<>
      <Button color="panel" onClick={back}>Back</Button>
      <Button color="blue" block disabled={!!problem} onClick={deal}>Deal</Button>
    </>}>
      <Panel className="pk-head pk-head--setup"><h1 className="px-title">{title}</h1><p className="m2-muted">{intro}</p></Panel>
      {s.practice && (
        <Panel>
          <div className="px-label" style={{ marginBottom: 8 }}>House</div>
          <Segmented label="House" value={bot ? 'bot' : 'you'} onChange={v => onBot(v === 'bot')}
            options={[{ value: 'you', label: 'You' }, { value: 'bot', label: 'A bot' }]} />
        </Panel>
      )}
      <Panel>
        <div className="m2-row">
          <MoneyField label="Min bet" value={min} onChange={setMin} />
          <MoneyField label="Max bet" value={max} onChange={setMax} />
        </div>
      </Panel>
      {children}
      {(problem || error) && <p className="m2-problem" role="alert">{problem ?? error}</p>}
    </Page>
  );
}
