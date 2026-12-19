import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { SPLITS, fmt } from '../../../shared/types';
import type { Card, ClientMsg, LastResult, SeatView, TableView } from '../../../shared/types';
import {
  HOUSE_GAMES, PAIR_TONES, STREET_NAME, bannerText, eventText, idleText, isChoosing, isMyTurn, isWild, needsRebuy,
  pairIndex, pendingSubmit, pokerGameName as gameName, potTotalOf, raiseInfo, raiseMsg, shortNames } from '../../common/poker';
import { AvatarTile } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { HostControls } from './HostControls';
import { MiniCard } from '../../ui/Card';
import { BoardSlot, OwnCard, TurnCard, holeSlots, useOpened } from '../../common/PokerCards';
import type { Opened } from '../../common/PokerCards';
import { Inset, Panel } from '../../ui/Panel';
import { CrtOverlay, Swirl } from '../../ui/Swirl';
import type { LayoutMode } from '../layout';
import { TurnBanner } from '../../ui/TurnBanner';
import { ChatButton, FeedBubble, ReactButton, ReactionLayer } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import '../styles/poker.css';

/** Size of an element, kept in sync with a ResizeObserver. */
function useSize(ref: RefObject<HTMLElement | null>, fallback: [number, number]): [number, number] {
  const [wh, setWh] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWh(cur => (cur[0] === el.clientWidth && cur[1] === el.clientHeight ? cur : [el.clientWidth, el.clientHeight]));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return wh;
}

/**
 * Fits the phone column without scrolling: measures the natural height of everything except the
 * This round feed and Last hand strip, then solves the board card width so the rest fits, leaving
 * the feed a few lines when there is room. Your hole cards are 1.25x the board (capped by width).
 * With no room left (or while sizing a raise), the feed and last-hand strip step aside (`tight`).
 */
const LANDSCAPE = typeof window !== 'undefined' ? window.matchMedia('(orientation: landscape) and (max-height: 560px)') : { matches: false } as MediaQueryList;

function usePhoneFit(mainRef: RefObject<HTMLElement | null>, s: TableView, me: SeatView | undefined, colW: number, colH: number, raising: boolean) {
  const [board, setBoard] = useState(44);
  const [tight, setTight] = useState(false);
  const two = s.split === 'double' || s.split === 'highlow';
  const rows = two ? 2 : 1;
  const n = holeSlots(s, me);
  const hands = handsUp(s) ? s.seats.filter(x => x.inHand && (x.id === s.you || !x.folded || x.shown)).length : 0;
  const split = !!s.split && n > 0;
  // Landscape phone (short and wide): two columns (board + your cards left, banner + actions right),
  // so the cards are solved from the column height directly and the feed keeps the right column's spare room.
  const land = LANDSCAPE.matches;
  const landW = land ? (colW - 10) * 1.15 / 2.15 : colW;
  const holeByW = n ? (landW - 16) / ((split ? n + 0.8 : n) * 0.95 + 0.3) : Infinity;
  const hole = Math.floor(Math.max(30, Math.min(split ? 76 : 88, holeByW, board * 1.25 + 4)));
  const maxBoard = Math.min(two ? 56 : 72, (colW - 20 - 4 * 6) / 5);
  // Loop guard: at most a few corrections per layout situation (size, hand, street, step, raising).
  const key = `${land ? 'L' : 'P'}${colW}x${colH}|${s.handNo}|${s.street}|${s.pending?.kind}|${n}|${raising}|${hands}`;
  const guard = useRef({ key: '', count: 0 });
  useLayoutEffect(() => {
    const el = mainRef.current;
    if (!el || !colH) return;
    if (land) {
      const leftW = (colW - 10) * 1.15 / 2.15;
      const labels = two ? 2 * 22 : 0;
      const handExtra = n ? 12 + 26 + 8 : 0;
      const per = rows * 1.4 + (n ? 1.4 * 1.25 : 0);
      const want = (colH - 8 - 16 - labels - handExtra - (n ? 6 : 0)) / per;
      const fit = Math.floor(Math.max(28, Math.min(two ? 56 : 72, (leftW - 20 - 24) / 5, want)));
      if (Math.abs(fit - board) >= 2) setBoard(fit);
      if (tight) setTight(false);
      return;
    }
    if (guard.current.key !== key) guard.current = { key, count: 0 };
    if (guard.current.count >= 6) return;
    const cs = getComputedStyle(el);
    const gap = parseFloat(cs.rowGap || '0');
    const flexible = (k: Element) => k.classList.contains('pk-feed') || k.classList.contains('pk-last');
    const fixed = ([...el.children] as HTMLElement[]).filter(k => !flexible(k) && getComputedStyle(k).display !== 'none');
    const flexCount = [...el.children].filter(flexible).length;
    const natural = fixed.reduce((t, k) => t + k.offsetHeight, 0) + gap * Math.max(0, fixed.length - 1);
    const cardsH = rows * Math.round(board * 1.4) + (n ? Math.round(hole * 1.4) : 0);
    const overhead = natural - cardsH;
    const perBoard = rows * 1.4 + (n ? 1.4 * (hole / board) : 0);
    // Room for the cards with a few feed lines kept; if that makes the cards too small (or you are sizing
    // a raise), the feed and last-hand strip step aside and the cards take their room.
    const roomy = (colH - overhead - gap * flexCount - (hands ? Math.min(220, 30 + hands * 34) : 64)) / perBoard;
    const limit = two ? 40 : 48;
    // Hysteresis: once tight, stay tight until there is clearly room again.
    const nextTight = !hands && (raising || roomy < (tight ? limit + 6 : limit));
    const want = nextTight ? (colH - overhead - 6) / perBoard : roomy;
    const fit = Math.floor(Math.max(28, Math.min(maxBoard, want)));
    if (Math.abs(fit - board) >= 2 || nextTight !== tight) guard.current.count++;
    if (Math.abs(fit - board) >= 2) setBoard(fit);
    if (nextTight !== tight) setTight(nextTight);
  });
  return { board, hole, tight };
}

