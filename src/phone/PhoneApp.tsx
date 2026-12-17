import type { Poker } from '../net';
import { PhoneShell } from './PhoneShell';
import { Home } from './screens/Home';
import './layout.css';

/** The phone front end (< 900px): Home until you have a table, then the phone game shell. Home's own column caps at 480; its backdrop spans the screen. */
export function PhoneApp({ poker }: { poker: Poker }) {
  return poker.state ? <PhoneShell poker={poker} /> : <Home poker={poker} />;
}
