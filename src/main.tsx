import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/fonts';
import './ui/tokens.css';
import './ui/blocks.css';
import './styles.css';
import { installTabletViewport } from './common/tabletViewport';
import { installNative } from './native';

installTabletViewport();
installNative();

// /preview shows the Arcade design system. It ships in production but nothing links to it.
const Preview = lazy(() => import('./phone/screens/Preview').then((m) => ({ default: m.Preview })));
const root = location.pathname.replace(/\/+$/, '') === '/preview'
  ? <Suspense fallback={null}><Preview /></Suspense>
  : <App />;

createRoot(document.getElementById('root')!).render(<StrictMode>{root}</StrictMode>);
