import { useEffect, useRef, useState } from 'react';
import { CHAT_MAX, QUICK_CHAT, REACTIONS } from '../shared/types';
import type { ChatMsg, ClientMsg, ReactKind, TableView } from '../shared/types';
import { sfx } from './sound';

const BUBBLE_MS = 4000;
const EMOTE_MS = 2600;
const reactionOf = (kind?: string) => REACTIONS.find(r => r.kind === kind);

/**
 * Tracks which chat lines are new: the latest one per player is "fresh" for a few seconds
 * (shown over their seat), and lines from others since the panel was last open are unread.
 */
export function useChat(chat: ChatMsg[], you: string, open: boolean) {
  const lastId = chat.at(-1)?.id ?? 0;
  const seen = useRef(lastId); // anything already there when we sat down isn't replayed
  const [readId, setReadId] = useState(lastId);
  const [fresh, setFresh] = useState<Record<string, ChatMsg>>({});

  useEffect(() => {
    const added = chat.filter(m => m.id > seen.current && !m.system);
    if (!added.length) return;
    seen.current = lastId;
    setFresh(f => {
      const next = { ...f };
      for (const m of added) next[m.from] = m;
      return next;
    });
    for (const m of added) {
      if (m.reaction) sfx.emote();
      else if (m.from !== you) sfx.message();
      window.setTimeout(() => setFresh(f => (f[m.from]?.id === m.id ? (({ [m.from]: _, ...rest }) => rest)(f) : f)),
        m.reaction ? EMOTE_MS : BUBBLE_MS);
    }
  }, [lastId]);

  useEffect(() => { if (open) setReadId(lastId); }, [open, lastId]);
  // Only other people's text messages count as unread.
  const unread = open ? 0 : chat.filter(m => m.id > readId && m.from !== you && m.text && !m.system).length;
  return { fresh, unread };
}

/** A speech bubble above a player's seat (a reaction shows as its label until the new table talk lands). */
export function SeatBubble({ m, below }: { m: ChatMsg; below?: boolean }) {
  const r = reactionOf(m.reaction);
  return <div key={m.id} className={`bubble ${below ? 'below' : ''}`}>{r ? r.label : m.text}</div>;
}

export function ChatButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return (
    <button className="pill chat-btn" aria-label="Chat" onClick={onClick}>
      💬{unread > 0 && <i className="unread">{unread > 9 ? '9+' : unread}</i>}
    </button>
  );
}

export function ChatPanel({ s, send, wide, onClose }: {
  s: TableView; send: (m: ClientMsg) => void; wide: boolean; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const lastId = s.chat.at(-1)?.id ?? 0;
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [lastId]);

  const say = (t: string) => { if (t.trim()) send({ t: 'chat', text: t }); };
  const react = (kind: ReactKind) => {
    send({ t: 'react', kind });
    if (!wide) onClose(); // on a phone the sheet hides the table, so close it to watch the emote land
  };

  return (
    <div className={`chat-panel ${wide ? 'side' : 'sheet'}`}>
      <div className="chat-head">
        <div className="sheet-title">Table talk</div>
        <button className="pill" onClick={onClose} aria-label="Close chat">✕</button>
      </div>
      <div className="chat-list" ref={listRef}>
        {s.chat.length === 0 && <p className="muted center">No messages yet. Say something, or react.</p>}
        {s.chat.map(m => {
          const r = reactionOf(m.reaction);
          const mine = m.from === s.you;
          if (m.system) return <div key={m.id} className="chat-line muted"><span>{m.text}</span></div>;
          return (
            <div key={m.id} className={`chat-line ${mine ? 'mine' : ''}`}>
              {!mine && <b>{m.name}</b>}
              {r ? <span className="chat-emote"><small>{r.label}</small></span> : <span>{m.text}</span>}
            </div>
          );
        })}
      </div>
      <div className="emote-grid">
        {REACTIONS.map(r => (
          <button key={r.kind} className="emote-btn" onClick={() => react(r.kind)} title={r.label}>
            <small>{r.label}</small>
          </button>
        ))}
      </div>
      <div className="quick-chat">
        {QUICK_CHAT.map(q => <button key={q} className="chip-btn" onClick={() => say(q)}>{q}</button>)}
      </div>
      <form className="chat-input" onSubmit={e => { e.preventDefault(); say(text); setText(''); }}>
        <input value={text} maxLength={CHAT_MAX} placeholder="Say something…" enterKeyHint="send"
          onChange={e => setText(e.target.value)} />
        <button className="btn gold" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}
