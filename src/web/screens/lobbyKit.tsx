// Small pieces shared by the web lobby screens (Home, Party, Picker, Setup, Limits). Web only.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import '../lobby.css';

/** Window size, updated on resize: numeric sizes for blocks that take a px number (CardView, Icon scale, AvatarTile). */
export function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Centred web modal (setup sheets, limits, leave): head, body, footer pinned at the bottom so
 * the actions are always on screen. Esc / backdrop close when `onClose` is given; focus is trapped.
 */
export function LobbyModal({ title, sub, onClose, foot, children, size = 'lg', label }: {
  title: ReactNode; sub?: ReactNode; onClose?: () => void; foot: ReactNode; children?: ReactNode;
  size?: 'lg' | 'sm'; label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    (box?.querySelector<HTMLElement>(FOCUSABLE) ?? box)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeRef.current) { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const a = items[0], z = items[items.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, []);
  return (
    <div className="wl-modal-wrap">
      <div className="wl-modal-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className={`wl-modal wl-modal--${size} px-panel`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-label={label} tabIndex={-1}>
        <div className="wl-modal-head">
          <div className="wl-modal-titles">
            <h2 id={titleId} className="px-title">{title}</h2>
            {sub && <p className="wl-modal-sub">{sub}</p>}
          </div>
        </div>
        {children && <div className="wl-modal-body">{children}</div>}
        <div className="wl-modal-foot">{foot}</div>
      </div>
    </div>
  );
}

/** A labelled money field in an inset well (web sizes). */
export function WebMoneyField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <label className="wl-field">
      <span className="px-label">{label}</span>
      <input className="px-inset" inputMode="decimal" value={value} onChange={e => onChange(e.target.value.replace(/[^0-9.]/g, ''))} />
      {hint && <small className="wl-hint">{hint}</small>}
    </label>
  );
}

/** Vertical radio list (variations): one big row per option, the chosen one in yellow. */
export function OptionList<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="wl-options" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value}
          className={`wl-option ${o.value === value ? 'on' : ''}`} onClick={() => onChange(o.value)}>
          <span className="wl-option-dot" aria-hidden="true" />{o.label}
        </button>
      ))}
    </div>
  );
}

/** A titled column inside a modal or page block. */
export function Block({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`wl-block ${className}`}>
      <h3 className="px-label wl-block-title">{title}</h3>
      {children}
    </section>
  );
}
