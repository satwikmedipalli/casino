import { useState } from 'react';
import { HOUSE_NAME, fmt } from '../../../shared/types';
import type { ClientMsg, TableView } from '../../../shared/types';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { fmtNet } from '../../ui/format';
import { Panel } from '../../ui/Panel';
import { Swirl } from '../../ui/Swirl';
import { HOUSE_NOTE, duration, houseShare, shareNight } from '../../common/night';
import '../styles/win.css';

/** Everyone sees this when the host ends the night. Only the host can start again. */
export function EndNight({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const sm = s.summary;
  const [busy, setBusy] = useState(false);
  if (!sm) return null;
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const isHost = s.hostId === s.you;

  const share = () => shareNight(sm, toast);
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
        <div className="night-body">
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
                <span className="night-name">{r.id === s.you ? 'You' : r.name}{r.vsHouse !== 0 && <small>{houseShare(r)}</small>}</span>
                <span className={`px-num ${n.cls}`}>{n.text}</span>
              </li>
            );
          })}
          {sm.house && (
            <li className="night-row night-row--house">
              <span className="night-rank" />
              <AvatarTile name={HOUSE_NAME} seat={0} size={24} />
              <span className="night-name">{HOUSE_NAME}<small>{HOUSE_NOTE}</small></span>
              <span className={`px-num ${fmtNet(sm.house.net).cls}`}>{fmtNet(sm.house.net).text}</span>
            </li>
          )}
        </ol>
        <Panel className="night-panel">
          <span className="px-label">{sm.house ? 'Settle up between players' : 'Settle up'}</span>
          {sm.transfers.length === 0 && <span className="night-wait">{sm.house ? 'Nobody owes anybody' : 'All even'}</span>}
          {sm.transfers.map((t, i) => (
            <div key={i} className="night-pay">
              <span>{t.fromName} → {t.toName}</span>
              <span className="px-num">{fmt(t.amount)}</span>
            </div>
          ))}
        </Panel>
        <div className="night-awards">
          {award('Best hand', aw.best, aw.best?.handName ?? '')}
          {award('Hot dice', aw.hotDice, `${aw.hotDice?.rolls ?? 0} ${aw.hotDice?.rolls === 1 ? 'roll' : 'rolls'}`)}
          {award('Most hands', aw.mostHands, `${aw.mostHands?.hands ?? 0} ${aw.mostHands?.hands === 1 ? 'hand' : 'hands'}`)}
        </div>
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
