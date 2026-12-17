import { useState } from 'react';
import { fmt } from '../../../shared/types';
import type { ClientMsg, NightSummary, TableView } from '../../../shared/types';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { fmtNet } from '../../ui/format';
import { Panel } from '../../ui/Panel';
import { Swirl } from '../../ui/Swirl';
import '../styles/win.css';

export const duration = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};

export function shareText(sm: NightSummary): string {
  return [
    `${sm.roomName} · ${sm.hands} ${sm.hands === 1 ? 'hand' : 'hands'} · ${duration(sm.ms)}`,
    ...sm.ranking.map((r, i) => `${i + 1}. ${r.name} ${fmtNet(r.net).text}`),
    ...(sm.transfers.length ? ['Settle up:', ...sm.transfers.map(t => `${t.fromName} → ${t.toName} ${fmt(t.amount)}`)] : []),
  ].join('\n');
}

/** Everyone sees this when the host ends the night. Only the host can start again. */
export function EndNight({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const sm = s.summary;
  const [busy, setBusy] = useState(false);
  if (!sm) return null;
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const isHost = s.hostId === s.you;

  const share = async () => {
    const text = shareText(sm);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled: fall through to copy */ } }
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Could not copy'); }
  };
  const award = (label: string, a: { name: string } | null, detail: string) => (
    <Panel className="night-award" key={label}>
      <span className="px-label">{label}</span>
      <b>{a ? a.name : 'None'}</b>
      <span>{a ? detail : '-'}</span>
    </Panel>
  );
  const aw = sm.awards;

  return (
    <Swirl game="win" className="night-screen" fixed>
      <div className="night-wrap" role="dialog" aria-modal="true" aria-label="End of the night">
        <div className="night-head">
          <div className="px-label">{sm.roomName} · {sm.hands} {sm.hands === 1 ? 'hand' : 'hands'} · {duration(sm.ms)}</div>
          <h2 className="night-title">That's the night</h2>
        </div>
        <ol className="night-list" aria-label="Ranking">
          {sm.ranking.map((r, i) => {
            const n = fmtNet(r.net);
            return (
              <li key={r.id} className={`night-row ${i === 0 ? 'night-row--first' : ''}`}>
                <span className="night-rank">{i + 1}</span>
                <AvatarTile name={r.name} seat={seatOf(r.id)} size={24} />
                <span className="night-name">{r.id === s.you ? 'You' : r.name}</span>
                <span className={`px-num ${n.cls}`}>{n.text}</span>
              </li>
            );
          })}
        </ol>
        <Panel className="night-panel">
          <span className="px-label">Settle up</span>
          {sm.transfers.length === 0 && <span className="night-wait">All even</span>}
          {sm.transfers.map((t, i) => (
            <div key={i} className="night-pay">
              <span>{t.fromName} → {t.toName}</span>
              <span className="px-num">{fmt(t.amount)}</span>
            </div>
          ))}
        </Panel>
        <div className="night-awards">
          {award('Best hand', aw.best, aw.best?.handName ?? '')}
          {award('Hot dice', aw.hotDice, `${aw.hotDice?.rolls ?? 0} rolls`)}
          {award('Most hands', aw.mostHands, `${aw.mostHands?.hands ?? 0} ${aw.mostHands?.hands === 1 ? 'hand' : 'hands'}`)}
        </div>
        <div className="night-actions">
          <Button color="orange" block onClick={share}>Share results</Button>
          <Button color="blue" block disabled={!isHost || busy} onClick={() => { setBusy(true); send({ t: 'play_again' }); }}>Play again</Button>
          {!isHost && <div className="night-wait">Waiting for the host to start again</div>}
        </div>
      </div>
    </Swirl>
  );
}
