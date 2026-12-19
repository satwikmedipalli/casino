// Web Keep / Change limits step: a small centred modal, actions pinned in its footer.
import type { ClientMsg, TableView } from '../../../shared/types';
import { LIMITS_MS, bankOptions, useLimitsPrompt } from '../../common/lobby';
import { Button } from '../../ui/Button';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { Segmented } from '../../ui/Switch';
import { LobbyModal, WebMoneyField } from './lobbyKit';

/** Only the dealer sees it; everyone else sees "X is setting the limits" in the Picker band. */
export function WebLimits({ s, send, error }: { s: TableView; send: (m: ClientMsg) => void; error?: string | null }) {
  const x = useLimitsPrompt(s, send);
  if (!x.c || !x.mine) return null;
  return (
    <LobbyModal size="sm" title="Same limits?" label="Limits" onClose={x.changing ? () => x.setChanging(false) : x.keep}
      foot={!x.changing ? <>
        <Button color="blue" className="wl-grow" onClick={x.keep}>Keep</Button>
        <Button color="orange" className="wl-grow" onClick={x.open}>Change</Button>
      </> : <>
        <Button color="panel" onClick={() => x.setChanging(false)}>Back</Button>
        <Button color="blue" className="wl-grow" disabled={!!x.problem} onClick={x.deal}>Deal</Button>
      </>}>
      <div className="wl-limits">
        <p className="wl-line">{x.line}</p>
        <div className="wl-timer"><CountdownBar deadline={x.deadline} total={s.turnMsTotal || LIMITS_MS} /><Timer deadline={x.deadline} /></div>
        {x.changing && x.house && <Segmented label="Dealer" value={x.bank} onChange={x.setBank} options={bankOptions(s.practice)} />}
        {x.changing && (x.house ? (
          <div className="wl-pair">
            <WebMoneyField label="Min bet" value={x.min} onChange={x.setMin} />
            <WebMoneyField label="Max bet" value={x.max} onChange={x.setMax} />
          </div>
        ) : (
          <WebMoneyField label="Big blind" value={x.bb} onChange={x.setBb} hint={x.sbHint} />
        ))}
        {(x.problem || error) && <p className="wl-problem" role="alert">{x.problem ?? error}</p>}
      </div>
    </LobbyModal>
  );
}
