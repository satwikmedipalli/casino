import { useMemo, useState } from 'react';
import { GAMES, fmt } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';
import { Button } from '../../ui/Button';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { BottomSheet } from '../../ui/Sheet';
import { MoneyField, okCents, toCents } from './Page';
import './picker.css';

const TOTAL = 10_000;

/** The 10-second Keep / Change step after a game is picked and its limits are already stored. */
export function LimitsPrompt({ s, send, error }: { s: TableView; send: (m: ClientMsg) => void; error?: string | null }) {
  const c = s.confirm;
  const [changing, setChanging] = useState(false);
  // The server keeps turnMsLeft/turnMsTotal in step with the confirm step, so no clock skew.
  const deadline = useMemo(() => Date.now() + (s.turnMsLeft ?? TOTAL), [s.turnMsLeft]);
  const house = !!c && c.bb === undefined;
  const [bb, setBb] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const name = GAMES.find(g => g.id === c?.game)?.name ?? '';

  if (!c) return null;
  const mine = s.chooserId === s.you;
  if (!mine) {
    const who = s.seats.find(x => x.id === s.chooserId)?.name ?? 'The dealer';
    return <p className="m2-muted m2-center" role="status">{who} is setting the limits…</p>;
  }

  const line = house
    ? `${name} · bets ${fmt(c.min ?? 0)} to ${fmt(c.max ?? 0)}`
    : `${name} · blinds ${fmt(Math.round((c.bb ?? 0) / 2))}/${fmt(c.bb ?? 0)}`;
  const open = () => {
    setBb(((c.bb ?? 0) / 100).toString()); setMin(((c.min ?? 0) / 100).toString()); setMax(((c.max ?? 0) / 100).toString());
    setChanging(true);
  };
  const problem = changing && (house
    ? (!okCents(min) ? 'Set a min bet' : !(toCents(max) >= toCents(min)) ? 'Max bet must be at least the min bet' : null)
    : (!okCents(bb) ? 'Big blind must be more than 0' : null));
  const deal = () => {
    if (problem) return;
    send(house ? { t: 'limits', keep: false, min: toCents(min), max: toCents(max) } : { t: 'limits', keep: false, bb: toCents(bb) });
  };

  return (
    <BottomSheet open onClose={() => send({ t: 'limits', keep: true })} title="Same limits?">
      <div className="m2-stack">
        <p className="m2-muted" style={{ fontSize: 24, color: 'var(--text)' }}>{line}</p>
        <div className="pk-timer"><CountdownBar deadline={deadline} total={s.turnMsTotal || TOTAL} /><Timer deadline={deadline} /></div>
        {!changing ? (
          <div className="m2-row">
            <Button color="blue" block onClick={() => send({ t: 'limits', keep: true })}>Keep</Button>
            <Button color="orange" block onClick={open}>Change</Button>
          </div>
        ) : (
          <>
            {house ? (
              <div className="m2-row">
                <MoneyField label="Min bet" value={min} onChange={setMin} />
                <MoneyField label="Max bet" value={max} onChange={setMax} />
              </div>
            ) : (
              <MoneyField label="Big blind" value={bb} onChange={setBb} hint={okCents(bb) ? `Small blind ${fmt(Math.round(toCents(bb) / 2))}` : undefined} />
            )}
            {(problem || error) && <p className="m2-problem" role="alert">{problem ?? error}</p>}
            <div className="m2-row">
              <Button color="panel" onClick={() => setChanging(false)}>Back</Button>
              <Button color="blue" block disabled={!!problem} onClick={deal}>Deal</Button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
