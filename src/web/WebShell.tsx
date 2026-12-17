import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Swirl } from '../ui/Swirl';
import './type.css';
import './shell.css';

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
  useEffect(() => {
    if (!talkOpen || !onTalkClose) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onTalkClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [talkOpen, onTalkClose]);
  return (
    <Swirl game={p.game} className="w-root">
      <div className={`w-shell w-shell--${p.game} ${talkOpen ? 'w-shell--talk-open' : ''}`}>
        <header className="w-head">
          <div className="w-head-title">
            <h1 className="px-title">{p.title}</h1>
            {p.sub && <div className="w-head-sub">{p.sub}</div>}
          </div>
          <div className="w-head-banner">{p.banner}</div>
          <div className="w-head-tools">{p.tools}</div>
        </header>
        <aside className="w-rail" aria-label="Table info">{p.rail}</aside>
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
