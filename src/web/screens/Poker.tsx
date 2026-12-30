// Web poker table: rail (chips, pot, This round, last hand) | felt (opponents, pot, board(s), your cards) | talk.
// The dock under the felt holds every action (Fold / Check / Call / Raise, the raise slider, Drop / Lock pairs, Rebuy),
// so nothing ever needs a scroll. Card sizes are fitted to the felt in JS (CardView takes px widths).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SPLITS, fmt } from '../../../shared/types';
import type { Card, ClientMsg, LastResult, SeatView, TableView } from '../../../shared/types';
import {
  HOUSE_GAMES, PAIR_TONES, STREET_NAME, bannerText, eventText, idleText, isChoosing, isMyTurn, isWild, needsRebuy,
  pairIndex, pendingSubmit, pendingTitle, pokerGameName, potTotalOf, raiseInfo, raiseMsg, shortNames } from '../../common/poker';
import type { TableCore } from '../../common/useTableCore';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { MiniCard } from '../../ui/Card';
import { BoardSlot, OwnCard, TurnCard, holeSlots, useOpened } from '../../common/PokerCards';
import type { Opened } from '../../common/PokerCards';
import { Inset } from '../../ui/Panel';
import { TurnBanner } from '../../ui/TurnBanner';
import { FeedBubble, ReactionLayer, TableTalk } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { CLICK, IN_APP, useCompact } from '../../common/formFactor';
import { WebShell, useTalkAs, useTalkDocked } from '../WebShell';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import { isNightOver } from '../../common/nightApi';
import '../poker.css';

/** " · 3rd place" once the table has marked you out: everyone still in, plus who went out after you. */
const outPlace = (s: TableView, id: string) => {
  const out = s.tournament?.out ?? [];
  const i = out.indexOf(id);
  if (i < 0) return '';
  const alive = s.seats.filter(x => x.chips > 0 && !out.includes(x.id)).length;
  return ` · ${ordinal(alive + out.length - i)}`;
};
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'} place`;

