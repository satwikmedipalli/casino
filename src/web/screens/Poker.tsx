// F STUB (W2 replaces): the phone poker table inside the web game frame.
import { PokerSidebar, PokerTable } from '../../phone/screens/Poker';
import { WebShell } from '../WebShell';
import type { WebScreenProps } from '../types';
import { StubTools, stubTalk } from './stub';

export function WebPoker({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk } = core;
  return (
    <WebShell game="poker" title={core.gameName} tools={<StubTools core={core} />}
      rail={<div className="w-stub"><PokerSidebar s={s} send={send} talk={talk} onSettings={core.onSettings} /></div>}
      stage={<div className="w-stub pk-shell"><PokerTable s={s} send={send} connected={core.connected} talk={talk} layout="three"
        onSettings={core.onSettings} picked={core.picked} setPicked={core.setPicked} onTapCard={core.tapCard} /></div>}
      dock={null}
      talk={stubTalk(core)} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
