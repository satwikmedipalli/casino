import { useEffect, useState, type ReactNode } from 'react';

/** phone: under 900. two: 900-1279 (chat is a slide-over). three: 1280 and wider (chat docked). */
export type LayoutMode = 'phone' | 'two' | 'three';

const modeNow = (): LayoutMode => {
  if (typeof window === 'undefined') return 'phone';
  const w = window.innerWidth;
  return w >= 1280 ? 'three' : w >= 900 ? 'two' : 'phone';
};

export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(modeNow);
  useEffect(() => {
    const on = () => setMode(modeNow());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return mode;
}

/**
 * Responsive shell for game screens. Slots:
 *  - sidebar: left column (three, two). Poker sidebar, or header info + players for house games.
 *  - children: the game, centered, at most 640px.
 *  - talk: Table talk. Called with the mode it should render in: 'docked' (right column, always open),
 *    'slideover' (900-1279, only when talkOpen) or 'sheet' (phone, only when talkOpen).
 * Phone layout is a plain column, identical to before.
 */
export function LayoutShell({ mode, className = '', style, sidebar, talk, talkOpen, onTalkClose, children }: {
  mode: LayoutMode; className?: string; style?: React.CSSProperties;
  sidebar?: ReactNode;
  talk?: (as: 'docked' | 'slideover' | 'sheet') => ReactNode;
  talkOpen: boolean; onTalkClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (mode !== 'two' || !talkOpen) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onTalkClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [mode, talkOpen, onTalkClose]);
  return (
    <div className={`screen l-shell l-${mode} ${className}`} style={style}>
      {mode !== 'phone' && <aside className="l-sidebar" aria-label="Table info">{sidebar}</aside>}
      <div className="l-center">{children}</div>
      {mode === 'three' && <aside className="l-talk" aria-label="Table talk">{talk?.('docked')}</aside>}
      {mode === 'two' && talkOpen && (
        <div className="l-slideover">
          <div className="l-slideover-backdrop" onClick={onTalkClose} aria-hidden="true" />
          <div className="l-slideover-panel" role="dialog" aria-label="Table talk">{talk?.('slideover')}</div>
        </div>
      )}
      {mode === 'phone' && talkOpen && talk?.('sheet')}
    </div>
  );
}

/** Centers a 480px column on laptop (Home, Party room, Picker). */
export function Page480({ children }: { children: ReactNode }) {
  return <div className="l-page480">{children}</div>;
}
