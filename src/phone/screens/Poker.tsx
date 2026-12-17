import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { GAMES, SPLITS, fmt, isAK47Wild } from '../../../shared/types';
import type { Card, ClientMsg, GameId, LastResult, RoundEvent, SeatView, Street, TableView } from '../../../shared/types';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { HostControls } from './HostControls';
import { CardView, FlipCard, MiniCard } from '../../ui/Card';
import { Inset, Panel } from '../../ui/Panel';
import { CrtOverlay, Swirl } from '../../ui/Swirl';
import type { LayoutMode } from '../layout';
import { TurnBanner } from '../../ui/TurnBanner';
import { ChatButton, FeedBubble, ReactButton, ReactionLayer } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import '../styles/poker.css';

const PAIR_TONES = ['pk-pair--1', 'pk-pair--2', 'pk-pair--3'];

const STREET_NAME: Record<Street, string> = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' };

const HOUSE_GAMES = new Set<GameId>(['blackjack', 'baccarat', 'craps']);
/** True for the 10 poker variants. */
export const isPokerGame = (g: GameId | null): boolean => !!g && !HOUSE_GAMES.has(g);
const isWild = (s: TableView, c: Card | null) => s.wild && !!c && isAK47Wild(c);
const gameName = (g: GameId | null) => GAMES.find(x => x.id === g)?.name ?? 'Poker';

