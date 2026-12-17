// F STUB (W5 replaces): the phone Craps screen inside the web game frame.
import { CrapsScreen } from '../../phone/screens/Craps';
import { WebShell } from '../WebShell';
import type { WebScreenProps } from '../types';
import { StubRail, StubTools, stubTalk } from './stub';

export function WebCraps({ core, overlay, extras }: WebScreenProps) {
  const { s, talk } = core;
  return (
    <WebShell game="craps" title={core.gameName} tools={<StubTools core={core} />}
      rail={<StubRail core={core} />}
      stage={<div className="w-stub"><CrapsScreen s={s} c={s.craps!} me={core.me} send={core.send} talk={talk} docked
        onSettings={core.onSettings} onLeave={core.onLeave} /></div>}
      dock={null}
      talk={stubTalk(core)} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
