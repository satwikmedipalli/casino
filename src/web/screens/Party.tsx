// F STUB (W1 replaces): the phone Party room inside the web lobby frame.
import { PartyRoom } from '../../phone/screens/PartyRoom';
import { WebPage } from '../WebPage';
import type { WebScreenProps } from '../types';

export function WebParty({ core, overlay, extras }: WebScreenProps) {
  return (
    <>
      <WebPage label="Party room">
        <div className="w-stub"><div className="w-stub-col"><PartyRoom s={core.s} send={core.send} toast={core.toast} /></div></div>
      </WebPage>
      {overlay}
      {extras}
    </>
  );
}
