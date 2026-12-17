// F STUB (W3 replaces): the phone Blackjack screen inside the web game frame.
import { BlackjackScreen } from '../../phone/screens/Blackjack';
import { WebShell } from '../WebShell';
import type { WebScreenProps } from '../types';
import { StubRail, StubTools, stubTalk } from './stub';

export function WebBlackjack({ core, overlay, extras }: WebScreenProps) {
  const { s, talk } = core;
  return (
    <WebShell game="bj" title={core.gameName} tools={<StubTools core={core} />}
      rail={<StubRail core={core} />}
      stage={<div className="w-stub bjp-shell"><BlackjackScreen s={s} bj={s.bj!} send={core.send} talk={talk} deadline={core.deadline} docked
        onSettings={core.onSettings} onLeave={core.onLeave} /></div>}
      dock={null}
      talk={stubTalk(core)} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
