import { useEffect, useState } from 'react';
import { fmt, GAMES } from '../../../shared/types';
import type { ClientMsg, GameId, TableView } from '../../../shared/types';
import { Button } from '../../ui/Button';
import { BottomSheet } from '../../ui/Sheet';
import { Segmented, Switch } from '../../ui/Switch';
import { MoneyField, okCents, toCents } from './Page';
import './party.css';

const TIMERS = [20, 30, 45, 60] as const;
const cur = (c: number) => (c / 100).toString();

/** Host-only table settings. Opens from the party room and from the table menu. */
export function SettingsSheet({ s, send, open, onClose }: { s: TableView; send: (m: ClientMsg) => void; open: boolean; onClose: () => void }) {
  const lobby = s.phase === 'lobby';
  const [chips, setChips] = useState(cur(s.settings.startingChips));
  const [secs, setSecs] = useState<20 | 30 | 45 | 60>(s.settings.turnSecs);
  const [bb, setBb] = useState(cur(s.limits.bb));
  const [name, setName] = useState(s.roomName);
  const [secret, setSecret] = useState(s.settings.secretBets.on);
  const [secretAmt, setSecretAmt] = useState(cur(s.settings.secretBets.amount));
  const [oneGame, setOneGame] = useState<GameId | null>(s.settings.oneGame ?? null);

  // Each time it opens, start from what the table has now.
  useEffect(() => {
    if (!open) return;
    setChips(cur(s.settings.startingChips)); setSecs(s.settings.turnSecs); setBb(cur(s.limits.bb));
    setName(s.roomName); setSecret(s.settings.secretBets.on); setSecretAmt(cur(s.settings.secretBets.amount));
    setOneGame(s.settings.oneGame ?? null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const problem = !okCents(chips) ? 'Starting chips must be more than 0'
    : lobby && !okCents(bb) ? 'Big blind must be more than 0'
    : secret && !okCents(secretAmt) ? 'Secret bet amount must be more than 0'
    : !name.trim() ? 'Give the room a name'
    : null;

  const save = () => {
    if (problem) return;
    const msg: ClientMsg = {
      t: 'settings', startingChips: toCents(chips), turnSecs: secs,
      secretBets: { on: secret, amount: secret ? toCents(secretAmt) : s.settings.secretBets.amount },
      oneGame,
      ...(lobby ? { bb: toCents(bb) } : {}),
    };
    send(msg);
    if (name.trim() !== s.roomName) send({ t: 'rename', name: name.trim().slice(0, 24) });
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Settings">
      <div className="m2-stack">
        <label className="m2-field">
          <span className="px-label">Room name</span>
          <input className="px-inset" value={name} maxLength={24} onChange={e => setName(e.target.value)} />
        </label>
        <MoneyField label="Starting chips" value={chips} onChange={setChips} />
        <div className="m2-field">
          <span className="px-label" id="set-timer">Turn timer</span>
          <Segmented label="Turn timer" value={secs} onChange={setSecs} options={TIMERS.map(t => ({ value: t, label: `${t}s` }))} />
        </div>
        {lobby
          ? <MoneyField label="Big blind" value={bb} onChange={setBb} hint={okCents(bb) ? `Small blind ${fmt(Math.round(toCents(bb) / 2))}` : undefined} />
          : <p className="m2-muted">Blinds are set by the dealer each round.</p>}
        <Switch label="Secret bets" checked={secret} onChange={setSecret} />
        {secret && <MoneyField label="Secret bet amount" value={secretAmt} onChange={setSecretAmt} />}
        <label className="m2-field">
          <span className="px-label">Game</span>
          <select className="px-inset" value={oneGame ?? ''} onChange={e => setOneGame((e.target.value || null) as GameId | null)}>
            <option value="">Dealer's choice</option>
            {GAMES.filter(g => g.ready).map(g => <option key={g.id} value={g.id}>One game: {g.name}</option>)}
          </select>
        </label>
        {problem && <p className="m2-problem" role="alert">{problem}</p>}
        <Button color="blue" block disabled={!!problem} onClick={save}>Save settings</Button>
      </div>
    </BottomSheet>
  );
}
