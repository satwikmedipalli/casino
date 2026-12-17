// Web poker table: rail (chips, pot, This round, last hand) | felt (opponents, pot, board(s), your cards) | talk.
// The dock under the felt holds every action (Fold / Check / Call / Raise, the raise slider, Drop / Lock pairs, Rebuy),
// so nothing ever needs a scroll. Card sizes are fitted to the felt in JS (CardView takes px widths).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SPLITS, fmt } from '../../../shared/types';
import type { Card, ClientMsg, LastResult, SeatView, TableView } from '../../../shared/types';
import {
  HOUSE_GAMES, PAIR_TONES, STREET_NAME, bannerText, eventText, idleText, isChoosing, isMyTurn, isWild, needsRebuy,
  pairIndex, pendingSubmit, pendingTitle, pokerGameName, potTotalOf, raiseInfo, raiseMsg,
} from '../../common/poker';
import type { TableCore } from '../../common/useTableCore';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { CardView, FlipCard, MiniCard } from '../../ui/Card';
import { Inset } from '../../ui/Panel';
import { TurnBanner } from '../../ui/TurnBanner';
import { FeedBubble, ReactionLayer, TableTalk } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { WebShell, useTalkDocked } from '../WebShell';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import { isNightOver } from '../../common/nightApi';
import '../poker.css';

export function WebPoker({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk, me } = core;
  const docked = useTalkDocked();
  const [raising, setRaising] = useState(false);
  const canSwap = !!s.split && s.phase === 'playing' && !!me && !me.folded && me.cards.length > 0;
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
      stage={<Felt core={core} swap={swap} />}
      dock={<Dock core={core} raising={raising} setRaising={setRaising} swap={canSwap ? swap : null} />}
      talk={<TableTalk talk={talk} as="docked" />} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}

/* ---------------------------------------- Rail ---------------------------------------- */

