import { usePoker } from './net';
import { useFormFactor } from './common/formFactor';
import { PhoneApp } from './phone/PhoneApp';
import { WebApp } from './web/WebApp';
import { LaptopOnly } from './web/LaptopOnly';
import { isNativeApp, isPhoneOrTablet } from './common/device';

const APP = isNativeApp();
const BLOCKED = !APP && isPhoneOrTablet();

/**
 * The website is for laptops only; the phone front end runs only inside the iPhone/iPad app.
 * usePoker() lives above the switch so a resize never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  const ff = useFormFactor();
  if (APP) return <PhoneApp poker={poker} />;
  if (BLOCKED) return <LaptopOnly why="device" />;
  return ff === 'web' ? <WebApp poker={poker} /> : <LaptopOnly why="window" />;
}