export function WebPoker({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk, me } = core;
  const docked = useTalkDocked();
  const [raising, setRaising] = useState(false);
  const opened = useOpened(s, me);
  const canSwap = !!s.split && s.phase === 'playing' && s.dealing?.kind !== 'hole' && s.street !== 'showdown' && !!me && !me.folded && me.cards.length > 0;
  const swap = useSwap(canSwap, s.handNo);
  const nameOf = (id: string) => (id === s.you ? 'You' : s.seats.find(x => x.id === id)?.name ?? 'Someone');
  const over = isNightOver(s);
  // After End night the overlay covers the table: the header goes neutral instead of the last hand's status.
  const b = over ? { mine: false, title: "That's the night", detail: undefined, clock: false } : bannerText(s, me, nameOf);
  const sub = over
    ? `${s.summary?.hands ?? s.handNo} ${(s.summary?.hands ?? s.handNo) === 1 ? 'hand' : 'hands'} played`
    : `Hand #${s.handNo} · Blinds ${fmt(s.blinds.sb)}/${fmt(s.blinds.bb)}`;

  return (
    <WebShell game="poker" title={over ? (s.summary?.roomName || 'Casino') : pokerGameName(s.game)} sub={sub}
      banner={<TurnBanner mine={b.mine} title={b.title} detail={b.detail}
        deadline={b.clock ? core.deadline : undefined} total={b.clock ? s.turnMsTotal || undefined : undefined}
        onExtend={!over && isMyTurn(s, me) && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />}
      tools={<>
        <WebHostMenu s={s} send={send} onSettings={core.onSettings} />
        {!docked && <IconButton icon="chat" label="Chat" color="purple" badge={talk.unread} onClick={talk.toggle} />}
        <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
      </>}
      rail={<PokerRail s={s} me={me} talk={talk} nameOf={nameOf} />}
      stage={<Felt core={core} swap={swap} opened={opened} />}
      dock={<Dock core={core} raising={raising} setRaising={setRaising} swap={canSwap ? swap : null} opened={opened} />}
      talk={<TableTalk talk={talk} as={useTalkAs()} />} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}

/* ---------------------------------------- Rail ---------------------------------------- */

function PokerRail({ s, me, talk, nameOf }: { s: TableView; me?: SeatView; talk: Talk; nameOf: (id: string) => string }) {
  const mine = me ? (me.allIn && s.phase === 'playing' ? 'ALL IN' : fmt(me.chips)) : '—';
  const pot = fmt(potTotalOf(s));
  return (
    <>
      <div className="wpk-stats" style={{ '--len': Math.max(mine.length, pot.length) } as React.CSSProperties}>
        <Inset className="wpk-stat wpk-stat--chips">
          <div className="px-label">Chips</div>
          <div className="wpk-stat-num px-num">{mine}</div>
        </Inset>
        <Inset className="wpk-stat wpk-stat--pot">
          <div className="px-label">Pot</div>
          <div className="wpk-stat-num px-num">{pot}</div>
        </Inset>
      </div>
      <RoundFeed s={s} talk={talk} nameOf={nameOf} />
      <LastHand r={s.lastResult} nameOf={nameOf} />
    </>
  );
}

function RoundFeed({ s, talk, nameOf }: { s: TableView; talk: Talk; nameOf: (id: string) => string }) {
  const listRef = useRef<HTMLOListElement>(null);
  const events = s.phase === 'choosing' ? [] : s.events;
  const youreUp = isMyTurn(s, s.seats.find(x => x.id === s.you));
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const lastLine = new Map<string, number>();
  events.forEach((e, i) => lastLine.set(e.who, i));
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [events.length, youreUp]);
  return (
    <Inset className="wpk-feed">
      <div className="px-label wpk-feed-title">This round{s.street && s.phase === 'playing' ? ` · ${STREET_NAME[s.street]}` : ''}</div>
      <ol className="wpk-feed-list" ref={listRef} aria-live="polite">
        {events.map((e, i) => {
          const name = nameOf(e.who);
          return (
            <li key={i} className={`wpk-feed-line ${e.kind === 'fold' ? 'wpk-feed-line--folded' : ''}`}>
              <AvatarTile name={s.seats.find(x => x.id === e.who)?.name ?? name} seat={seatOf(e.who)} size={24} />
              <span className="wpk-feed-text"><b>{name}</b> {eventText(e)}</span>
              {lastLine.get(e.who) === i && <FeedBubble talk={talk} playerId={e.who} />}
            </li>
          );
        })}
        {youreUp && <li className="wpk-feed-line wpk-feed-up">You're up</li>}
        {!events.length && !youreUp && <li className="wpk-feed-line wpk-feed-empty">Nothing yet</li>}
      </ol>
    </Inset>
  );
}

function LastHand({ r, nameOf }: { r: LastResult | null; nameOf: (id: string) => string }) {
  if (!r) return null;
  return (
    <Inset className="wpk-last" aria-label="Last hand">
      <div className="px-label">Last hand · #{r.handNo}{HOUSE_GAMES.has(r.game) ? ` · ${pokerGameName(r.game)}` : ''}</div>
      {r.winners.length === 0 && <div className="wpk-last-line">No winners</div>}
      {r.winners.slice(0, 3).map(w => (
        <div key={w.id} className="wpk-last-line">
          <span><b>{nameOf(w.id)}</b>{' '}
            {r.foldWin ? <>took <span className="px-gain">+{fmt(w.amount)}</span></> : <>won <span className="px-gain">{fmt(w.amount)}</span></>}
            {!r.foldWin && w.handName ? ` · ${w.handName.toLowerCase()}` : ''}</span>
          {!r.foldWin && w.cards && w.cards.length > 0 && (
            <span className="wpk-last-cards">{w.cards.map((c, i) => <MiniCard key={i} card={c} />)}</span>
          )}
        </div>
      ))}
    </Inset>
  );
}

/* ---------------------------------------- Felt ---------------------------------------- */

/** Felt box size, kept in sync with a ResizeObserver. */
function useBox(ref: React.RefObject<HTMLElement | null>): [number, number] {
  const [wh, setWh] = useState<[number, number]>([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const m = () => setWh(cur => (cur[0] === el.clientWidth && cur[1] === el.clientHeight ? cur : [el.clientWidth, el.clientHeight]));
    m();
    const ro = new ResizeObserver(m);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return wh;
}


/**
 * The felt: opponents along the top, pot, board(s), your cards. Card widths are solved so the whole column
 * fits the felt's height: we measure the height of everything that isn't a card (labels, plates, buttons)
 * and give the rest to the card rows, capped by the felt's width.
 */
function Felt({ core, swap, opened }: { core: TableCore; swap: Swap; opened: Opened }) {
  const { s, send, me, talk, picked } = core;
  const boxRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const [W, H] = useBox(boxRef);
  const [bw, setBw] = useState(64);
  const two = s.split === 'double' || s.split === 'highlow';
  const rows = two ? 2 : 1;
  const n = holeSlots(s, me);
  const split = !!s.split && n > 0;
  // Your cards are a touch bigger than the board; with two boards they match it so both boards stay big.
  const compact = useCompact(); // app on a phone: your cards are bigger, so a corner is easy to catch
  const HOLE_K = two ? 1 : compact ? (n <= 3 ? 1.45 : 1.25) : 1.2;
  const hw = Math.round(bw * HOLE_K);
  const others = s.seats.filter(x => x.id !== s.you);
  const cardsH = rows * Math.round(bw * 1.4) + (n ? Math.round(hw * 1.4) : 0);

  // Widest the cards may be: 5 board cards across, your hand across, and a sane cap for huge screens.
  const gapPx = Math.max(6, Math.round(W / 140));
  const across = compact ? 0.97 : 0.86;
  // App: locked pairs stand apart, so a narrow felt keeps room for the gaps between them.
  const pairGaps = compact && s.pairs && n > 2 ? (Math.ceil(n / 2) - 1) * 2 * gapPx : 0;
  const maxByW = Math.min(
    (W * across - 4 * gapPx - (two && !compact ? 2 * (H > 1000 ? 110 : 80) + 2 * gapPx : 0)) / 5,
    n ? (W * across - pairGaps) / (((split ? n + 0.7 : n) * 1.02 + 0.2) * HOLE_K) : Infinity,
    compact ? Infinity : W / (IN_APP && H > W ? 6 : 7.5), // app: an iPad held upright has the height for bigger cards
  );

  // App: the plates can change height on their own (two rows, or one that slides); the cards then fit again.
  const [plates, setPlates] = useState(0);
  useLayoutEffect(() => {
    const el = compact ? colRef.current?.querySelector<HTMLElement>('.wpk-opps') : null;
    if (!el) return;
    const ro = new ResizeObserver(() => setPlates(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact, others.length > 0]);

  // Loop guard: at most a few corrections per layout situation.
  const key = `${W}x${H}|${s.handNo}|${s.street}|${s.pending?.kind}|${n}|${others.length}|${plates}`;
  const guard = useRef({ key: '', count: 0 });
  useLayoutEffect(() => {
    const col = colRef.current;
    if (!col || !H) return;
    if (guard.current.key !== key) guard.current = { key, count: 0 };
    if (guard.current.count >= 6) return;
    // Natural height of the column (children + gaps + padding), not its stretched box.
    const cs = getComputedStyle(col);
    const kids = [...col.children] as HTMLElement[];
    const natural = kids.reduce((t, k) => t + k.offsetHeight, 0) + parseFloat(cs.rowGap || '0') * Math.max(0, kids.length - 1)
      + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const overhead = natural - cardsH;
    const perBw = rows * 1.4 + (n ? 1.4 * HOLE_K : 0);
    const fit = Math.floor(Math.max(compact ? 24 : 30, Math.min(maxByW, (H - overhead - 6) / perBw)));
    if (Math.abs(fit - bw) >= 2 || (natural > H && fit < bw)) { guard.current.count++; setBw(fit); }
  });

  return (
    <div className="wpk-felt" ref={boxRef} style={{ '--wpk-gap': `${gapPx}px` } as React.CSSProperties}>
      <div className="wpk-col" ref={colRef}>
        {others.length > 0 && <Opponents s={s} others={others} H={H} />}
        <div className="wpk-center">
          {s.target && <div className="wpk-target px-label">{s.target.farthest ? 'Farthest from' : 'Closest to'} <b className="px-num">{s.target.value}</b></div>}
          <div className="wpk-boards">
            {(two ? [0, 1] : [0]).map(bi => (
              <div key={bi} className="wpk-board">
                {two && <div className={`px-label wpk-board-label ${s.split === 'highlow' && bi === 1 ? 'wpk-low' : ''}`}>
                  {s.split === 'highlow' ? ['High', 'Low'][bi] : `Board ${bi + 1}`}</div>}
                <div className="wpk-board-row">
                  {[0, 1, 2, 3, 4].map(i => <BoardSlot key={i} s={s} board={bi as 0 | 1} i={i} width={bw} wild={c => isWild(s, c)} emptyClass="wpk-slot" />)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="wpk-hand">
          {me && n > 0
            ? s.split
              ? <SplitHand s={s} me={me} n={n} send={send} cw={hw} swap={swap} opened={opened} />
              : <Hand key={s.handNo} s={s} me={me} n={n} picked={picked} onTap={core.tapCard} cw={hw} opened={opened} />
            : <div className="wpk-hand-empty px-label">{s.phase === 'choosing' ? 'Next hand coming up' : 'Sitting out this hand'}</div>}
          {me && n > 0 && (
            <div className="wpk-hand-name">
              {me.folded ? 'Folded' : opened.all ? <span className="pkc-late">{s.myHandName || '\u00a0'}</span> : <span className="wpk-hand-hint">Peel a corner to look</span>}
            </div>
          )}
        </div>
      </div>
      <div className="wpk-react-zone"><ReactionLayer talk={talk} /></div>
    </div>
  );
}

const OPP_AVATAR = 32, OPP_GAP = 6, OPP_PAD = 6;

/**
 * Opponents' plates. Names, chips and status always get the room they need (measured, with the font in use);
 * cards take what is left beside them, or go on a line of their own, and big tables use two rows.
 */
function Opponents({ s, others, H }: { s: TableView; others: SeatView[]; H: number }) {
  const list = useRef<HTMLUListElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [room] = useBox(list);
  const [textW] = useBox(probe);
  // Every chip at the table: no stack, bet or win is ever longer than this.
  const most = fmt(s.seats.reduce((t, x) => t + x.chips, 0) + (s.phase === 'playing' ? potTotalOf(s) : 0));
  const n = others.length;
  // App on a phone: too many plates for the felt's height go on one row that slides to whoever is acting.
  const compact = useCompact();
  const strip = compact && H > 0 && H < (n > 6 ? 440 : n > 4 ? 380 : n > 2 ? (s.split ? 420 : 330) : 250);
  const actingId = s.phase === 'playing' ? s.toAct : null;
  useEffect(() => {
    if (strip) list.current?.querySelector('.wpk-opp--acting')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [strip, actingId]);
  const slotsMost = Math.max(0, ...others.map(x => holeSlots(s, x)));
  const need = textW + 2 * OPP_PAD;
  const sideNeed = need + (compact ? 24 : OPP_AVATAR) + 2 * OPP_GAP + Math.max(2, slotsMost) * 26;
  const perRow = Math.max(1, Math.floor((room + OPP_GAP) / (need + OPP_GAP)));
  const rows = n > perRow ? 2 : 1; // never more: the board needs the height, and a long status can wrap
  const cols = Math.ceil(n / rows);
  const plateW = strip ? Math.max(sideNeed, Math.floor((room - OPP_GAP) / 2.2)) : Math.floor(Math.min(room * (compact ? 1 : 0.6), (room - (cols - 1) * OPP_GAP) / cols));
  const cardW = Math.max(22, Math.round(H * (rows > 1 ? 0.045 : 0.06)));
  const avatar = compact ? 24 : OPP_AVATAR;
  const side = plateW >= sideNeed;
  const cardsRoom = plateW - 2 * OPP_PAD - avatar - OPP_GAP - (side ? textW + OPP_GAP : 0);
  return (
    <ul ref={list} className={`wpk-opps ${side ? '' : 'wpk-opps--stack'} ${s.split ? 'wpk-opps--split' : ''} ${strip ? 'wpk-opps--strip' : ''}`} aria-label="Players">
      <li className="wpk-opp-probe" aria-hidden="true"><span ref={probe}>
        {others.map(x => <span key={x.id} className={`wpk-opp-name ${x.name.length > 11 ? 'long' : ''}`}>{x.name}</span>)}
        <span className="wpk-opp-sub"><b className="wpk-opp-chips px-num">{most}</b><span>Bet {most}</span></span>
      </span></li>
      {others.map(x => {
        const seat = s.seats.indexOf(x);
        const acting = s.phase === 'playing' && s.toAct === x.id;
        const tag = x.sittingOut ? 'Next hand' : x.folded ? (x.shown ? 'Showed' : 'Folded') : x.allIn ? 'All in' : x.waiting ? 'Choosing' : x.bet > 0 ? `Bet ${fmt(x.bet)}` : '';
        const slots = holeSlots(s, x);
        const shown = slots > 0 && (!x.folded || x.shown);
        const cw = Math.max(16, Math.min(cardW, Math.floor(cardsRoom / Math.max(1, slots)) - 2));
        return (
          <li key={x.id} className={`wpk-opp px-panel ${acting ? 'wpk-opp--acting' : ''} ${x.folded ? 'wpk-opp--folded' : ''}`} style={{ width: plateW }}>
            <AvatarTile name={x.name} seat={seat} size={avatar} />
            <div className="wpk-opp-id">
              <span className={`wpk-opp-name ${x.name.length > 11 ? 'long' : ''}`}>{x.name}</span>
              <div className="wpk-opp-sub">
                <b className="wpk-opp-chips px-num">{fmt(x.chips)}</b>
                <span className={`wpk-opp-tag ${x.won ? 'wpk-opp-tag--won' : ''}`} title={x.handName}>{x.won ? `+${fmt(x.won)}` : x.handName && !x.folded ? shortNames(x.handName).join('\n') : tag}</span>
              </div>
            </div>
            {shown && (
              <div className="wpk-opp-cards">
                {Array.from({ length: slots }, (_, i) => i < x.cards.length
                  ? <TurnCard key={`${s.handNo}-${i}`} card={x.cards[i]} width={cw} wild={isWild(s, x.cards[i])} />
                  : <span key={i} style={{ width: cw }} />)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------- Your cards ---------------------------------------- */

function Hand({ s, me, n, picked, onTap, cw, opened }: { s: TableView; me: SeatView; n: number; picked: number[]; onTap: (i: number) => void; cw: number; opened: Opened }) {
  const choosing = isChoosing(s, me);
  const arranging = choosing && s.pending!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2;
  return (
    <div className={`wpk-cards ${me.folded ? 'wpk-cards--folded' : ''}`} onContextMenu={e => e.preventDefault()}>
      {Array.from({ length: n }, (_, i) => {
        const c = me.cards[i];
        const pair = pairIndex(s, picked, arranging, i, n);
        const isPicked = picked.includes(i) && !arranging;
        return (
          <OwnCard key={c ?? i} card={c} i={i} opened={opened} width={cw} wild={isWild(s, c)}
            className={`wpk-card ${grouped && i % 2 === 1 && i < n - 1 ? 'wpk-card--pair-end' : ''} ${isPicked ? 'wpk-card--picked' : ''}`}
            onPick={choosing ? () => onTap(i) : undefined} pressed={isPicked || pair != null} label={`Card ${i + 1}${isPicked ? ', picked' : ''}`}>
            {pair != null && <span className={`wpk-ctag ${PAIR_TONES[pair].replace('pk-', 'wpk-')}`}>{pair + 1}</span>}
            {isPicked && <span className="wpk-ctag wpk-ctag--drop">DROP</span>}
          </OwnCard>
        );
      })}
    </div>
  );
}

interface Swap { on: boolean; sel: number | null; setSel: (v: number | null) => void; toggle: () => void }

/** Swap mode for split games (the button lives in the dock, the cards in SplitHand). Resets each hand. */
function useSwap(canSwap: boolean, handNo: number): Swap {
  const [on, setOn] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { if (!canSwap) { setOn(false); setSel(null); } }, [canSwap]);
  useEffect(() => { setOn(false); setSel(null); }, [handNo]);
  return { on, sel, setSel, toggle: () => { setOn(!on); setSel(null); } };
}

/** Split games: your cards in two labelled hands; in swap mode, a card from each hand trades places. */
function SplitHand({ s, me, n, send, cw, swap, opened }: { s: TableView; me: SeatView; n: number; opened: Opened; send: (m: ClientMsg) => void; cw: number; swap: Swap }) {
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
    <div className={`wpk-split ${me.folded ? 'wpk-cards--folded' : ''}`}>
      <div className="wpk-split-hands" onContextMenu={e => e.preventDefault()}>
        {groups.map((idxs, g) => (
          <div key={g} className="wpk-split-group">
            <div className={`px-label wpk-split-label ${s.split === 'highlow' && g === 1 ? 'wpk-low' : ''}`}>{split.labels[g]}</div>
            <div className="wpk-cards">
              {idxs.map(i => (
                <OwnCard key={cards[i] ?? i} card={cards[i]} i={i} opened={opened} width={cw} className={`wpk-card ${sel === i ? 'wpk-card--picked' : ''}`}
                  onPick={swapping ? () => tap(i) : undefined} pressed={sel === i} label={`${split.labels[g]} card${sel === i ? ', picked' : ''}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------- Dock ---------------------------------------- */

function Dock({ core, raising, setRaising, swap, opened }: { core: TableCore; raising: boolean; setRaising: (v: boolean) => void; swap: Swap | null; opened: Opened }) {
  const { s, send, me, picked, setPicked } = core;
  // One side button: turn your cards over while any is still face down, then (split games) Swap cards.
  const swapBtn = me && me.inHand && me.cards.length > 0 && !me.folded && !opened.all && s.phase === 'playing' ? (
    <Button color="panel" className="wpk-act wpk-act--side" onClick={opened.openAll}>Turn cards over</Button>
  ) : swap && (
    <Button color={swap.on ? 'yellow' : 'panel'} className="wpk-act wpk-act--side" onClick={swap.toggle}>
      {swap.on ? (swap.sel == null ? 'Done swapping' : 'Other hand') : 'Swap cards'}
    </Button>
  );
  const showBtn = s.canShow && <Button color="blue" className="wpk-act wpk-act--side" onClick={() => send({ t: 'show_cards' })}>Show cards</Button>;
  const myTurn = isMyTurn(s, me);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (needsRebuy(s, me)) {
    return (
      <div className="wpk-dock">
        <div className="w-dock-status">{s.tournament?.running ? `You're out of the tournament${outPlace(s, me!.id)}` : "You're out of chips"}</div>
        {!s.tournament?.running && <Button color="blue" className="wpk-act" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>}
        {showBtn}
      </div>
    );
  }

  if (isChoosing(s, me) && me) {
    const { ready, label, msg } = pendingSubmit(s, me, picked);
    const kind = s.pending!.kind;
    const need = kind === 'arrange' ? 4 : kind === 'drop_pair' ? 2 : s.pending!.count;
    return (
      <div className="wpk-dock">
        <div className="w-dock-status wpk-dock-hint">{pendingTitle(kind, s.pending!.count).replace(/\btap\b/i, m => (m[0] === 'T' ? CLICK : CLICK.toLowerCase()))} <b className="px-num">{Math.min(picked.length, need)}/{need}</b></div>
        {!opened.all && swapBtn}
        {kind === 'arrange' && <Button color="panel" className="wpk-act wpk-act--side" onClick={() => setPicked([])}>Reset</Button>}
        <Button color="blue" className="wpk-act" disabled={!ready} onClick={() => send(msg)}>{label}</Button>
      </div>
    );
  }

  if (!myTurn || !me) {
    return <div className="wpk-dock"><div className="w-dock-status">{idleText(s, me) || '\u00a0'}</div>{showBtn || swapBtn}</div>;
  }

  const { clamp, canRaise, verb, quick } = raiseInfo(s, me);
  const allInAmount = amount >= s.maxRaiseTo;

  if (raising) {
    return (
      <div className="wpk-dock wpk-raise">
        <Button color="panel" className="wpk-raise-back" onClick={() => setRaising(false)}>Back</Button>
        <div className="wpk-raise-mid">
          <div className="wpk-quick" role="group" aria-label="Quick amounts">
            {quick.map(([label, v]) => (
              <Button key={label} size="sm" color={amount === v ? 'yellow' : 'panel'} aria-pressed={amount === v} onClick={() => setAmount(v)}>{label}</Button>
            ))}
          </div>
          <label className="wpk-range-row">
            <span className="px-label">{allInAmount ? 'All in' : `${verb} to`}</span>
            <span className="wpk-range-amt px-num">{fmt(amount)}</span>
            <input className="wpk-range" type="range" min={s.minRaiseTo} max={s.maxRaiseTo} step={s.blinds.sb}
              value={amount} aria-label={`${verb} amount`} onChange={e => setAmount(clamp(Number(e.target.value)))} />
          </label>
        </div>
        <Button color="orange" className="wpk-raise-go" onClick={() => send(raiseMsg(s, amount))}>
          {allInAmount ? `All in ${fmt(amount)}` : `${verb} to ${fmt(amount)}`}
        </Button>
      </div>
    );
  }

  return (
    <div className="wpk-dock">
      <Button color="red" className="wpk-act" onClick={() => send({ t: 'act', action: 'fold' })}>Fold</Button>
      {s.callAmount === 0
        ? <Button color="blue" className="wpk-act" onClick={() => send({ t: 'act', action: 'check' })}>Check</Button>
        : <Button color="blue" className="wpk-act" onClick={() => send({ t: 'act', action: 'call' })}>
            {s.callAmount >= me.chips ? `All in ${fmt(me.chips)}` : `Call ${fmt(s.callAmount)}`}
          </Button>}
      {canRaise && <Button color="orange" className="wpk-act" onClick={() => setRaising(true)}>{verb}</Button>}
      {swapBtn}
    </div>
  );
}
