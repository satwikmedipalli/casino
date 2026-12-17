// F STUB (W4 replaces): the phone Baccarat screen inside the web game frame.
import { BaccaratScreen } from '../../phone/screens/Baccarat';
import { WebShell } from '../WebShell';
import type { WebScreenProps } from '../types';
import { StubRail, StubTools, stubTalk } from './stub';

export function WebBaccarat({ core, overlay, extras }: WebScreenProps) {
  const { s, talk } = core;
  return (
    <WebShell game="bac" title={core.gameName} tools={<StubTools core={core} />}
      rail={<StubRail core={core} />}
      stage={<div className="w-stub"><BaccaratScreen s={s} send={core.send} talk={talk} docked onSettings={core.onSettings} /></div>}
      dock={null}
      talk={stubTalk(core)} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