/** Width of an element, kept in sync with a ResizeObserver. */
function useWidth(ref: RefObject<HTMLElement | null>, fallback: number): number {
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function pendingTitle(kind: string, count: number, everyone = false): string {
  if (kind === 'arrange') return everyone ? 'Everyone is making their pairs' : 'Make your 3 pairs: tap 2 cards, then 2 more';
  if (kind === 'drop_pair') return everyone ? 'Everyone drops a pair' : 'Tap the pair you want to drop';
  return everyone ? `Everyone drops ${count} card${count > 1 ? 's' : ''}` : `Tap ${count === 1 ? 'the card' : `${count} cards`} you want to drop`;
}

/** One line of the "This round" feed, e.g. "Arjun bet 0.60". */
export function eventText(e: RoundEvent): string {
  const a = e.amount != null ? fmt(e.amount) : '';
  switch (e.kind) {
    case 'post': return `posted ${a}`;
    case 'check': return 'checked';
    case 'bet': return `bet ${a}`;
    case 'call': return `called ${a}`;
    case 'raise': return `raised to ${a}`;
    case 'fold': return 'folded';
    case 'allin': return a ? `went all in · ${a}` : 'went all in';
    default: return a ? `${e.kind} ${a}` : e.kind;
  }
}

/* ======================================== Table screen ======================================== */

export interface PokerTableProps {
  s: TableView;
  send: (m: ClientMsg) => void;
  connected: boolean;
  /** Table talk: chat / react buttons, feed bubbles and reaction pops. */
  talk: Talk;
  /** phone: the sidebar is the left column of this screen; wider: LayoutShell's sidebar slot holds it. */
  layout: LayoutMode;
  /** Host only: opens the Settings sheet. */
  onSettings?: () => void;
  /** Card picking for the drop / arrange steps (indexes into your hole cards). */
  picked: number[];
  setPicked: (p: number[]) => void;
  onTapCard: (i: number) => void;
}

/** The Arcade poker table: sidebar + turn banner, board, This round, last hand, your cards, actions. */
export function PokerTable({ s, send, connected, talk, layout, onSettings, picked, setPicked, onTapCard }: PokerTableProps) {
  const mainRef = useRef<HTMLDivElement>(null);
  const mainW = useWidth(mainRef, 260);
  const me = s.seats.find(x => x.id === s.you);
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => (id === s.you ? 'You' : s.seats.find(x => x.id === id)?.name ?? 'Someone');
  const choosing = !!s.pending && !s.myReady && !!me && !me.folded;
  const phone = layout === 'phone';

  return (
    <>
      {/* Backdrop behind the shell's columns; the CRT overlay sits over everything. */}
      <Swirl game="poker" className="pk-bg" crt={false} />
      <CrtOverlay />
      <div className={`arcade pk-screen ${phone ? '' : 'pk-screen--wide'}`}>
        {phone && <PokerSidebar s={s} send={send} talk={talk} onSettings={onSettings} />}

        <main className="pk-main" ref={mainRef}>
          {!connected && <div className="pk-reconnect px-label" role="status">Reconnecting…</div>}
          <PokerBanner s={s} me={me} choosing={choosing} send={send} nameOf={nameOf} />

          <PokerBoards s={s} width={mainW} talk={talk} />

          <RoundFeed s={s} talk={talk} nameOf={nameOf} seatOf={seatOf} />

          <LastHandStrip r={s.lastResult} nameOf={nameOf} />

          <div className="pk-hand">
            {me && me.cards.length > 0
              ? s.split
                ? <SplitCards key={s.handNo} s={s} me={me} send={send} width={mainW} />
                : <MyCards key={s.handNo} s={s} me={me} picked={picked} onTap={onTapCard} width={mainW} />
              : <div className="pk-hand-empty px-label">{s.phase === 'choosing' ? 'Next hand coming up' : 'Sitting out this hand'}</div>}
            {me && me.cards.length > 0 && (
              <div className="pk-hand-name">
                {me.folded ? 'Folded' : (s.myHandName ?? '').split(' · ').filter(Boolean).map(line => <div key={line}>{line}</div>)}
              </div>
            )}
          </div>

          {choosing && me
            ? <PendingControls s={s} me={me} picked={picked} setPicked={setPicked} send={send} />
            : <PokerActions s={s} me={me} send={send} />}
        </main>
      </div>
    </>
  );
}

/* ---------------------------------------- Sidebar ---------------------------------------- */

/** Your chips, pot, blinds, hand # + variant, Chat / React, Leave table. */
export function PokerSidebar({ s, send, talk, onSettings }: {
  s: TableView; send: (m: ClientMsg) => void; talk: Talk; onSettings?: () => void;
}) {
  const me = s.seats.find(x => x.id === s.you);
  const potTotal = s.pot + s.seats.reduce((t, x) => t + x.bet, 0);
  const onLeave = () => { if (confirm('Leave the table?')) send({ t: 'leave' }); };
  return (
    <Panel className="pk-side" aria-label="Table">
      <Inset className="pk-stat pk-stat--chips">
        <div className="px-label">Your chips</div>
        <div className="pk-stat-num px-num">{me ? (me.allIn && s.phase === 'playing' ? 'ALL IN' : fmt(me.chips)) : '—'}</div>
      </Inset>
      <Inset className="pk-stat pk-stat--pot">
        <div className="px-label">Pot</div>
        <div className="pk-stat-num px-num">{fmt(potTotal)}</div>
      </Inset>
      <Inset className="pk-stat">
        <div className="px-label">Blinds</div>
        <div className="pk-stat-num px-num">{fmt(s.blinds.sb)}/<wbr />{fmt(s.blinds.bb)}</div>
      </Inset>
      <Inset className="pk-stat">
        <div className="px-label">Hand</div>
        <div className="pk-stat-num px-num">#{s.handNo}</div>
        <div className="pk-stat-sub">{gameName(s.game)}</div>
        {s.target && <div className="pk-stat-sub">{s.target.farthest ? 'Farthest from' : 'Closest to'} {s.target.value}</div>}
      </Inset>
      <div className="pk-side-fill" />
      <div className="pk-side-btns">
        <ChatButton talk={talk} />
        <ReactButton talk={talk} />
        <HostControls s={s} send={send} onSettings={onSettings} />
      </div>
      <button type="button" className="pk-leave" onClick={onLeave}>Leave table</button>
    </Panel>
  );
}

/* ---------------------------------------- Turn banner ---------------------------------------- */

function PokerBanner({ s, me, choosing, send, nameOf }: {
  s: TableView; me?: SeatView; choosing: boolean; send: (m: ClientMsg) => void; nameOf: (id: string) => string;
}) {
  // Turn deadline as a wall-clock time, fixed when this state arrived.
  const deadline = useMemo(() => (s.turnMsLeft != null ? Date.now() + s.turnMsLeft : undefined), [s]);
  const total = s.turnMsTotal || undefined;
  const street = s.street ? STREET_NAME[s.street] : '';
  const mine = s.phase === 'playing' && !s.pending && s.toAct === s.you && !!me;

  let title: ReactNode;
  let detail: ReactNode;
  if (s.phase === 'choosing') {
    title = "Dealer's choice";
    detail = s.chooserId === s.you ? 'Pick the next game' : `${nameOf(s.chooserId ?? '')} is picking the game…`;
  } else if (s.phase === 'showdown') {
    title = 'Showdown';
    detail = 'Next hand soon';
  } else if (s.pending) {
    title = choosing ? `${street} · your move` : street;
    const waiting = s.seats.filter(x => x.waiting).map(x => nameOf(x.id));
    detail = choosing ? pendingTitle(s.pending.kind, s.pending.count) : waiting.length ? `Waiting for ${waiting.join(', ')}` : pendingTitle(s.pending.kind, s.pending.count, true);
  } else if (mine) {
    title = `${street} · your turn`;
    detail = s.callAmount > 0 ? `${fmt(Math.min(s.callAmount, me!.chips))} to call` : 'Check or bet';
  } else if (s.toAct) {
    title = `${nameOf(s.toAct)}'s turn`;
    detail = street;
  } else {
    title = street || 'Poker';
    detail = 'All in · dealing the rest';
  }

  const showClock = deadline !== undefined && (s.phase === 'playing' || s.phase === 'choosing');
  return (
    <TurnBanner mine={mine || choosing} title={title} detail={detail}
      deadline={showClock ? deadline : undefined} total={showClock ? total : undefined}
      onExtend={mine && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />
  );
}

/* ---------------------------------------- Board ---------------------------------------- */

function PokerBoards({ s, width, talk }: { s: TableView; width: number; talk: Talk }) {
  const two = s.split === 'double' || s.split === 'highlow';
  const labels = s.split === 'highlow' ? ['High', 'Low'] : ['Board 1', 'Board 2'];
  // 5 cards and 4 gaps of 6px inside the inset's padding; whole pixels, capped for laptops.
  const cw = Math.floor(Math.max(30, Math.min(two ? 52 : 64, (width - 24 - 4 * 6) / 5)));
  const boards = two ? [s.board, s.board2] : [s.board];
  return (
    <Inset className="pk-board-wrap">
      {boards.map((cards, bi) => (
        <div key={bi} className="pk-board">
          {two && <div className={`px-label pk-board-label ${s.split === 'highlow' && bi === 1 ? 'pk-low' : ''}`}>{labels[bi]}</div>}
          <div className="pk-board-row">
            {[0, 1, 2, 3, 4].map(i => cards[i]
              ? <CardView key={`${s.handNo}-${bi}-${i}`} card={cards[i]} width={cw} wild={isWild(s, cards[i])} seed={`${s.handNo}${bi}${i}`} />
              : <div key={i} className="pk-slot" style={{ width: cw, height: Math.round(cw * 1.4) }} aria-hidden="true" />)}
          </div>
        </div>
      ))}
      <div className="pk-react-zone"><ReactionLayer talk={talk} /></div>
    </Inset>
  );
}

/* ---------------------------------------- This round ---------------------------------------- */

function RoundFeed({ s, talk, nameOf, seatOf }: {
  s: TableView; talk: Talk; nameOf: (id: string) => string; seatOf: (id: string) => number;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  const events = s.phase === 'choosing' ? [] : s.events;
  const youreUp = s.phase === 'playing' && !s.pending && s.toAct === s.you;
  // The bubble goes at the end of each player's last line.
  const lastLine = new Map<string, number>();
  events.forEach((e, i) => lastLine.set(e.who, i));
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [events.length, youreUp]);

  return (
    <Inset className="pk-feed">
      <div className="px-label pk-feed-title">This round{s.street && s.phase === 'playing' ? ` · ${STREET_NAME[s.street]}` : ''}</div>
      <ol className="pk-feed-list" ref={listRef} aria-live="polite">
        {events.map((e, i) => {
          const name = nameOf(e.who);
          return (
            <li key={i} className={`pk-feed-line ${e.kind === 'fold' ? 'pk-feed-line--folded' : ''}`}>
              <AvatarTile name={s.seats.find(x => x.id === e.who)?.name ?? name} seat={seatOf(e.who)} size={20} />
              <span className="pk-feed-text"><b>{name}</b> {eventText(e)}</span>
              {lastLine.get(e.who) === i && <FeedBubble talk={talk} playerId={e.who} />}
            </li>
          );
        })}
        {youreUp && <li className="pk-feed-line pk-feed-up">You're up</li>}
        {!events.length && !youreUp && <li className="pk-feed-line pk-feed-empty">Nothing yet</li>}
      </ol>
    </Inset>
  );
}

/* ---------------------------------------- Last hand ---------------------------------------- */

function LastHandStrip({ r, nameOf }: { r: LastResult | null; nameOf: (id: string) => string }) {
  if (!r) return null;
  const house = HOUSE_GAMES.has(r.game);
  return (
    <Inset className="pk-last" aria-label="Last hand">
      <div className="px-label">Last hand · #{r.handNo}{house ? ` · ${gameName(r.game)}` : ''}</div>
      {r.winners.length === 0 && <div className="pk-last-line">No winners</div>}
      {r.winners.map(w => {
        const name = nameOf(w.id);
        return (
          <div key={w.id} className="pk-last-line">
            <span className="pk-last-text">
              <b>{name}</b>{' '}
              {r.foldWin ? <>took the pot <span className="px-gain">+{fmt(w.amount)}</span></> : <>won <span className="px-gain">{fmt(w.amount)}</span></>}
              {!r.foldWin && w.handName ? ` with ${w.handName.toLowerCase()}` : ''}
            </span>
            {!r.foldWin && w.cards && w.cards.length > 0 && (
              <span className="pk-last-cards">{w.cards.map((c, i) => <MiniCard key={i} card={c} />)}</span>
            )}
          </div>
        );
      })}
    </Inset>
  );
}

/* ---------------------------------------- Your cards ---------------------------------------- */

/** Hole card width that fits n cards across the main column, capped by the screen height. */
function holeWidth(n: number, colW: number, max: number): number {
  const byWidth = (colW - 16) / (n * 0.95 + 0.3);
  const byHeight = window.innerHeight < 760 ? Math.max(48, window.innerHeight * 0.1) : Infinity;
  return Math.floor(Math.max(36, Math.min(max, byWidth, byHeight)));
}

export function MyCards({ s, me, picked, onTap, width }: {
  s: TableView; me: SeatView; picked: number[]; onTap: (i: number) => void; width: number;
}) {
  const [peek, setPeek] = useState(false);
  const p = s.pending;
  const choosing = !!p && !s.myReady && !me.folded;
  const up = peek || choosing || !!me.handName;
  const n = me.cards.length;
  const cw = holeWidth(n, width, window.innerWidth > 700 ? 96 : 84);
  const arranging = choosing && p!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2; // locked pairs, with a gap between them
  const pairOf = (i: number): number | null => {
    if (arranging) {
      const k = picked.indexOf(i);
      if (k >= 0) return Math.floor(k / 2);
      return picked.length >= 4 ? 2 : null;
    }
    return grouped ? Math.floor(i / 2) : null;
  };
  const toggle = () => { if (!choosing) setPeek(v => !v); };
  return (
    <div className={`pk-cards ${me.folded ? 'pk-cards--folded' : ''}`} onContextMenu={e => e.preventDefault()}>
      {me.cards.map((c, i) => {
        const pair = pairOf(i);
        const isPicked = picked.includes(i) && !arranging;
        const label = !up ? 'Show your cards' : choosing ? `Card ${i + 1}${isPicked ? ', picked' : ''}` : 'Hide your cards';
        return (
          <button key={i} type="button" aria-label={label} aria-pressed={choosing ? isPicked || pair != null : undefined}
            className={`pk-card ${grouped && i % 2 === 1 && i < n - 1 ? 'pk-card--pair-end' : ''} ${isPicked ? 'pk-card--picked' : ''}`}
            onClick={() => (choosing ? onTap(i) : toggle())}>
            <FlipCard card={c} up={up} width={cw} wild={isWild(s, c)} ring />
            {pair != null && up && <span className={`pk-ctag ${PAIR_TONES[pair]}`}>{pair + 1}</span>}
            {isPicked && <span className="pk-ctag pk-ctag--drop">DROP</span>}
          </button>
        );
      })}
      {!up && !me.folded && <div className="pk-peek px-label">Tap to look</div>}
    </div>
  );
}


/**
 * Split games: your cards in two labelled hands. Tap "Swap cards", then a card in each hand
 * to trade them. You can keep changing until showdown.
 */
export function SplitCards({ s, me, send, width }: { s: TableView; me: SeatView; send: (m: ClientMsg) => void; width: number }) {
  const [peek, setPeek] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const split = SPLITS[s.split!];
  const cards = me.cards as Card[];
  const n = cards.length;
  const canSwap = s.phase === 'playing' && !me.folded;
  const up = peek || swapping || !!me.handName;
  const cw = holeWidth(n + 1.2, width, window.innerWidth > 700 ? 84 : 72);
  const groupOf = (i: number) => (i < split.sizes[0] ? 0 : 1);
  useEffect(() => { if (!canSwap) { setSwapping(false); setSel(null); } }, [canSwap]);

  const tap = (i: number) => {
    if (!swapping) { setPeek(v => !v); return; }
    if (sel == null || groupOf(sel) === groupOf(i)) { setSel(sel === i ? null : i); return; }
    const next = [...cards];
    [next[sel], next[i]] = [next[i], next[sel]];
    send({ t: 'arrange', cards: next });
    setSel(null);
  };
  const groups = [[...Array(split.sizes[0]).keys()], [...Array(n - split.sizes[0]).keys()].map(k => k + split.sizes[0])];
  const toggleSwap = () => { setSwapping(!swapping); setSel(null); setPeek(true); };

  return (
    <div className={`pk-split ${me.folded ? 'pk-cards--folded' : ''}`}>
      <div className="pk-split-hands" onContextMenu={e => e.preventDefault()}>
        {groups.map((idxs, g) => (
          <Fragment key={g}>
            <div className="pk-split-group">
              <div className="pk-cards pk-cards--group">
                {idxs.map(i => (
                  <button key={i} type="button" className={`pk-card ${sel === i ? 'pk-card--picked' : ''}`}
                    aria-label={!up ? 'Show your cards' : swapping ? `${split.labels[g]} card${sel === i ? ', picked' : ''}` : 'Hide your cards'}
                    onClick={() => tap(i)}>
                    <FlipCard card={cards[i]} up={up} width={cw} ring />
                  </button>
                ))}
              </div>
              <div className={`px-label pk-split-label ${s.split === 'highlow' && g === 1 ? 'pk-low' : ''}`}>{split.labels[g]}</div>
            </div>
          </Fragment>
        ))}
      </div>
      {!up && !me.folded && <div className="pk-peek px-label">Tap to look</div>}
      {canSwap && (
        <Button size="sm" color={swapping ? 'yellow' : 'panel'} className="pk-swap" onClick={toggleSwap}>
          {swapping ? (sel == null ? 'Done swapping' : 'Tap a card in the other hand') : 'Swap cards'}
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------- Actions ---------------------------------------- */

export function PendingControls({ s, me, picked, setPicked, send }: {
  s: TableView; me: SeatView; picked: number[]; setPicked: (p: number[]) => void; send: (m: ClientMsg) => void;
}) {
  const p = s.pending!;
  const cards = me.cards as Card[];
  let ready = false;
  let label = '';
  let submit = () => {};
  if (p.kind === 'arrange') {
    ready = picked.length >= 4;
    label = 'Lock pairs';
    submit = () => send({ t: 'arrange', cards: [...picked, ...cards.map((_, i) => i).filter(i => !picked.includes(i))].map(i => cards[i]) });
  } else {
    const need = p.kind === 'drop_pair' ? 2 : p.count;
    ready = picked.length === need;
    label = p.kind === 'drop_pair' ? 'Drop pair' : `Drop ${need === 1 ? 'card' : `${need} cards`}`;
    submit = () => send({ t: 'discard', cards: picked.map(i => cards[i]) });
  }
  return (
    <div className="pk-actions">
      <div className="pk-row">
        {p.kind === 'arrange' && <Button color="panel" onClick={() => setPicked([])}>Reset</Button>}
        <Button color="blue" className="pk-grow" disabled={!ready} onClick={submit}>{label}</Button>
      </div>
    </div>
  );
}

export function PokerActions({ s, me, send }: { s: TableView; me?: SeatView; send: (m: ClientMsg) => void }) {
  const myTurn = s.phase === 'playing' && !s.pending && s.toAct === s.you && !!me;
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (me && me.chips === 0 && !(s.phase === 'playing' && me.inHand && !me.folded)) {
    return (
      <div className="pk-actions">
        <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
      </div>
    );
  }

  if (!myTurn || !me) {
    let text = '';
    if (s.pending) text = s.myReady ? 'Locked in. Waiting for the others…' : '';
    else if (s.phase === 'playing' && s.toAct) text = me?.folded ? 'You folded this hand' : `Waiting for ${s.seats.find(x => x.id === s.toAct)?.name ?? '…'}`;
    else if (s.phase === 'showdown') text = 'Next hand coming up';
    return <div className="pk-actions pk-actions--idle"><div className="pk-status px-label">{text}</div></div>;
  }

  const potTotal = s.pot + s.seats.reduce((t, x) => t + x.bet, 0);
  const clamp = (v: number) => Math.max(s.minRaiseTo, Math.min(s.maxRaiseTo, Math.round(v)));
  const canRaise = s.maxRaiseTo > s.currentBet && s.maxRaiseTo > me.bet + s.callAmount;
  const verb = s.currentBet === 0 ? 'Bet' : 'Raise';
  const allInAmount = amount >= s.maxRaiseTo;

  if (raising) {
    const quick: [string, number][] = [
      ['Min', s.minRaiseTo],
      ['½ Pot', clamp(s.currentBet + (potTotal + s.callAmount) / 2)],
      ['Pot', clamp(s.currentBet + potTotal + s.callAmount)],
      ['All in', s.maxRaiseTo],
    ];
    return (
      <Panel className="pk-actions pk-raise">
        <div className="pk-quick" role="group" aria-label="Quick amounts">
          {quick.map(([label, v]) => (
            <Button key={label} size="sm" color={amount === v ? 'yellow' : 'panel'} aria-pressed={amount === v} onClick={() => setAmount(v)}>{label}</Button>
          ))}
        </div>
        <label className="pk-range-row">
          <span className="px-label">{allInAmount ? 'All in' : `${verb} to`}</span>
          <span className="pk-range-amt px-num">{fmt(amount)}</span>
          <input className="pk-range" type="range" min={s.minRaiseTo} max={s.maxRaiseTo} step={s.blinds.sb}
            value={amount} aria-label={`${verb} amount`} onChange={e => setAmount(clamp(Number(e.target.value)))} />
        </label>
        <div className="pk-row">
          <Button color="panel" onClick={() => setRaising(false)}>Back</Button>
          <Button color="orange" className="pk-grow"
            onClick={() => send({ t: 'act', action: allInAmount ? 'allin' : 'raise', amount })}>
            {allInAmount ? `All in ${fmt(amount)}` : `${verb} to ${fmt(amount)}`}
          </Button>
        </div>
      </Panel>
    );
  }

  return (
    <div className="pk-actions">
      <div className="pk-row">
        <Button color="red" className="pk-grow" onClick={() => send({ t: 'act', action: 'fold' })}>Fold</Button>
        {s.callAmount === 0
          ? <Button color="blue" className="pk-grow" onClick={() => send({ t: 'act', action: 'check' })}>Check</Button>
          : <Button color="blue" className="pk-grow" onClick={() => send({ t: 'act', action: 'call' })}>
              {s.callAmount >= me.chips ? `All in ${fmt(me.chips)}` : `Call ${fmt(s.callAmount)}`}
            </Button>}
      </div>
      {canRaise && <Button color="orange" block onClick={() => setRaising(true)}>{verb}</Button>}
    </div>
  );
}
