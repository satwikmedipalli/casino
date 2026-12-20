import { useEffect, useState } from 'react';
import { usePoker, type Poker } from './net';
import { useFormFactor } from './common/formFactor';
import { PhoneApp } from './phone/PhoneApp';
import { WebApp } from './web/WebApp';
import { LaptopOnly } from './web/LaptopOnly';
import { isNativeApp, isPhoneOrTablet } from './common/device';
import { useInviteLink, useKeepAwake } from './native';

const APP = isNativeApp();
const BLOCKED = !APP && isPhoneOrTablet();

/**
 * The website is for laptops only; the phone front end runs only inside the iPhone/iPad app, where a
 * screen wide enough for the laptop layout (iPad sideways, iPhone Duo open and sideways) shows that one.
 * usePoker() lives above the switch so a resize never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  const ff = useFormFactor();
  const invite = useInviteLink(poker.state?.code);
  useKeepAwake(!!poker.state);
  if (APP) {
    return (
      <>
        {ff === 'web' ? <WebApp key={invite} poker={poker} /> : <PhoneApp key={invite} poker={poker} />}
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
  useEffect(() => {
    setLate(false);
    if (connected) return;
    const t = setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(t);
  }, [connected]);
  if (connected || !late) return null;
  return <div className="reconnecting" role="status">{navigator.onLine ? 'Connecting…' : 'No internet connection'}</div>;
}
