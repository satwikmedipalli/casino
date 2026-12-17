import { useState } from 'react';
import type { Poker } from '../../net';
import { CardView } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Button } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { fmt } from '../../../shared/types';
import { Page } from './Page';

const NAME_KEY = 'poker.name';
const readName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const saveName = (n: string) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode */ } };

const START_CHIPS = 1000; // 10.00, the default; the host changes it in Settings
const START_BB = 20;
const PRACTICE_BOTS = 4;

function Hero() {
  return (
    <header className="m2-hero">
      <div className="m2-hero-art" aria-hidden="true">
        <CardView card="As" width={70} className="h1" tilt={false} />
        <CardView card="Qc" width={78} className="h2" ring tilt={false} />
        <CardView card="Kh" width={70} className="h3" tilt={false} />
        <Chip cents={100} size={34} className="c1" />
        <Chip cents={500} size={34} className="c2" />
      </div>
      <h1 className="m2-logo" aria-label="Casino">CASINO</h1>
      <p className="m2-tagline">Cards and dice with your crew</p>
    </header>
  );
}

export function Home({ poker }: { poker: Poker }) {
  const [name, setName] = useState(readName);
  const [code, setCode] = useState(() => (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));

  if (poker.hasSession && !poker.state) {
    return (
      <Page>
        <Hero />
        <p className="m2-muted m2-center" role="status">{poker.connected ? 'Rejoining your table…' : 'Connecting…'}</p>
        <button className="m2-link" onClick={() => { localStorage.removeItem('poker.session'); location.reload(); }}>Start over</button>
      </Page>
    );
  }

  const nameOk = name.trim().length > 0;
  const go = (bots?: number) => {
    if (!nameOk) return;
    saveName(name.trim());
    poker.create(name.trim(), START_CHIPS, START_BB, bots);
  };
  const join = () => {
    if (!nameOk || code.length !== 4) return;
    saveName(name.trim());
    poker.join(code, name.trim());
  };

  return (
    <Page>
      <Hero />

      <Panel>
        <label className="m2-field">
          <span className="px-label">Your name</span>
          <input className="px-inset" value={name} maxLength={14} autoComplete="nickname" placeholder="What should the table call you?"
            onChange={e => setName(e.target.value)} />
        </label>
      </Panel>

      <div className="m2-stack">
        <Button color="blue" block disabled={!nameOk} onClick={() => go()}>Start a party</Button>
        <div className="m2-row">
          <label className="m2-field" style={{ flex: '1 1 auto' }}>
            <span className="px-label" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Party code</span>
            <input className="px-inset m2-code-input" value={code} maxLength={4} placeholder="CODE" autoCapitalize="characters" autoComplete="off"
              onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              onKeyDown={e => { if (e.key === 'Enter') join(); }} />
          </label>
          <Button color="orange" disabled={!nameOk || code.length !== 4} onClick={join}>Join</Button>
        </div>
        <Button color="panel" block disabled={!nameOk} onClick={() => go(PRACTICE_BOTS)}>Practice with bots</Button>
      </div>

      <p className="m2-muted m2-center">Everyone starts with {fmt(START_CHIPS)} in chips</p>

      <footer className="m2-credits">
        Made by Satwik Medipalli<br />
        <a href="https://satwikmedipalli.dev" target="_blank" rel="noreferrer">Portfolio</a> ·{' '}
        <a href="https://github.com/satwikmedipalli" target="_blank" rel="noreferrer">GitHub</a> ·{' '}
        <a href="https://linkedin.com/in/medipalli-satwik" target="_blank" rel="noreferrer">LinkedIn</a>
      </footer>

      {poker.error && <div className="m2-toast" role="alert" onClick={poker.clearError}>{poker.error}</div>}
    </Page>
  );
}
