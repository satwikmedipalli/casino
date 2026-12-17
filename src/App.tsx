import { GameShell } from './GameShell';
import { usePoker } from './net';
import { Page480 } from './ui/layout';
import { Home } from './screens/Home';

export function App() {
  const poker = usePoker();
  return poker.state ? <GameShell poker={poker} /> : <Page480><Home poker={poker} /></Page480>;
}
