import { useCallback, useEffect, useRef, useState } from 'react';
import { CHAT_MAX, QUICK_CHAT, REACTIONS } from '../shared/types';
import type { ChatMsg, ClientMsg, ReactKind, TableView } from '../shared/types';
import { AvatarTile } from './ui/Avatar';
import { Button, IconButton } from './ui/Button';
import { ReactionTile } from './ui/Icon';
import { BottomSheet } from './ui/Sheet';
import { SpeechBubble } from './ui/SpeechBubble';
import { Switch } from './ui/Switch';
import { useReducedMotion } from './ui/motion';
import { sfx } from './sound';
import './phone/styles/talk.css';

const BUBBLE_MS = 4000;
const POP_MS = 2400;
const MUTE_KEY = 'casino.mute';

export interface ReactionEvent { from: string; kind: ReactKind; at: number }
export interface Pop { key: number; from: string; kind: ReactKind }

export interface Talk {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  /** Mark everything read (the docked column calls this: it is always open). */
  markRead: () => void;
  muted: boolean;
  setMuted: (v: boolean) => void;
  /** Unread text messages from other people (reactions and system lines never count). */
  unread: number;
  /** The latest text per player, for 4 seconds (empty while muted, except your own). */
  fresh: Record<string, ChatMsg>;
  pops: Pop[];
  s: TableView;
  send: (m: ClientMsg) => void;
}

const loadMuted = () => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } };

/**
 * All table-talk state in one place: sheet open/closed, mute (device only, saved), unread count,
 * short-lived feed bubbles and reaction pops. `onReaction` is `poker.onReaction` from net.ts.
 */
export function useTableTalk(
  s: TableView, send: (m: ClientMsg) => void,
  onReaction?: (fn: (r: ReactionEvent) => void) => () => void,
): Talk {
  const [open, setOpen] = useState(false);
  const [muted, setMutedState] = useState(loadMuted);
  const [readId, setReadId] = useState(() => s.chat.at(-1)?.id ?? 0);
  const [fresh, setFresh] = useState<Record<string, ChatMsg>>({});
  const [pops, setPops] = useState<Pop[]>([]);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const youRef = useRef(s.you);
  youRef.current = s.you;
  const seen = useRef(s.chat.at(-1)?.id ?? 0);
  const popKey = useRef(0);

  const setMuted = useCallback((v: boolean) => {
    setMutedState(v);
    try { localStorage.setItem(MUTE_KEY, v ? '1' : '0'); } catch { /* private mode */ }
  }, []);

  const lastId = s.chat.at(-1)?.id ?? 0;
  useEffect(() => {
    if (lastId < seen.current) seen.current = lastId; // chat was wiped (Play again)
    const added = s.chat.filter(m => m.id > seen.current && m.text && !m.system);
    seen.current = lastId;
    if (!added.length) return;
    for (const m of added) {
      const mine = m.from === youRef.current;
      if (mutedRef.current && !mine) continue;
      if (!mine) sfx.message();
      setFresh(f => ({ ...f, [m.from]: m }));
      window.setTimeout(() => setFresh(f => (f[m.from]?.id === m.id ? (({ [m.from]: _, ...rest }) => rest)(f) : f)), BUBBLE_MS);
    }
  }, [lastId]);

  useEffect(() => {
    if (!onReaction) return;
    return onReaction(r => {
      if (mutedRef.current && r.from !== youRef.current) return;
      if (r.from !== youRef.current) sfx.emote();
      const key = ++popKey.current;
      setPops(p => [...p.slice(-3), { key, from: r.from, kind: r.kind }]);
      window.setTimeout(() => setPops(p => p.filter(x => x.key !== key)), POP_MS);
    });
  }, [onReaction]);

  useEffect(() => { if (open) setReadId(lastId); }, [open, lastId]);
  const unread = open ? 0 : s.chat.filter(m => m.id > readId && m.from !== s.you && m.text && !m.system).length;

  return { open, setOpen, toggle: () => setOpen(!open), markRead: () => setReadId(lastId), muted, setMuted, unread, fresh, pops, s, send };
}

/** Chat button for a game header (purple, unread badge). */
export function ChatButton({ talk }: { talk: Talk }) {
  return <IconButton icon="chat" label="Chat" color="purple" badge={talk.unread} onClick={talk.toggle} />;
}

/** React button for a game header (orange). Opens the same sheet, so the grid is one tap away. */
export function ReactButton({ talk }: { talk: Talk }) {
  return <IconButton icon="smiley" label="React" color="orange" onClick={() => talk.setOpen(true)} />;
}

