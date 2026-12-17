import type { ReactNode } from 'react';
import { Swirl } from '../../ui/Swirl';
import './home.css';

/**
 * Full-screen Arcade page: lobby swirl backdrop and one scrolling column, 480px at most.
 * `foot` is pinned to the bottom of the screen (Back + Deal), never inside the scroller.
 */
export function Page({ children, overlay, label, foot, className = '' }: { children: ReactNode; overlay?: boolean; label?: string; foot?: ReactNode; className?: string }) {
  return (
    <div className={`m2-page ${overlay ? 'm2-overlay' : ''} ${foot ? 'm2-page--foot' : ''} ${className}`} role={overlay ? 'region' : undefined} aria-label={label}>
      <Swirl game="lobby" fixed={false}>
        <div className="m2-scroll"><div className="m2-col">{children}</div></div>
        {foot && <div className="m2-foot"><div className="m2-row m2-foot-col">{foot}</div></div>}
      </Swirl>
    </div>
  );
}

export { toCents, okCents, deadlineOf } from '../../common/money';

/** A labelled money field in an inset well. */
export function MoneyField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="m2-field">
      <span className="px-label">{label}</span>
      <input className="px-inset" inputMode="decimal" value={value} onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, ''))} />
      {hint && <small className="m2-hint">{hint}</small>}
    </label>
  );
}

/** Credits + profile links (Home and Party room). */
export function Credits() {
  return (
    <footer className="m2-credits">
      Made by Satwik Medipalli<br />
      <a href="https://satwikmedipalli.dev" target="_blank" rel="noreferrer">Portfolio</a> ·{' '}
      <a href="https://github.com/satwikmedipalli" target="_blank" rel="noreferrer">GitHub</a> ·{' '}
      <a href="https://linkedin.com/in/medipalli-satwik" target="_blank" rel="noreferrer">LinkedIn</a>
    </footer>
  );
}
