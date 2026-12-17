// F STUB helpers: deleted once W1-W6 replace every stub screen.
import { fmt } from '../../../shared/types';
import type { TableCore } from '../../common/useTableCore';
import { TableTalk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { useTalkDocked } from '../WebShell';
import { WebHostMenu } from './Overlays';

/** Players list for the rail. */
export function StubRail({ core }: { core: TableCore }) {
  const { s } = core;
  return (
    <ul className="w-rail-players">
      {s.seats.map((x, i) => (
        <li key={x.id} className={`px-panel ${x.id === s.toAct ? 'acting' : ''}`}>
          <AvatarTile name={x.name} seat={i} size={28} />
          <span className="px-label">{x.id === s.you ? 'You' : x.name}</span><b className="px-num">{fmt(x.chips)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Header tools: host menu, Chat (< 1280 only), Leave. */
export function StubTools({ core }: { core: TableCore }) {
  const docked = useTalkDocked();
  return (
    <>
      <WebHostMenu s={core.s} send={core.send} onSettings={core.onSettings} />
      {!docked && <IconButton icon="chat" label="Chat" color="purple" badge={core.talk.unread} onClick={core.talk.toggle} />}
      <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
    </>
  );
}

export const stubTalk = (core: TableCore) => <TableTalk talk={core.talk} as="docked" />;
