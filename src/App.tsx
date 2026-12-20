import { useEffect, useState } from 'react';
import { usePoker, type Poker } from './net';
import { IN_APP, useFormFactor } from './common/formFactor';
import { WebApp } from './web/WebApp';
import { LaptopOnly } from './web/LaptopOnly';
import { isPhoneOrTablet } from './common/device';
import { useInviteLink, useKeepAwake } from './native';

const BLOCKED = !IN_APP && isPhoneOrTablet();

/**
 * The website is for laptops only; phones and tablets use the app. Both run the same screens: in the app,
 * web/app.css lays them out for a phone, a tablet or an open iPhone Duo, so turning or folding never loses a hand.
 * usePoker() lives above the switch so a resize never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  const ff = useFormFactor();
  const invite = useInviteLink(poker.state?.code);
  useKeepAwake(!!poker.state);
  if (IN_APP) {
    return (
      <>
        <WebApp key={invite} poker={poker} />
        {!poker.hasSession && !poker.state && <NoConnection connected={poker.connected} />}
      </>
    );
  }
  if (BLOCKED) return <LaptopOnly why="device" />;
  return ff === 'web' ? <WebApp poker={poker} /> : <LaptopOnly why="window" />;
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
