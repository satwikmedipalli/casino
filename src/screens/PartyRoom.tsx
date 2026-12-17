import { fmt } from '../../shared/types';
import type { ClientMsg, TableView } from '../../shared/types';
import { initials, shareTable } from '../util';

export function PartyRoom({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const isHost = s.hostId === s.you;
  const ready = s.seats.filter(x => x.chips > 0).length >= 2;
  return (
    <div className="sheet">
      <div className="sheet-title">Table {s.code}</div>
      <p className="muted">Send this code to your friends. Starting chips {fmt(s.startingChips)}, blinds {fmt(s.blinds.sb)}/{fmt(s.blinds.bb)}.</p>
      <button className="btn" onClick={() => shareTable(s.code, toast)}>Share invite</button>
      <ul className="players">
        {s.seats.map(x => (
          <li key={x.id}>
            <span className="avatar sm">{initials(x.name)}</span>
            {x.id === s.you ? `${x.name} (you)` : x.name}
            {x.id === s.hostId && <em>host</em>}
            {!x.connected && <em>away</em>}
          </li>
        ))}
      </ul>
      {isHost
        ? <button className="btn primary" disabled={!ready} onClick={() => send({ t: 'start' })}>
            {ready ? 'Start game' : 'Waiting for players…'}
          </button>
        : <p className="muted center">Waiting for the host to start…</p>}
    </div>
  );
}
