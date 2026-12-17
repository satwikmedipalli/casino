import type { Poker } from '../net';
import { PhoneShell } from './PhoneShell';
import { Page480 } from './layout';
import { Home } from './screens/Home';
import './layout.css';

/** The phone front end (< 900px): Home until you have a table, then the phone game shell. */
export function PhoneApp({ poker }: { poker: Poker }) {
  return poker.state ? <PhoneShell poker={poker} /> : <Page480><Home poker={poker} /></Page480>;
}
