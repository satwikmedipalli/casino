import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IN_APP, useCompact } from '../common/formFactor';
import { IconButton } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Swirl } from '../ui/Swirl';
import './type.css';
import './shell.css';
import './app.css';

export type WebGame = 'poker' | 'bj' | 'bac' | 'craps';

/** True at 1280px and wider: Table talk is a docked column (no Chat button needed). */
export function useTalkDocked(): boolean {
  const q = '(min-width: 1280px)';
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return on;
}

/** How Table talk sits in the shell. In the app the slide-over covers a phone, so it always has a Close button. */
export function useTalkAs(narrow: 'docked' | 'slideover' = 'docked'): 'docked' | 'slideover' {
  return useTalkDocked() ? 'docked' : IN_APP ? 'slideover' : narrow;
}

/**
 * Sets --stage-w / --stage-h (px numbers, unitless) on the element from its own box,
 * so content inside can size from the felt, e.g. calc(var(--stage-w) * 1px / 6.5).
 */
export function useStageVars<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => {
      el.style.setProperty('--stage-w', String(Math.round(el.clientWidth)));
      el.style.setProperty('--stage-h', String(Math.round(el.clientHeight)));
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return ref;
}

export interface WebShellProps {
  /** Backdrop + felt colour. */
  game: WebGame;
  /** Header left: game name. */
  title: ReactNode;
  /** Header left, second line: variant · limits. */
  sub?: ReactNode;
  /** Header centre: <TurnBanner> (shown as one compact line). */
  banner?: ReactNode;
  /** Header right: Host, Settings, Chat (only < 1280, see useTalkDocked), Leave. */
  tools?: ReactNode;
  /** Left rail: players, pot / limits, This round feed, last result. Overflow hidden; give the feed its own scroller. */
  rail: ReactNode;
  /** The felt. Fills its cell; --stage-w / --stage-h are set on .w-stage. */
  stage: ReactNode;
  /** Action dock: ALWAYS visible, never inside a scroller. Put a status line here when it isn't your action. */
  dock: ReactNode;
  /** <TableTalk talk={talk} as="docked" />: right column at >= 1280, slide-over below. */
  talk: ReactNode;
  /** 900-1279 only: slide-over open state (talk.open) and close (talk.setOpen(false)). */
  talkOpen?: boolean;
  onTalkClose?: () => void;
  /** BigWin / EndNight / big modals: covers rail + stage + dock; talk stays visible. */
  overlay?: ReactNode;
  /** Toasts, Reconnecting, SecretBanner, sheets: rendered last, outside the grid. */
  children?: ReactNode;
}

/** The web game frame: fills any window exactly (no document scroll), designed backdrop in the gaps only. */
export function WebShell(p: WebShellProps) {
  const stageRef = useStageVars<HTMLDivElement>();
  const { talkOpen, onTalkClose } = p;
  // App on a phone: the rail is one strip under the banner; its button opens the whole rail over the table.
  const compact = useCompact();
  const [railOpen, setRailOpen] = useState(false);
  const rail = compact && railOpen;
  const more = (
    <button type="button" className="w-rail-more" aria-label="Show the whole table" aria-expanded={railOpen} onClick={() => setRailOpen(true)}>
      <Icon name="list" scale={2} />
    </button>
  );
  useEffect(() => {
    if (!talkOpen || !onTalkClose) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onTalkClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [talkOpen, onTalkClose]);
  return (
    <Swirl game={p.game} className="w-root">
      <div className={`w-shell w-shell--${p.game} ${talkOpen ? 'w-shell--talk-open' : ''} ${rail ? 'w-shell--rail-open' : ''}`}>
        <header className="w-head">
          <div className="w-head-title">
            <h1 className="px-title">{p.title}</h1>
            {p.sub && <div className="w-head-sub">{p.sub}</div>}
          </div>
          <div className="w-head-banner">{p.banner}</div>
          <div className="w-head-tools">{compact && more}{p.tools}</div>
        </header>
        {rail && <div className="w-rail-backdrop" onClick={() => setRailOpen(false)} aria-hidden="true" />}
        <aside className="w-rail" aria-label="Table info">
          {rail && <div className="w-rail-head"><div className="w-rail-title"><h2 className="px-title">{p.title}</h2>{p.sub && <p className="w-head-sub">{p.sub}</p>}</div><IconButton icon="close" label="Close" onClick={() => setRailOpen(false)} /></div>}
          {p.rail}
        </aside>
        {compact && p.game === 'craps' && more}
        <main className="w-stage" ref={stageRef}><div className="w-stage-inner">{p.stage}</div></main>
        <div className="w-dock" role="group" aria-label="Your actions">{p.dock}</div>
        {talkOpen && <div className="w-talk-backdrop" onClick={onTalkClose} aria-hidden="true" />}
        <aside className="w-talk" aria-label="Table talk">{p.talk}</aside>
        {p.overlay && <div className="w-overlay">{p.overlay}</div>}
      </div>
      {p.children}
    </Swirl>
  );
}
