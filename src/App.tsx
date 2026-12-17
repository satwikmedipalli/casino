import { usePoker } from './net';
import { useFormFactor } from './common/formFactor';
import { PhoneApp } from './phone/PhoneApp';
import { WebApp } from './web/WebApp';

/**
 * One connection for both front ends: usePoker() lives here, above the switch, so crossing
 * 900px (resize, rotate) only swaps the view and never drops the socket or the session.
 */
export function App() {
  const poker = usePoker();
  return useFormFactor() === 'web' ? <WebApp poker={poker} /> : <PhoneApp poker={poker} />;
}
