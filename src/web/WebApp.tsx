import type { Poker } from '../net';
import { useTableCore } from '../common/useTableCore';
import { useLeagueLink } from '../common/useLeagueLink';
import { WebHome } from './screens/Home';
import { WebParty } from './screens/Party';
import { WebPicker } from './screens/Picker';
import { WebPoker } from './screens/Poker';
import { WebBlackjack } from './screens/Blackjack';
import { WebBaccarat } from './screens/Baccarat';
import { WebCraps } from './screens/Craps';
import { WebExtras, WebOverlay, useHouseSounds } from './screens/Overlays';
import type { WebScreenProps } from './types';

/** The web front end (>= 900px). No table yet: the landing page. */
export function WebApp({ poker, invite }: { poker: Poker; invite?: number }) {
  return poker.state ? <WebTable poker={poker} /> : <WebHome poker={poker} invite={invite} />;
}

/** State router: bj / bac / craps → their screens; lobby → Party; choosing → Picker; else → Poker. */
function WebTable({ poker }: { poker: Poker }) {
  const core = useTableCore(poker);
  const s = core.s;
  useLeagueLink(poker);
  useHouseSounds(core);
  const p: WebScreenProps = { core, poker, overlay: <WebOverlay core={core} />, extras: <WebExtras core={core} poker={poker} /> };
  if (s.bj) return <WebBlackjack {...p} />;
  if (s.bac) return <WebBaccarat {...p} />;
  if (s.craps) return <WebCraps {...p} />;
  if (s.phase === 'lobby') return <WebParty {...p} />;
  // The dealer's pick (also right after a poker hand) is its own full page on web.
  if (s.phase === 'choosing') return <WebPicker {...p} />;
  return <WebPoker {...p} />;
}
