import type { ClientMsg, TableView } from '../../../shared/types';
import { LIMITS_MS, bankOptions, useLimitsPrompt } from '../../common/lobby';
import { Button } from '../../ui/Button';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { BottomSheet } from '../../ui/Sheet';
import { Segmented } from '../../ui/Switch';
import { MoneyField } from './Page';
import './picker.css';

/** The 10-second Keep / Change step after a game is picked and its limits are already stored. */
export function LimitsPrompt({ s, send, error }: { s: TableView; send: (m: ClientMsg) => void; error?: string | null }) {
  const x = useLimitsPrompt(s, send);
  if (!x.c) return null;
  if (!x.mine) return <p className="m2-muted m2-center" role="status">{x.who} is setting the limits…</p>;

  return (
    <BottomSheet open onClose={x.keep} title="Same limits?">
      <div className="m2-stack">
        <p className="m2-muted" style={{ fontSize: 24, color: 'var(--text)' }}>{x.line}</p>
        <div className="pk-timer"><CountdownBar deadline={x.deadline} total={s.turnMsTotal || LIMITS_MS} /><Timer deadline={x.deadline} /></div>
        {!x.changing && error && <p className="m2-problem" role="alert">{error}</p>}
        {!x.changing ? (
          <div className="m2-row">
            <Button color="blue" block onClick={x.keep}>Keep</Button>
            <Button color="orange" block onClick={x.open}>Change</Button>
          </div>
        ) : (
          <>
            {x.house && <Segmented label="Dealer" value={x.bank} onChange={x.setBank} options={bankOptions(s.practice)} />}
            {x.house ? (
              <div className="m2-row">
                <MoneyField label="Min bet" value={x.min} onChange={x.setMin} />
                <MoneyField label="Max bet" value={x.max} onChange={x.setMax} />
              </div>
            ) : (
              <MoneyField label="Big blind" value={x.bb} onChange={x.setBb} hint={x.sbHint} />
            )}
            {(x.problem || error) && <p className="m2-problem" role="alert">{x.problem ?? error}</p>}
            <div className="m2-row">
              <Button color="panel" onClick={() => x.setChanging(false)}>Back</Button>
              <Button color="blue" block disabled={!!x.problem} onClick={x.deal}>Deal</Button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
