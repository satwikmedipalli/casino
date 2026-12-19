import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A small tag whose detail opens on tap (touch) as well as on hover (mouse), e.g. the "+2" bettors
 * list on a bet spot. Safe inside a button: the tap is stopped so it never places a bet. Touch opens it on
 * pointerdown, which still fires inside a disabled button (click does not). The detail is drawn on the page
 * itself and kept on screen, so a spot that hides its overflow never cuts it.
 */
export function TapTip({ tip, className = '', children }: { tip: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const t = setTimeout(() => setOpen(false), 4000);
    document.addEventListener('pointerdown', away);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', away); };
  }, [open]);
  const pop = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const at = ref.current?.getBoundingClientRect();
    const el = pop.current;
    if (!open || !at || !el) return;
    const left = at.left + at.width / 2 - el.offsetWidth / 2;
    const above = at.top - el.offsetHeight - 8;
    el.style.left = `${Math.max(8, Math.min(left, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${above >= 8 ? above : at.bottom + 8}px`;
  }, [open, tip]);
  const toggle = (e: React.SyntheticEvent) => { e.stopPropagation(); e.preventDefault(); setOpen(o => !o); };
  return (
    <span ref={ref} className={`px-taptip ${open ? 'open' : ''} ${className}`} role="button" tabIndex={0}
      aria-label={tip} aria-expanded={open}
      onPointerDown={e => { if (e.pointerType !== 'mouse') toggle(e); }}
      onClick={e => { e.stopPropagation(); e.preventDefault(); }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setOpen(true); }} onPointerLeave={e => { if (e.pointerType === 'mouse') setOpen(false); }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') toggle(e); }}>
      {children}
      {open && createPortal(<span ref={pop} className="px-taptip-pop" role="tooltip">{tip}</span>, document.body)}
    </span>
  );
}
