import type { ReactNode } from 'react';
import { Swirl } from '../../ui/Swirl';
import './home.css';

/** Full-screen Arcade page: lobby swirl backdrop and one scrolling column, 480px at most. */
export function Page({ children, overlay, label }: { children: ReactNode; overlay?: boolean; label?: string }) {
  return (
    <div className={`m2-page ${overlay ? 'm2-overlay' : ''}`} role={overlay ? 'region' : undefined} aria-label={label}>
      <Swirl game="lobby" fixed={false}>
        <div className="m2-scroll"><div className="m2-col">{children}</div></div>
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
