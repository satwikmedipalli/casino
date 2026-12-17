// F STUB (W1 replaces, incl. Setup.tsx / Limits.tsx): the phone Picker inside the web lobby frame.
import { Picker } from '../../phone/screens/Picker';
import { WebPage } from '../WebPage';
import type { WebScreenProps } from '../types';

export function WebPicker({ core, poker, overlay, extras }: WebScreenProps) {
  return (
    <>
      <WebPage label="Pick the game">
        <div className="w-stub"><div className="w-stub-col"><Picker s={core.s} send={core.send} error={poker.error} /></div></div>
      </WebPage>
      {overlay}
      {extras}
    </>
  );
}