/* ======================================== Table screen ======================================== */

export interface PokerTableProps {
  s: TableView;
  send: (m: ClientMsg) => void;
  connected: boolean;
  /** Table talk: chat / react buttons, feed bubbles and reaction pops. */
  talk: Talk;
  /** Always 'phone' (the web front end has its own table in src/web). */
  layout: LayoutMode;
  /** Host only: opens the Settings sheet. */
  onSettings?: () => void;
  /** Card picking for the drop / arrange steps (indexes into your hole cards). */
  picked: number[];
  setPicked: (p: number[]) => void;
  onTapCard: (i: number) => void;
}

/** The phone poker table: sidebar + turn banner, board, This round, last hand, your cards, actions. */
export function PokerTable({ s, send, connected, talk, onSettings, picked, setPicked, onTapCard }: PokerTableProps) {
  const mainRef = useRef<HTMLDivElement>(null);
  const [mainW, mainH] = useSize(mainRef, [260, 600]);
  const me = s.seats.find(x => x.id === s.you);
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => (id === s.you ? 'You' : s.seats.find(x => x.id === id)?.name ?? 'Someone');
  const choosing = isChoosing(s, me);
  const n = holeSlots(s, me);
  const [raising, setRaising] = useState(false);
  const cw = usePhoneFit(mainRef, s, me, mainW, mainH, raising && isMyTurn(s, me));
  const opened = useOpened(s, me);
  const canSwap = !!s.split && s.phase === 'playing' && s.dealing?.kind !== 'hole' && s.street !== 'showdown' && !!me && !me.folded && me.cards.length > 0;
  const swap = useSwap(canSwap, s.handNo);
  // One side button: turn your cards over while any is still face down, then (split games) Swap cards.
  const swapBtn = me && me.inHand && me.cards.length > 0 && !me.folded && !opened.all && s.phase === 'playing' ? (
    <Button size="sm" color="panel" className="pk-swap pk-grow" onClick={opened.openAll}>Turn cards over</Button>
  ) : canSwap ? (
    <Button size="sm" color={swap.on ? 'yellow' : 'panel'} className="pk-swap pk-grow" onClick={swap.toggle}>
      {swap.on ? (swap.sel == null ? 'Done swapping' : 'Other hand') : 'Swap cards'}
    </Button>
  ) : null;

  return (
    <>
      {/* Backdrop behind the shell's columns; the CRT overlay sits over everything. */}
      <Swirl game="poker" className="pk-bg" crt={false} />
      <CrtOverlay />
      <div className="arcade pk-screen">
        <PokerStrip s={s} send={send} talk={talk} onSettings={onSettings} />

        <main className={`pk-main ${cw.tight ? 'pk-main--tight' : ''}`} ref={mainRef}>
          {!connected && <div className="pk-reconnect px-label" role="status">Reconnecting…</div>}
          <PokerBanner s={s} me={me} send={send} nameOf={nameOf} />

          <PokerBoards s={s} cw={cw.board} talk={talk} />

          {handsUp(s) ? <HandsUp s={s} seatOf={seatOf} /> : <RoundFeed s={s} talk={talk} nameOf={nameOf} seatOf={seatOf} />}

          {!handsUp(s) && <LastHandStrip r={s.lastResult} nameOf={nameOf} />}

          <div className="pk-hand">
            {me && n > 0
              ? s.split
                ? <SplitCards s={s} me={me} n={n} send={send} cw={cw.hole} swap={swap} opened={opened} />
                : <MyCards key={s.handNo} s={s} me={me} n={n} picked={picked} onTap={onTapCard} cw={cw.hole} opened={opened} />
              : <div className="pk-hand-empty px-label">{s.phase === 'choosing' ? 'Next hand coming up' : 'Sitting out this hand'}</div>}
            {me && n > 0 && (
              <div className="pk-hand-name">
                {me.folded ? 'Folded' : !opened.all ? <span className="pk-hand-hint">Peel a corner to look</span> : (s.myHandName ?? '').split(' · ').filter(Boolean).map((line, i) => <div key={i} className="pkc-late">{line}</div>)}
              </div>
            )}
          </div>

          {choosing && me
            ? <PendingControls s={s} me={me} picked={picked} setPicked={setPicked} send={send} extra={opened.all ? null : swapBtn} />
            : <PokerActions s={s} me={me} send={send} raising={raising} setRaising={setRaising} extra={swapBtn} />}
        </main>
      </div>
    </>
  );
}

