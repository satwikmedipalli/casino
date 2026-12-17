import { GameShell } from './GameShell';
import { usePoker } from './net';
import { Home } from './screens/Home';

export function App() {
  const poker = usePoker();
  return poker.state ? <GameShell poker={poker} /> : <Home poker={poker} />;
}