function PokerRail({ s, me, talk, nameOf }: { s: TableView; me?: SeatView; talk: Talk; nameOf: (id: string) => string }) {
  return (
    <>
      <div className="wpk-stats">
        <Inset className="wpk-stat wpk-stat--chips">
          <div className="px-label">Chips</div>
          <div className="wpk-stat-num px-num">{me ? (me.allIn && s.phase === 'playing' ? 'ALL IN' : fmt(me.chips)) : '—'}</div>
        </Inset>
        <Inset className="wpk-stat wpk-stat--pot">
          <div className="px-label">Pot</div>
          <div className="wpk-stat-num px-num">{fmt(potTotalOf(s))}</div>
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
function Felt({ core, swap }: { core: TableCore; swap: Swap }) {
  const { s, send, me, talk, picked } = core;
  const boxRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const [W, H] = useBox(boxRef);
  const [bw, setBw] = useState(64);
  const two = s.split === 'double' || s.split === 'highlow';
  const rows = two ? 2 : 1;
  const n = me?.cards.length ?? 0;
  const split = !!s.split && n > 0;
  // Your cards are a touch bigger than the board; with two boards they match it so both boards stay big.
  const HOLE_K = two ? 1 : 1.2;
  const hw = Math.round(bw * HOLE_K);
  const others = s.seats.filter(x => x.id !== s.you);
  const cardsH = rows * Math.round(bw * 1.4) + (n ? Math.round(hw * 1.4) : 0);

  // Widest the cards may be: 5 board cards across, your hand across, and a sane cap for huge screens.
  const gapPx = Math.max(6, Math.round(W / 140));
  const maxByW = Math.min(
    (W * 0.86 - 4 * gapPx - (two ? 2 * (H > 1000 ? 110 : 80) + 2 * gapPx : 0)) / 5,
    n ? (W * 0.86) / (((split ? n + 0.7 : n) * 1.02 + 0.2) * HOLE_K) : Infinity,
    W / 7.5,
  );

  // Loop guard: at most a few corrections per layout situation.
  const key = `${W}x${H}|${s.handNo}|${s.street}|${s.pending?.kind}|${n}|${others.length}`;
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
    const fit = Math.floor(Math.max(30, Math.min(maxByW, (H - overhead - 6) / perBw)));
    if (Math.abs(fit - bw) >= 2 || (natural > H && fit < bw)) { guard.current.count++; setBw(fit); }
  });

  return (
    <div className="wpk-felt" ref={boxRef} style={{ '--wpk-gap': `${gapPx}px` } as React.CSSProperties}>
      <div className="wpk-col" ref={colRef}>
        {others.length > 0 && <Opponents s={s} others={others} W={W} H={H} />}
        <div className="wpk-center">
          {s.target && <div className="wpk-target px-label">{s.target.farthest ? 'Farthest from' : 'Closest to'} <b className="px-num">{s.target.value}</b></div>}
          <div className="wpk-boards">
            {(two ? [s.board, s.board2] : [s.board]).map((cards, bi) => (
              <div key={bi} className="wpk-board">
                {two && <div className={`px-label wpk-board-label ${s.split === 'highlow' && bi === 1 ? 'wpk-low' : ''}`}>
                  {s.split === 'highlow' ? ['High', 'Low'][bi] : `Board ${bi + 1}`}</div>}
                <div className="wpk-board-row">
                  {[0, 1, 2, 3, 4].map(i => cards[i]
                    ? <CardView key={`${s.handNo}-${bi}-${i}`} card={cards[i]} width={bw} wild={isWild(s, cards[i])} seed={`${s.handNo}${bi}${i}`} />
                    : <div key={i} className="wpk-slot" style={{ width: bw, height: Math.round(bw * 1.4) }} aria-hidden="true" />)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="wpk-hand">
          {me && n > 0
            ? s.split
              ? <SplitHand s={s} me={me} send={send} cw={hw} swap={swap} />
              : <Hand key={s.handNo} s={s} me={me} picked={picked} onTap={core.tapCard} cw={hw} />
            : <div className="wpk-hand-empty px-label">{s.phase === 'choosing' ? 'Next hand coming up' : 'Sitting out this hand'}</div>}
          {me && n > 0 && (
            <div className="wpk-hand-name">
              {me.folded ? 'Folded' : (s.myHandName ?? '').split(' · ').filter(Boolean).join(' · ') || '\u00a0'}
            </div>
          )}
        </div>
      </div>
      <div className="wpk-react-zone"><ReactionLayer talk={talk} /></div>
    </div>
  );
}

function Opponents({ s, others, W, H }: { s: TableView; others: SeatView[]; W: number; H: number }) {
  const plateW = Math.min(W * 0.6, Math.max(110, (W * 0.94 - (others.length - 1) * 8) / others.length));
  return (
    <ul className="wpk-opps" aria-label="Players">
      {others.map(x => {
        const seat = s.seats.indexOf(x);
        const acting = s.phase === 'playing' && s.toAct === x.id;
        const tag = x.sittingOut ? 'Next hand' : x.folded ? 'Folded' : x.allIn ? 'All in' : x.waiting ? 'Choosing' : x.bet > 0 ? `Bet ${fmt(x.bet)}` : '';
        const shown = x.cards.length > 0 && x.inHand && !x.folded;
        const cw = Math.max(16, Math.min(Math.round(H * 0.04), (plateW * 0.4) / Math.max(1, x.cards.length) - 2));
        return (
          <li key={x.id} className={`wpk-opp px-panel ${acting ? 'wpk-opp--acting' : ''} ${x.folded ? 'wpk-opp--folded' : ''}`} style={{ width: plateW }}>
            <AvatarTile name={x.name} seat={seat} size={32} />
            <div className="wpk-opp-id">
              <span className="wpk-opp-name">{x.name}</span>
              <div className="wpk-opp-sub">
                <b className="wpk-opp-chips px-num">{fmt(x.chips)}</b>
                <span className={`wpk-opp-tag ${x.won ? 'wpk-opp-tag--won' : ''}`} title={x.handName}>{x.won ? `Won ${fmt(x.won)}` : x.handName && !x.folded ? x.handName : tag}</span>
              </div>
            </div>
            {shown && (
              <div className="wpk-opp-cards">
                {x.cards.map((c, i) => <CardView key={i} card={c} width={cw} tilt={false} wild={isWild(s, c)} />)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------- Your cards ---------------------------------------- */

function Hand({ s, me, picked, onTap, cw }: { s: TableView; me: SeatView; picked: number[]; onTap: (i: number) => void; cw: number }) {
  const [peek, setPeek] = useState(false);
  const choosing = isChoosing(s, me);
  const up = peek || choosing || !!me.handName;
  const n = me.cards.length;
  const arranging = choosing && s.pending!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2;
  return (
    <div className={`wpk-cards ${me.folded ? 'wpk-cards--folded' : ''}`} onContextMenu={e => e.preventDefault()}>
      {me.cards.map((c, i) => {
        const pair = pairIndex(s, picked, arranging, i, n);
        const isPicked = picked.includes(i) && !arranging;
        const label = !up ? 'Show your cards' : choosing ? `Card ${i + 1}${isPicked ? ', picked' : ''}` : 'Hide your cards';
        return (
          <button key={i} type="button" aria-label={label} aria-pressed={choosing ? isPicked || pair != null : undefined}
            className={`wpk-card ${grouped && i % 2 === 1 && i < n - 1 ? 'wpk-card--pair-end' : ''} ${isPicked ? 'wpk-card--picked' : ''}`}
            onClick={() => (choosing ? onTap(i) : setPeek(v => !v))}>
            <FlipCard card={c} up={up} width={cw} wild={isWild(s, c)} ring />
            {pair != null && up && <span className={`wpk-ctag ${PAIR_TONES[pair].replace('pk-', 'wpk-')}`}>{pair + 1}</span>}
            {isPicked && <span className="wpk-ctag wpk-ctag--drop">DROP</span>}
          </button>
        );
      })}
      {!up && !me.folded && <div className="wpk-peek px-label">Click to look</div>}
    </div>
  );
}

interface Swap { on: boolean; sel: number | null; peek: boolean; setPeek: (f: (v: boolean) => boolean) => void; setSel: (v: number | null) => void; toggle: () => void }

/** Swap mode for split games (the button lives in the dock, the cards in SplitHand). Resets each hand. */
function useSwap(canSwap: boolean, handNo: number): Swap {
  const [on, setOn] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  useEffect(() => { if (!canSwap) { setOn(false); setSel(null); } }, [canSwap]);
  useEffect(() => { setOn(false); setSel(null); setPeek(false); }, [handNo]);
  return { on, sel, peek, setPeek, setSel, toggle: () => { setOn(!on); setSel(null); setPeek(true); } };
}

/** Split games: your cards in two labelled hands; in swap mode, a card from each hand trades places. */
function SplitHand({ s, me, send, cw, swap }: { s: TableView; me: SeatView; send: (m: ClientMsg) => void; cw: number; swap: Swap }) {
  const split = SPLITS[s.split!];
  const cards = me.cards as Card[];
  const n = cards.length;
  const { on: swapping, sel, setSel } = swap;
  const up = swap.peek || swapping || !!me.handName;
  const groupOf = (i: number) => (i < split.sizes[0] ? 0 : 1);
  const tap = (i: number) => {
    if (!swapping) { swap.setPeek(v => !v); return; }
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
                <button key={i} type="button" className={`wpk-card ${sel === i ? 'wpk-card--picked' : ''}`}
                  aria-label={!up ? 'Show your cards' : swapping ? `${split.labels[g]} card${sel === i ? ', picked' : ''}` : 'Hide your cards'}
                  onClick={() => tap(i)}>
                  <FlipCard card={cards[i]} up={up} width={cw} ring />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!up && !me.folded && <div className="wpk-peek px-label">Click to look</div>}
    </div>
  );
}

/* ---------------------------------------- Dock ---------------------------------------- */

function Dock({ core, raising, setRaising, swap }: { core: TableCore; raising: boolean; setRaising: (v: boolean) => void; swap: Swap | null }) {
  const { s, send, me, picked, setPicked } = core;
  const swapBtn = swap && (
    <Button color={swap.on ? 'yellow' : 'panel'} className="wpk-act wpk-act--side" onClick={swap.toggle}>
      {swap.on ? (swap.sel == null ? 'Done swapping' : 'Other hand') : 'Swap cards'}
    </Button>
  );
  const myTurn = isMyTurn(s, me);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (needsRebuy(s, me)) {
    return (
      <div className="wpk-dock">
        <div className="w-dock-status">You're out of chips</div>
        <Button color="blue" className="wpk-act" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>
      </div>
    );
  }

  if (isChoosing(s, me) && me) {
    const { ready, label, msg } = pendingSubmit(s, me, picked);
    const kind = s.pending!.kind;
    const need = kind === 'arrange' ? 4 : kind === 'drop_pair' ? 2 : s.pending!.count;
    return (
      <div className="wpk-dock">
        <div className="w-dock-status wpk-dock-hint">{pendingTitle(kind, s.pending!.count).replace(/\btap\b/i, m => (m[0] === 'T' ? 'Click' : 'click'))} <b className="px-num">{Math.min(picked.length, need)}/{need}</b></div>
        {kind === 'arrange' && <Button color="panel" className="wpk-act wpk-act--side" onClick={() => setPicked([])}>Reset</Button>}
        <Button color="blue" className="wpk-act" disabled={!ready} onClick={() => send(msg)}>{label}</Button>
      </div>
    );
  }

  if (!myTurn || !me) {
    return <div className="wpk-dock"><div className="w-dock-status">{idleText(s, me) || '\u00a0'}</div>{swapBtn}</div>;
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