/* ---------------------------------------- Sidebar ---------------------------------------- */

/** Top strip: your chips, pot, blinds, hand #; then Chat / React / Host, the variant and Leave. */
export function PokerStrip({ s, send, talk, onSettings }: {
  s: TableView; send: (m: ClientMsg) => void; talk: Talk; onSettings?: () => void;
}) {
  const me = s.seats.find(x => x.id === s.you);
  const onLeave = () => { if (confirm('Leave the table?')) send({ t: 'leave' }); };
  return (
    <div className="pk-strip" aria-label="Table">
      <div className="pk-strip-stats">
        <Inset className="pk-stat pk-stat--chips">
          <div className="px-label">Chips</div>
          <div className="pk-stat-num px-num">{me ? (me.allIn && s.phase === 'playing' ? 'ALL IN' : fmt(me.chips)) : '—'}</div>
        </Inset>
        <Inset className="pk-stat pk-stat--pot">
          <div className="px-label">Pot</div>
          <div className="pk-stat-num px-num">{fmt(potTotalOf(s))}</div>
        </Inset>
        <Inset className="pk-stat">
          <div className="px-label">Blinds</div>
          <div className="pk-stat-num px-num">{fmt(s.blinds.sb)}/{fmt(s.blinds.bb)}</div>
        </Inset>
        <Inset className="pk-stat">
          <div className="px-label">Hand</div>
          <div className="pk-stat-num px-num">#{s.handNo}</div>
        </Inset>
      </div>
      <div className="pk-strip-bar">
        <ChatButton talk={talk} />
        <ReactButton talk={talk} />
        <HostControls s={s} send={send} onSettings={onSettings} />
        <div className="pk-strip-game">
          {gameName(s.game)}{s.target ? ` · ${s.target.farthest ? 'Farthest from' : 'Closest to'} ${s.target.value}` : ''}
        </div>
        <button type="button" className="pk-leave" onClick={onLeave}>Leave</button>
      </div>
    </div>
  );
}

/* ---------------------------------------- Turn banner ---------------------------------------- */

