import { useEffect, useState } from 'react';
import { usePoker, type Poker } from './net';
import { IN_APP, useFormFactor } from './common/formFactor';
import { WebApp } from './web/WebApp';
import { LaptopOnly } from './web/LaptopOnly';
import { isPhoneOrTablet } from './common/device';
import { readName } from './common/lobby';
import { useInviteLink, useKeepAwake, type Invite } from './native';
import { Button } from './ui/Button';
import { BottomSheet } from './ui/Sheet';

const BLOCKED = !IN_APP && isPhoneOrTablet();

/**
 * The website is for laptops only; phones and tablets use the app. Both run the same screens: in the app,
 * web/app.css lays them out for a phone, a tablet or an open iPhone Duo, so turning or folding never loses a hand.
 * usePoker() lives above the switch so a resize never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  const ff = useFormFactor();
  const invite = useInviteLink(poker.state?.code, !poker.state && !poker.hasSession);
  useKeepAwake(!!poker.state);
  if (IN_APP) {
    return (
      <>
        <WebApp poker={poker} invite={invite.n} />
        <OtherParty poker={poker} invite={invite} />
        {!poker.hasSession && !poker.state && <NoConnection connected={poker.connected} />}
      </>
    );
  }
  if (BLOCKED) return <LaptopOnly why="device" />;
  return ff === 'web' ? <WebApp poker={poker} /> : <LaptopOnly why="window" />;
}

/** An invite to another party while you sit at one: nothing happens until the player chooses. */
function OtherParty({ poker, invite }: { poker: Poker; invite: Invite }) {
  const s = poker.state;
  const [going, setGoing] = useState<{ code: string; name: string } | null>(null);
  const away = !s && !poker.hasSession;
  useEffect(() => {
    if (!going || !away) return;
    setGoing(null);
    poker.join(going.code, going.name);
  }, [going, away]);
  if (!s || !invite.other || going) return null;
  return (
    <BottomSheet open onClose={invite.drop} title={`Join party ${invite.other}?`}>
      <div className="w-host-sheet">
        <p style={{ margin: 0, font: 'var(--fs-body) / 1.3 var(--font-num)' }}>You are at {s.practice ? 'a practice table' : `party ${s.code}`}. Joining {invite.other} means leaving it.</p>
        <Button block color="blue" onClick={() => {
          setGoing({ code: invite.other, name: readName() || s.seats.find(x => x.id === s.you)?.name || 'Player' });
          poker.send({ t: 'leave' });
        }}>Leave and join {invite.other}</Button>
        <Button block color="panel" onClick={invite.drop}>Stay here</Button>
      </div>
    </BottomSheet>
  );
}

/** App home without the server: say so, instead of buttons that seem dead. Waits a moment so a normal start shows nothing. */
function NoConnection({ connected }: Pick<Poker, 'connected'>) {
  const [late, setLate] = useState(false);
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    setLate(false);
    setWaking(false);
    if (connected) return;
    const t = setTimeout(() => setLate(true), 1500);
    // The free server sleeps when nobody plays; waking it can take a minute. Said only once it is clearly not a quick start.
    const w = setTimeout(() => setWaking(true), 4000);
    return () => { clearTimeout(t); clearTimeout(w); };
  }, [connected]);
  if (connected || !late) return null;
  const text = !navigator.onLine ? 'No internet connection' : waking ? 'The table server is waking up. This can take up to a minute.' : 'Connecting…';
  return <div className="reconnecting" role="status" style={{ top: 'calc(env(safe-area-inset-top) + 2px)' }}>{text}</div>;
}