/** A short speech bubble for the end of a player's feed line. Shows for 4s, hidden by Mute. */
export function FeedBubble({ talk, playerId, below }: { talk: Talk; playerId: string; below?: boolean }) {
  const m = talk.fresh[playerId];
  if (!m) return null;
  return <SpeechBubble key={m.id} tail="left" className={`talk-feed-bubble ${below ? 'below' : ''}`}>{m.text}</SpeechBubble>;
}

/** Reaction pops over the table: sender tile + reaction tile with a spring. Mount once per game screen. */
export function ReactionLayer({ talk }: { talk: Talk }) {
  const reduced = useReducedMotion();
  return (
    <div className="talk-pops" aria-live="polite">
      {talk.pops.map((p, i) => {
        const seat = Math.max(0, talk.s.seats.findIndex(x => x.id === p.from));
        const name = talk.s.seats[seat]?.name ?? '';
        return (
          <div key={p.key} className={`talk-pop ${reduced ? 'still' : ''}`} style={{ '--slot': i } as React.CSSProperties}>
            <AvatarTile name={name} seat={seat} size={32} />
            <ReactionTile kind={p.kind} scale={3} pop={!reduced} />
            <span className="talk-sr">{name} reacts {REACTIONS.find(r => r.kind === p.kind)?.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function TalkBody({ talk, docked }: { talk: Talk; docked: boolean }) {
  const { s, send } = talk;
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const lastId = s.chat.at(-1)?.id ?? 0;
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [lastId]);

  const say = (t: string) => { if (t.trim()) send({ t: 'chat', text: t }); };
  const react = (kind: ReactKind) => {
    send({ t: 'react', kind });
    // The sheet stays open (send several in a row); the pop shows above it (talk.css .talk-pops).
  };
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));

  return (
    <div className="talk-body">
      <Switch label="Mute others" checked={talk.muted} onChange={talk.setMuted} />
      <div className="talk-reacts" role="group" aria-label="Reactions">
        {REACTIONS.map(r => <ReactionTile key={r.kind} kind={r.kind} scale={2} onClick={() => react(r.kind)} />)}
      </div>
      <div className="talk-log px-inset" ref={listRef} role="log" aria-label="Messages">
        {s.chat.length === 0 && <p className="talk-empty">Nothing yet. Say something, or react.</p>}
        {s.chat.map(m => {
          if (m.system) return <div key={m.id} className="talk-sys">{m.text}</div>;
          const mine = m.from === s.you;
          const label = m.reaction ? REACTIONS.find(r => r.kind === m.reaction)?.label : null;
          return (
            <div key={m.id} className={`talk-line ${mine ? 'mine' : ''}`}>
              {!mine && <AvatarTile name={m.name} seat={seatOf(m.from)} size={24} />}
              <div className="talk-msg">
                {!mine && <span className="px-label">{m.name}</span>}
                {label ? <ReactionTile kind={m.reaction!} scale={1} className="talk-mini" /> : <span className="talk-text">{m.text}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="talk-quick">
        {QUICK_CHAT.map(q => <Button key={q} size="sm" color="panel" onClick={() => say(q)}>{q}</Button>)}
      </div>
      <form className="talk-input" onSubmit={e => { e.preventDefault(); say(text); setText(''); }}>
        <input className="px-inset" value={text} maxLength={CHAT_MAX} placeholder="Say something" aria-label="Message"
          enterKeyHint="send" autoComplete="off" onChange={e => setText(e.target.value)} />
        <Button color="blue" size="sm" type="submit" disabled={!text.trim()}>Send</Button>
      </form>
    </div>
  );
}

export type TalkAs = 'docked' | 'slideover' | 'sheet';

/**
 * The Table talk panel. `as` matches LayoutShell: 'docked' is the always-open laptop column (no close button),
 * 'slideover' is the same panel with a close button inside the layout's slide-over, 'sheet' is the phone bottom sheet.
 */
export function TableTalk({ talk, as = 'sheet' }: { talk: Talk; as?: TalkAs }) {
  const lastId = talk.s.chat.at(-1)?.id ?? 0;
  const docked = as === 'docked';
  const { markRead } = talk;
  useEffect(() => { if (docked) markRead(); }, [docked, lastId]);
  if (as === 'sheet') {
    return (
      <BottomSheet open={talk.open} onClose={() => talk.setOpen(false)} title="Table talk" className="talk-sheet">
        <TalkBody talk={talk} docked={false} />
      </BottomSheet>
    );
  }
  return (
    <section className={`talk-docked px-panel talk-${as}`} aria-label="Table talk">
      <div className="talk-docked-head">
        <h2 className="px-title talk-docked-title">Table talk</h2>
        {!docked && <IconButton icon="close" label="Close" className="talk-close" onClick={() => talk.setOpen(false)} />}
      </div>
      <TalkBody talk={talk} docked={docked} />
    </section>
  );
}
