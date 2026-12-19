import { usePoker } from './net';
import { IN_APP, useFormFactor } from './common/formFactor';
import { WebApp } from './web/WebApp';
import { LaptopOnly } from './web/LaptopOnly';
import { isPhoneOrTablet } from './common/device';

const BLOCKED = !IN_APP && isPhoneOrTablet();

/**
 * The website is for laptops only; phones and tablets use the app. Both run the same screens: in the app,
 * web/app.css lays them out for a phone, a tablet or an open iPhone Duo, so turning or folding never loses a hand.
 * usePoker() lives above the switch so a resize never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  const ff = useFormFactor();
  if (IN_APP) return <WebApp poker={poker} />;
  if (BLOCKED) return <LaptopOnly why="device" />;
  return ff === 'web' ? <WebApp poker={poker} /> : <LaptopOnly why="window" />;
}
