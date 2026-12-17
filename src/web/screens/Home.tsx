// F STUB (W1 replaces): the phone Home inside the web lobby frame.
import type { Poker } from '../../net';
import { Home } from '../../phone/screens/Home';
import { WebPage } from '../WebPage';

/** Landing page (no table yet). */
export function WebHome({ poker }: { poker: Poker }) {
  return (
    <WebPage label="Casino">
      <div className="w-stub"><div className="w-stub-col"><Home poker={poker} /></div></div>
    </WebPage>
  );
}