function PokerBanner({ s, me, send, nameOf }: {
  s: TableView; me?: SeatView; send: (m: ClientMsg) => void; nameOf: (id: string) => string;
}) {
  // Turn deadline as a wall-clock time, fixed when this state arrived.
  const deadline = useMemo(() => (s.turnMsLeft != null ? Date.now() + s.turnMsLeft : undefined), [s]);
  const total = s.turnMsTotal || undefined;
  const b = bannerText(s, me, nameOf);
  return (
    <TurnBanner mine={b.mine} title={b.title} detail={b.detail}
      deadline={b.clock ? deadline : undefined} total={b.clock ? total : undefined}
      onExtend={isMyTurn(s, me) && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />
  );
}

/* ---------------------------------------- Board ---------------------------------------- */

function PokerBoards({ s, cw, talk }: { s: TableView; cw: number; talk: Talk }) {
  const two = s.split === 'double' || s.split === 'highlow';
  const labels = s.split === 'highlow' ? ['High', 'Low'] : ['Board 1', 'Board 2'];
  const boards = two ? [0, 1] : [0];
  return (
    <Inset className="pk-board-wrap">
      {boards.map(bi => (
        <div key={bi} className="pk-board">
          {two && <div className={`px-label pk-board-label ${s.split === 'highlow' && bi === 1 ? 'pk-low' : ''}`}>{labels[bi]}</div>}
          <div className="pk-board-row">
            {[0, 1, 2, 3, 4].map(i => <BoardSlot key={i} s={s} board={bi as 0 | 1} i={i} width={cw} wild={c => isWild(s, c)} emptyClass="pk-slot" />)}
          </div>
        </div>
      ))}
      <div className="pk-react-zone"><ReactionLayer talk={talk} /></div>
    </Inset>
  );
}

/* ---------------------------------------- Hands turning over ---------------------------------------- */

/** Hands are being tabled (runout, showdown) or someone showed theirs after the round. */
const handsUp = (s: TableView) => s.phase !== 'choosing' && (s.street === 'showdown' && s.phase === 'playing' || s.seats.some(x => x.shown) || s.dealing?.kind === 'show');

/** Takes the feed's place while hands turn over: everyone else still in (or showing), one line each, and you once you win. */
function HandsUp({ s, seatOf }: { s: TableView; seatOf: (id: string) => number }) {
  const rows = s.seats.filter(x => x.inHand && (x.id === s.you ? !!x.won : !x.folded || x.shown));
  return (
    <Inset className="pk-feed pk-feed--hands">
      <ul className="pk-feed-list" aria-label="Hands">
        {rows.map(x => (
          <li key={x.id} className="pk-feed-line pk-hands-line">
            <AvatarTile name={x.name} seat={seatOf(x.id)} size={24} />
            <span className="pk-feed-text"><b>{x.id === s.you ? 'You' : x.name}</b>{x.won ? <span className="px-gain"> +{fmt(x.won)}</span> : null}{x.handName ? (s.split
              ? <span className="pk-hands-name pk-hands-name--split">{shortNames(x.handName).join(' · ')}</span>
              : <span className="pk-hands-name"> {x.handName}</span>) : null}</span>
            <span className="pk-hands-cards">{x.cards.map((c, i) => <TurnCard key={`${s.handNo}-${i}`} card={c} width={22} wild={isWild(s, c)} />)}</span>
          </li>
        ))}
      </ul>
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

export function MyCards({ s, me, n, picked, onTap, cw, opened }: {
  s: TableView; me: SeatView; n: number; picked: number[]; onTap: (i: number) => void; cw: number; opened: Opened;
}) {
  const choosing = isChoosing(s, me);
  const arranging = choosing && s.pending!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2; // locked pairs, with a gap between them
  return (
    <div className={`pk-cards ${me.folded ? 'pk-cards--folded' : ''}`} onContextMenu={e => e.preventDefault()}>
      {Array.from({ length: n }, (_, i) => {
        const c = me.cards[i];
        const pair = pairIndex(s, picked, arranging, i, n);
        const isPicked = picked.includes(i) && !arranging;
        return (
          <OwnCard key={c ?? i} card={c} i={i} opened={opened} width={cw} wild={isWild(s, c)}
            className={`pk-card ${grouped && i % 2 === 1 && i < n - 1 ? 'pk-card--pair-end' : ''} ${isPicked ? 'pk-card--picked' : ''}`}
            onPick={choosing ? () => onTap(i) : undefined} pressed={isPicked || pair != null} label={`Card ${i + 1}${isPicked ? ', picked' : ''}`}>
            {pair != null && <span className={`pk-ctag ${PAIR_TONES[pair]}`}>{pair + 1}</span>}
            {isPicked && <span className="pk-ctag pk-ctag--drop">DROP</span>}
          </OwnCard>
        );
      })}
    </div>
  );
}

interface Swap { on: boolean; sel: number | null; setSel: (v: number | null) => void; toggle: () => void }

/** Swap mode for split games (the button sits with the actions, the cards in SplitCards). Resets each hand. */
function useSwap(canSwap: boolean, handNo: number): Swap {
  const [on, setOn] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { if (!canSwap) { setOn(false); setSel(null); } }, [canSwap]);
  useEffect(() => { setOn(false); setSel(null); }, [handNo]);
  return { on, sel, setSel, toggle: () => { setOn(!on); setSel(null); } };
}

/**
 * Split games: your cards in two labelled hands. Tap "Swap cards", then a card in each hand
 * to trade them. You can keep changing until showdown.
 */
export function SplitCards({ s, me, n, send, cw, swap, opened }: { s: TableView; me: SeatView; n: number; opened: Opened; send: (m: ClientMsg) => void; cw: number; swap: Swap }) {
  const split = SPLITS[s.split!];
  const cards = me.cards as Card[];
  const { on: swapping, sel, setSel } = swap;
  const groupOf = (i: number) => (i < split.sizes[0] ? 0 : 1);
  const tap = (i: number) => {
    if (sel == null || groupOf(sel) === groupOf(i)) { setSel(sel === i ? null : i); return; }
    const next = [...cards];
    [next[sel], next[i]] = [next[i], next[sel]];
    send({ t: 'arrange', cards: next });
    setSel(null);
  };
  const groups = [[...Array(split.sizes[0]).keys()], [...Array(n - split.sizes[0]).keys()].map(k => k + split.sizes[0])];
  return (
    <div className={`pk-split ${me.folded ? 'pk-cards--folded' : ''}`}>
      <div className="pk-split-hands" onContextMenu={e => e.preventDefault()}>
        {groups.map((idxs, g) => (
          <div key={g} className="pk-split-group">
            <div className="pk-cards pk-cards--group">
              {idxs.map(i => (
                <OwnCard key={cards[i] ?? i} card={cards[i]} i={i} opened={opened} width={cw} className={`pk-card ${sel === i ? 'pk-card--picked' : ''}`}
                  onPick={swapping ? () => tap(i) : undefined} pressed={sel === i} label={`${split.labels[g]} card${sel === i ? ', picked' : ''}`} />
              ))}
            </div>
            <div className={`px-label pk-split-label ${s.split === 'highlow' && g === 1 ? 'pk-low' : ''}`}>{split.labels[g]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------- Actions ---------------------------------------- */

export function PendingControls({ s, me, picked, setPicked, send, extra }: {
  /** Turn cards over, while any is still face down. */
  extra?: ReactNode;
  s: TableView; me: SeatView; picked: number[]; setPicked: (p: number[]) => void; send: (m: ClientMsg) => void;
}) {
  const { ready, label, msg } = pendingSubmit(s, me, picked);
  return (
    <div className="pk-actions">
      <div className="pk-row">
        {extra}
        {s.pending!.kind === 'arrange' && <Button color="panel" onClick={() => setPicked([])}>Reset</Button>}
        <Button color="blue" className="pk-grow" disabled={!ready} onClick={() => send(msg)}>{label}</Button>
      </div>
    </div>
  );
}

export function PokerActions({ s, me, send, raising, setRaising, extra }: {
  s: TableView; me?: SeatView; send: (m: ClientMsg) => void; raising: boolean; setRaising: (v: boolean) => void;
  /** Split games: the Swap cards button, shown in the last row. */
  extra?: ReactNode;
}) {
  const showBtn = s.canShow && <Button size="sm" color="blue" className="pk-swap pk-grow" onClick={() => send({ t: 'show_cards' })}>Show cards</Button>;
  if (showBtn) extra = showBtn;
  const myTurn = isMyTurn(s, me);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (needsRebuy(s, me)) {
    return (
      <div className="pk-actions">
        <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
        {showBtn}
      </div>
    );
  }

  if (!myTurn || !me) {
    return (
      <div className={`pk-actions ${extra ? '' : 'pk-actions--idle'}`}>
        {extra ? <div className="pk-row"><div className="pk-status pk-grow px-label">{idleText(s, me)}</div>{extra}</div>
          : <div className="pk-status px-label">{idleText(s, me)}</div>}
      </div>
    );
  }

  const { clamp, canRaise, verb, quick } = raiseInfo(s, me);
  const allInAmount = amount >= s.maxRaiseTo;

  if (raising) {
    return (
      <Panel className="pk-actions pk-raise">
        <div className="pk-quick" role="group" aria-label="Quick amounts">
          {quick.map(([label, v]) => (
            <Button key={label} size="sm" color={amount === v ? 'yellow' : 'panel'} aria-pressed={amount === v} onClick={() => setAmount(v)}>{label}</Button>
          ))}
        </div>
        {/* One compact row: Back | slider | Raise to (the amount is on the button). */}
        <div className="pk-row pk-raise-row">
          <Button color="panel" onClick={() => setRaising(false)}>Back</Button>
          <input className="pk-range" type="range" min={s.minRaiseTo} max={s.maxRaiseTo} step={s.blinds.sb}
            value={amount} aria-label={`${verb} amount`} onChange={e => setAmount(clamp(Number(e.target.value)))} />
          <Button color="orange" className="pk-raise-go" onClick={() => send(raiseMsg(s, amount))}>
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
      {(canRaise || extra) && (
        <div className="pk-row">
          {extra}
          {canRaise && <Button color="orange" className="pk-grow" onClick={() => setRaising(true)}>{verb}</Button>}
        </div>
      )}
    </div>
  );
}
