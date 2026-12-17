import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BJ_SIDES, BJ_VARIANTS, CATEGORIES, GAMES, SPLITS, categoryOf, fmt, isAK47Wild } from '../shared/types';
import type { Card, ClientMsg, SeatView, TableView, BJRules, BJSide, GameId } from '../shared/types';
import { CardView, ChipStack, FlipCard } from './Card';
import { BJActions, BJBanner, BJDealer, BJMyHands, BJSeatHands, useBlackjackSounds } from './Blackjack';
import { BacActions, BacBanner, BacCenter, BacMine, BaccaratSetup, useBaccaratSounds } from './Baccarat';
import { CrapsActions, CrapsBanner, CrapsCenter, CrapsMine, CrapsSetup, useCrapsSounds } from './Craps';
import { ChatButton, ChatPanel, SeatBubble, useChat } from './Chat';
import type { Poker } from './net';
import { sfx } from './sound';

type Pt = { x: number; y: number };
type Vars = React.CSSProperties & Record<`--${string}`, string | number>;
interface Ghost { key: string; amount: number; from: Pt; to: Pt; delay: number }

const TALL = 0.62; // phone: tall oval (width / height)
const WIDE = 1.9;  // laptop: wide oval
const SWIPE = 60;

const gameName = (id: string | null) => GAMES.find(g => g.id === id)?.name ?? 'Casino';
const initials = (name: string) => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
/** A stable color per player so everyone is easy to tell apart. */
const hueOf = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** Gold ring around the avatar that drains while it's that player's turn. */
function TimerRing({ left, total }: { left: number; total: number }) {
  const C = 2 * Math.PI * 27;
  return (
    <svg className="timer-ring" viewBox="0 0 60 60">
      <circle cx="30" cy="30" r="27" style={{
        strokeDasharray: C, '--c0': `${C * (1 - left / total)}`, '--c1': `${C}`, animationDuration: `${left}ms`,
      } as Vars} />
    </svg>
  );
}

async function shareTable(code: string, toast: (m: string) => void) {
  const url = `${location.origin}/?code=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Casino', text: `Join my table. Code: ${code}`, url });
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch { /* cancelled */ }
}

export function Table({ poker }: { poker: Poker }) {
  const s = poker.state!;
  const send = poker.send;
  const [toast, setToast] = useState<string | null>(null);
  const shownToast = poker.error ?? toast;
  const [chatOpen, setChatOpen] = useState(false);
  const { fresh, unread } = useChat(s.chat, s.you, chatOpen);
  useEffect(() => {
    if (!shownToast) return;
    const t = setTimeout(() => { poker.clearError(); setToast(null); }, 2500);
    return () => clearTimeout(t);
  }, [shownToast]);

  // ---- table size ----
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 280, h: 280 / TALL, wide: false });
  useLayoutEffect(() => {
    const el = wrapRef.current!;
    const measure = () => {
      const W = el.clientWidth - 90;
      const H = el.clientHeight - 120;
      // Fill the space we have: the oval's shape follows the screen, between tall and wide.
      const ratio = Math.min(WIDE, Math.max(TALL, W / H));
      const w = Math.max(180, Math.min(W, H * ratio));
      setSize({ w, h: w / ratio, wide: ratio > 1.2 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- seat geometry: you are always at the bottom, others go clockwise ----
  const meIndex = Math.max(0, s.seats.findIndex(x => x.id === s.you));
  const ids = s.seats.map(x => x.id).join(',');
  const geo = useMemo(() => {
    const n = s.seats.length;
    const cx = size.w / 2, cy = size.h / 2, rx = size.w / 2, ry = size.h / 2;
    const map = new Map<string, { seat: Pt; bet: Pt }>();
    s.seats.forEach((seat, i) => {
      const k = (i - meIndex + n) % n;
      const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
      const at = (f: number, da = 0, fy = f): Pt => ({ x: cx + rx * f * Math.cos(a + da), y: cy + ry * fy * Math.sin(a + da) });
      // Seats pulled in a little top and bottom so cards above the top seat clear the header.
      // Upper and side seats have their name plate below them, so their bets sit further in.
      const sin = Math.sin(a);
      // With two boards stacked in the middle (phones), bets sit beside their seat instead of
      // out over the boards.
      const stackedBoards = (s.split === 'double' || s.split === 'highlow') && !(size.wide && size.w >= 560);
      const sideBet = at(0.82, -0.3);
      // Your own seat drops into the margin below the table when two boards need the height.
      const fy = stackedBoards && k === 0 ? 1.16 : size.wide ? 0.98 : 0.93;
      map.set(seat.id, size.wide
        ? { seat: at(1.02, 0, fy), bet: stackedBoards ? sideBet : at(sin < -0.3 ? 0.52 : 0.66) }
        : { seat: at(1, 0, fy), bet: stackedBoards ? sideBet : at(sin < 0.5 ? 0.46 : 0.62) });
    });
    return map;
  }, [ids, meIndex, size.w, size.h, size.wide, s.split]);
  const center: Pt = { x: size.w / 2, y: size.h / 2 };
  const twoBoards = s.split === 'double' || s.split === 'highlow';
  // Leave room for the side seats so their cards never cover the board.
  // Two boards sit side by side only on a table wide enough for ten cards; on phones they stack.
  const sideBySide = size.wide && size.w >= 560;
  const stacked = twoBoards && !sideBySide;
  // Stacked boards fit between the top seat's name plate and your seat: label, board, a row
  // for the second label and the pot, then the second board.
  const seatFy = size.wide ? 0.98 : 0.93; // matches the seat geometry above
  const topClear = center.y - (size.h / 2) * seatFy + 60;
  const bottomClear = center.y + (size.h / 2) * 1.16 - 44; // your seat sits lower in this layout
  const stackH = bottomClear - topClear - 8;
  // Seats on the left and right edges reach into the table; the more seats, the wider they reach.
  const nSeats = s.seats.length;
  const sideRoom = nSeats >= 7 ? 160 : nSeats >= 5 ? 130 : 92;
  const boardW = sideBySide
    ? Math.min(50, (size.w * 0.74) / 11)
    : stacked
    ? Math.max(24, Math.min(52, (size.w - sideRoom - 40) / 5.3, (stackH - 46) / 2 / 1.4))
    : size.wide
    ? Math.min(64, (size.w * 0.5) / 5.4, (size.h * 0.34) / 1.4)
    : Math.min(52, (size.w - sideRoom) / 5.3, (size.h * 0.34) / 1.4);
  const cardH = boardW * 1.4;
  const labels = s.split === 'highlow' ? ['HIGH', 'LOW'] : ['BOARD 1', 'BOARD 2'];
  const rowW = boardW * 5 + 16;
  const stackMid = (topClear + bottomClear) / 2;
  const boards = !twoBoards
    ? [{ cards: s.board, x: center.x, y: center.y, label: '' }]
    : sideBySide
      ? [0, 1].map(i => ({ cards: i ? s.board2 : s.board, x: center.x + (i ? 1 : -1) * (rowW / 2 + 10), y: center.y + 6, label: labels[i] }))
      : [0, 1].map(i => ({ cards: i ? s.board2 : s.board, x: center.x, y: stackMid + 8 + (i ? 1 : -1) * (cardH / 2 + 14), label: labels[i] }));
  const potPt: Pt = stacked
    ? { x: center.x + rowW / 2 - 30, y: stackMid + 8 }
    : size.wide
    ? { x: center.x, y: center.y - cardH / 2 - 44 }
    : { x: center.x, y: center.y + cardH / 2 + 34 };
  const miniW = size.wide ? 30 : Math.min(26, size.w * 0.085);

  // ---- sounds and chip movement driven by state changes ----
  const prevRef = useRef<TableView | null>(null);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = s;
    if (!prev) return;
    const sameHand = prev.handNo === s.handNo;
    const add: Ghost[] = [];
    let chips = !sameHand && s.phase === 'playing';
    if (!sameHand && s.phase === 'playing') sfx.deal(s.seats.filter(x => x.inHand).length * 2);
    if (sameHand && s.board.length > prev.board.length) sfx.flip(s.board.length - prev.board.length);
    for (const p of prev.seats) {
      const now = s.seats.find(x => x.id === p.id);
      if (!now || !sameHand) continue;
      if (now.bet > p.bet) chips = true;
      const g = geo.get(p.id);
      if (p.bet > 0 && now.bet === 0 && g) add.push({ key: `c${s.handNo}-${p.id}-${s.street}`, amount: p.bet, from: g.bet, to: potPt, delay: 0 });
    }
    if (chips) sfx.chip();
    if (s.winners.length && !(sameHand && prev.winners.length)) {
      const delay = add.length ? 0.6 : 0.25;
      for (const w of s.winners) {
        const g = geo.get(w.id);
        if (g) add.push({ key: `w${s.handNo}-${w.id}`, amount: w.amount, from: potPt, to: g.seat, delay });
      }
      setTimeout(() => sfx.win(), delay * 1000 + 250);
    }
    const bj = s.bj;
    if (bj?.step === 'done' && prev.bj?.step !== 'done') {
      const nets: [string, number | undefined][] = [...bj.players.map(y => [y.id, y.net] as [string, number | undefined]), [bj.bankerId, bj.bankNet]];
      for (const [id, net] of nets) {
        const g = geo.get(id);
        if (g && net && net > 0) add.push({ key: `bj${s.handNo}-${id}`, amount: net, from: potPt, to: g.seat, delay: 0.6 });
      }
    }
    const bac = s.bac;
    if (bac?.step === 'done' && prev.bac?.step !== 'done') {
      const nets: [string, number | undefined][] = [...bac.seats.map(y => [y.id, y.net] as [string, number | undefined]), [bac.bankerId, bac.bankNet]];
      for (const [id, net] of nets) {
        const g = geo.get(id);
        if (g && net && net > 0) add.push({ key: `bac${s.handNo}-${id}`, amount: net, from: potPt, to: g.seat, delay: 0.6 });
      }
    }
    const cr = s.craps;
    if (cr?.step === 'done' && prev.craps?.step !== 'done') {
      for (const [id, net] of [...cr.seats.map(y => [y.id, y.net] as [string, number]), [cr.bankerId, cr.bankNet] as [string, number]]) {
        const g = geo.get(id);
        if (g && net > 0) add.push({ key: `cr${s.handNo}-${id}`, amount: net, from: potPt, to: g.seat, delay: 0.6 });
      }
    }
    if (s.toAct === s.you && prev.toAct !== s.you && !s.bj && !s.bac && !s.craps) sfx.turn();
    if (add.length) {
      setGhosts(g => [...g, ...add]);
      const keys = new Set(add.map(a => a.key));
      setTimeout(() => setGhosts(g => g.filter(x => !keys.has(x.key))), 2000);
    }
  }, [s]);

  useBlackjackSounds(s.bj, s.you);
  useBaccaratSounds(s.bac, s.you);
  useCrapsSounds(s.craps, s.you);
  // Restarts the turn ring after every blackjack move (each one resets the timer).
  const bjMoves = s.bj?.players.map(y => y.hands.map(h => h.cards.length).join('.')).join('|') ?? '';
  const me = s.seats.find(x => x.id === s.you);
  const dealer = s.bj || s.bac || s.craps ? undefined : s.seats.find(x => x.id === s.dealerId);
  const bankId = s.bj?.bankerId ?? s.bac?.bankerId ?? s.craps?.bankerId;
  const bankName = bankId ? (bankId === s.you ? 'You' : s.seats.find(x => x.id === bankId)?.name ?? '') : '';
  const inHandOrder = s.seats.filter(x => x.inHand);
  const dealDelay = (seat: SeatView, i: number) => {
    const n = inHandOrder.length;
    const k = (inHandOrder.indexOf(seat) - inHandOrder.findIndex(x => x.id === s.dealerId) - 1 + n) % n;
    return (k + i * n) * 0.09;
  };
  const showWinners = s.phase === 'showdown' && s.winners.length > 0;
  const actingSeat = s.seats.find(x => x.id === s.toAct);
  const turnCls = s.phase !== 'playing' || !actingSeat ? '' : actingSeat.id === s.you ? 'turn-me' : 'turn-other';
  const turnHue = actingSeat ? hueOf(actingSeat.name) : 190;
  const iWon = s.winners.find(w => w.id === s.you);
  const topHand = (iWon ?? s.winners[0])?.handName;
  const jackpot = iWon ? (topHand ? topHand.toUpperCase() : 'YOU WIN') : topHand ? topHand.toUpperCase() : null;
  const isWild = (c: Card | null) => s.wild && !!c && isAK47Wild(c);

  // Card picking for drop / arrange steps. Indexes into your hole cards.
  const [picked, setPicked] = useState<number[]>([]);
  const choosing = !!s.pending && !s.myReady && !!me && !me.folded;
  useEffect(() => setPicked([]), [s.pending?.kind, s.street, s.handNo, s.myReady]);
  const tapCard = (i: number) => {
    const p = s.pending;
    if (!choosing || !p) return;
    if (p.kind === 'drop') {
      setPicked(cur => cur.includes(i) ? cur.filter(x => x !== i) : cur.length < p.count ? [...cur, i] : [...cur.slice(1), i]);
    } else if (p.kind === 'drop_pair') {
      const a = i - (i % 2);
      setPicked(cur => cur[0] === a ? [] : [a, a + 1]);
    } else {
      // Arrange: first two taps make pair 1, next two pair 2, the rest is pair 3.
      setPicked(cur => {
        if (cur.includes(i)) return cur.slice(0, cur.indexOf(i));
        return cur.length < 4 ? [...cur, i] : cur;
      });
    }
  };
  const toastFn = (m: string) => setToast(m);

  return (
    <div className={`screen ${chatOpen && size.wide ? 'chat-side' : ''}`}>
      <header className="topbar">
        {s.practice
          ? <span className="pill gold">Practice</span>
          : <button className="pill gold" onClick={() => shareTable(s.code, toastFn)}><span className="invite-word">Invite · </span>{s.code}</button>}
        <div className="title">
          <div>{gameName(s.game)}</div>
          <small>
            {s.target ? `${s.target.farthest ? 'Farthest from' : 'Closest to'} ${s.target.value} · ` : ''}
            {s.bj ? `Bets ${fmt(s.bj.min)} to ${fmt(s.bj.max)}` : s.bac ? `Bets ${fmt(s.bac.min)} to ${fmt(s.bac.max)}` : s.craps ? `Bets ${fmt(s.craps.min)} to ${fmt(s.craps.max)}` : `Blinds ${fmt(s.blinds.sb)}/${fmt(s.blinds.bb)}`}
          </small>
        </div>
        <div className="top-right">
          <ChatButton unread={unread} onClick={() => setChatOpen(o => !o)} />
          <button className="pill" onClick={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }}>Leave</button>
        </div>
      </header>

      {!poker.connected && <div className="reconnecting">Reconnecting…</div>}

      <div className="table-wrap" ref={wrapRef}>
        <div className={`table ${size.wide ? 'wide' : ''} ${turnCls}`} style={{ width: size.w, height: size.h, '--turn-hue': turnHue } as Vars}>
          <div className="rail" />
          <div className="felt" />
          <div className="felt-logo">CASINO</div>

          {s.bj && <BJDealer bj={s.bj} bankName={bankName} width={boardW} x={center.x} y={center.y} />}

          {s.bac && <BacCenter bac={s.bac} houseName={bankName} width={Math.min(boardW, 56, Math.floor(size.w / 7.5))} x={center.x} y={center.y} />}

          {s.craps && <CrapsCenter c={s.craps} shooterName={s.craps.shooterId === s.you ? 'You' : s.seats.find(x => x.id === s.craps!.shooterId)?.name ?? ''}
            x={center.x} y={center.y} size={Math.max(34, Math.min(54, Math.floor(size.w / 9)))} />}

          {!s.bj && !s.bac && !s.craps && boards.map((b, bi) => (
          <div key={bi} className={`board ${stacked ? 'stacked' : ''}`} style={{ left: b.x, top: b.y }}>
            {b.label && <span className={`board-label ${b.label === 'LOW' ? 'low' : ''}`}>{b.label}</span>}
            {[0, 1, 2, 3, 4].map(i => b.cards[i]
              ? <CardView key={`${s.handNo}-${bi}-${i}`} card={b.cards[i]} width={boardW} className="flip-in" wild={isWild(b.cards[i])}
                  style={{ animationDelay: `${(i < 3 ? i * 0.15 : 0) + bi * 0.3}s` }} />
              : <div key={i} className="slot" style={{ width: boardW, height: cardH }} />)}
          </div>
          ))}

          {s.pot > 0 && !s.craps && (
            <ChipStack amount={s.pot} label="Pot" className={`pot ${stacked ? 'compact' : ''} ${showWinners ? 'paying' : ''}`}
              style={{ left: potPt.x, top: potPt.y }} />
          )}

          {s.seats.filter(x => x.bet > 0 && !s.craps).map(seat => {
            const g = geo.get(seat.id)!;
            return (
              <ChipStack key={`${seat.id}-${seat.bet}`} amount={seat.bet} className="push-in"
                style={{ left: g.bet.x, top: g.bet.y, '--fx': `${g.seat.x - g.bet.x}px`, '--fy': `${g.seat.y - g.bet.y}px` }} />
            );
          })}

          {ghosts.map(g => (
            <ChipStack key={g.key} amount={g.amount} className="ghost"
              style={{
                left: g.from.x, top: g.from.y, animationDelay: `${g.delay}s`,
                '--tx': `${g.to.x - g.from.x}px`, '--ty': `${g.to.y - g.from.y}px`,
              }} />
          ))}


          {s.seats.map(seat => {
            const g = geo.get(seat.id)!;
            const isMe = seat.id === s.you;
            const acting = s.toAct === seat.id;
            const cls = ['seat', acting && 'acting', seat.folded && 'folded', !seat.connected && 'away', seat.won && 'winner', isMe && 'me']
              .filter(Boolean).join(' ');
            return (
              <div key={seat.id} className={cls} style={{ left: g.seat.x, top: g.seat.y }}>
                {s.bj && !isMe && <BJSeatHands bj={s.bj} id={seat.id} width={miniW * 1.1} />}
                {!isMe && seat.cards.length > 0 && (
                  <div className="mini-cards">
                    {seat.cards.map((c, i) => {
                      const w = c ? miniW * 1.35 : miniW;
                      const overlap = i > 0 && seat.cards.length > 2 ? -w * (seat.cards.length > 3 ? 0.6 : 0.35) : 0;
                      return (
                        <CardView key={`${s.handNo}-${i}`} card={c} width={w} className="deal-in" wild={isWild(c)}
                          style={{ marginLeft: overlap, '--fx': `${center.x - g.seat.x}px`, '--fy': `${center.y - g.seat.y}px`, animationDelay: `${dealDelay(seat, i)}s` }} />
                      );
                    })}
                  </div>
                )}
                <div className="avatar" style={{ '--hue': hueOf(seat.name) } as Vars}>
                  {initials(seat.name)}
                  {dealer?.id === seat.id && <span className="dealer-btn" aria-label="Dealer">D</span>}
                  {acting && s.turnMsLeft != null && (
                    <TimerRing key={`${s.handNo}-${s.street}-${s.currentBet}-${seat.id}-${bjMoves}`} left={s.turnMsLeft} total={s.turnMsTotal} />
                  )}
                </div>
                <div className="plate">
                  <div className="name">{isMe ? 'You' : seat.name}{seat.bot && <em className="bot-tag">BOT</em>}</div>
                  <div className="chips-amt">{seat.allIn && s.phase === 'playing' ? 'ALL IN' : fmt(seat.chips)}</div>
                </div>
                {seat.handName && !isMe && !s.split && <div className="hand-name">{seat.handName}</div>}
                {s.bj?.bankerId === seat.id && <div className="bank-tag">BANK</div>}
                {(s.bac ?? s.craps)?.bankerId === seat.id && <div className="bank-tag">HOUSE</div>}
                {s.craps?.shooterId === seat.id && s.craps.step !== 'done' && <div className="bank-tag shooter">🎲 SHOOTER</div>}
                {!seat.connected && <div className="away-tag">away</div>}
                {seat.waiting && !s.craps && <div className="away-tag">{s.bac?.step === 'squeeze' ? 'squeezing…' : s.bac?.step === 'draw' ? 'deciding…' : s.bj || s.bac ? 'betting…' : 'choosing…'}</div>}
                {fresh[seat.id] && <SeatBubble key={fresh[seat.id].id} m={fresh[seat.id]} below={g.seat.y < size.h * 0.3} />}
              </div>
            );
          })}

          {s.pending && (
            <div className="table-banner">{pendingTitle(s.pending.kind, s.pending.count, true)}</div>
          )}
          {s.phase === 'choosing' && s.chooserId !== s.you && (
            <div className="table-banner">{dealer?.name ?? 'Dealer'} is picking the game…</div>
          )}
          {s.bj?.step === 'done' && <BJBanner bj={s.bj} seats={s.seats} you={s.you} />}
          {s.bac?.step === 'done' && <BacBanner bac={s.bac} seats={s.seats} you={s.you} />}
          {s.craps?.step === 'done' && <CrapsBanner c={s.craps} seats={s.seats} you={s.you} />}
          {showWinners && <Fireworks key={`fw-${s.handNo}`} seed={s.handNo} big={!!iWon} />}
          {showWinners && jackpot && <div key={`jp-${s.handNo}`} className="jackpot" style={{ fontSize: Math.min(44, Math.floor((size.w + 40) / (Math.min(jackpot.length, 16) * 0.78))) }}>{jackpot}</div>}
          {showWinners && (
            <div className="table-banner win">
              {s.winners.map(w => {
                const who = w.id === s.you ? 'You win' : `${s.seats.find(x => x.id === w.id)?.name ?? '?'} wins`;
                return <div key={w.id}>{who} {fmt(w.amount)}{w.handName ? ` · ${w.handName}` : ''}</div>;
              })}
            </div>
          )}
        </div>
      </div>

      <div className={`hand-area ${s.craps ? 'slim' : ''}`}>
        {s.bj ? <BJMyHands bj={s.bj} you={s.you} /> : s.bac ? <BacMine bac={s.bac} you={s.you} send={send} /> : s.craps ? <CrapsMine c={s.craps} you={s.you} /> : me && me.cards.length > 0
          ? s.split
            ? <SplitCards key={s.handNo} s={s} me={me} send={send} delay={dealDelay(me, 0)} />
            : <MyCards key={s.handNo} s={s} me={me} picked={picked} onTap={tapCard} delay={dealDelay(me, 0)} />
          : <div className="my-cards-empty" />}
        <div className="my-hand-name">
          {me?.folded ? 'Folded' : (s.myHandName ?? '').split(' · ').map(line => <div key={line}>{line}</div>)}
        </div>
      </div>

      {s.bj
        ? <BJActions s={s} bj={s.bj} me={me} send={send} />
        : s.bac
        ? <BacActions s={s} bac={s.bac} me={me} send={send} />
        : s.craps
        ? <CrapsActions s={s} c={s.craps} me={me} send={send} />
        : choosing && me
        ? <PendingControls s={s} me={me} picked={picked} setPicked={setPicked} send={send} />
        : <Actions s={s} me={me} send={send} />}

      {s.phase === 'lobby' && <WaitingRoom s={s} send={send} toast={toastFn} />}
      {s.phase === 'choosing' && s.chooserId === s.you && <GamePicker s={s} send={send} />}
      {chatOpen && <ChatPanel s={s} send={send} wide={size.wide} onClose={() => setChatOpen(false)} />}
      {shownToast && <div className="toast">{shownToast}</div>}
    </div>
  );
}

const PAIR_COLORS = ['#e8c45c', '#5cc8e8', '#e85c9a'];

/** Your cards shrink on short screens so the table above keeps enough room for the seats and boards. */
const heightCap = () => (window.innerHeight < 760 ? Math.max(48, Math.floor(window.innerHeight * 0.1)) : Infinity);

function pendingTitle(kind: string, count: number, everyone = false): string {
  if (kind === 'arrange') return everyone ? 'Everyone is making their pairs' : 'Make your 3 pairs: tap 2 cards, then 2 more';
  if (kind === 'drop_pair') return everyone ? 'Everyone drops a pair' : 'Tap the pair you want to drop';
  return everyone ? `Everyone drops ${count} card${count > 1 ? 's' : ''}` : `Tap ${count === 1 ? 'the card' : `${count} cards`} you want to drop`;
}

function MyCards({ s, me, picked, onTap, delay }: {
  s: TableView; me: SeatView; picked: number[]; onTap: (i: number) => void; delay: number;
}) {
  const [peek, setPeek] = useState(false);
  const p = s.pending;
  const choosing = !!p && !s.myReady && !me.folded;
  const up = peek || choosing || !!me.handName;
  const n = me.cards.length;
  const width = Math.min(window.innerWidth > 700 ? 100 : 80, heightCap(), Math.floor((Math.min(window.innerWidth, 560) - 48) / (n * 0.92 + 0.2)));
  const arranging = choosing && p!.kind === 'arrange';
  const grouped = s.pairs && !arranging && n > 2; // show locked pairs with a gap between them
  const pairOf = (i: number): number | null => {
    if (arranging) {
      const k = picked.indexOf(i);
      if (k >= 0) return Math.floor(k / 2);
      return picked.length >= 4 ? 2 : null;
    }
    return grouped ? Math.floor(i / 2) : null;
  };
  return (
    <div className={`my-cards ${me.folded ? 'folded' : ''} ${up ? 'up' : ''} ${choosing ? 'choosing' : ''}`}
      onClick={() => { if (!choosing) setPeek(v => !v); }} onContextMenu={e => e.preventDefault()}>
      {me.cards.map((c, i) => {
        const pair = pairOf(i);
        const isPicked = picked.includes(i) && !arranging;
        return (
          <div key={i} className={`my-card deal-up ${grouped && i % 2 === 1 && i < n - 1 ? 'pair-end' : ''}`}
            style={{ animationDelay: `${delay + i * 0.15}s` }}
            onClick={() => onTap(i)}>
            <div className={`tilt ${isPicked ? 'picked' : ''}`}
              style={{ '--rot': `${(i - (n - 1) / 2) * (n > 3 ? 4 : 7)}deg` } as Vars}>
              <FlipCard card={c} up={up} width={width} wild={s.wild && !!c && isAK47Wild(c)} />
              {pair != null && up && <span className="pair-tag" style={{ background: PAIR_COLORS[pair] }}>{pair + 1}</span>}
              {isPicked && <span className="drop-tag">DROP</span>}
            </div>
          </div>
        );
      })}
      {!up && !me.folded && <div className="peek-hint">Tap to look</div>}
    </div>
  );
}

/**
 * Split games: your cards in two labeled hands. Tap "Swap cards", then a card in each hand
 * to trade them. You can keep changing until showdown.
 */
function SplitCards({ s, me, send, delay }: { s: TableView; me: SeatView; send: (m: ClientMsg) => void; delay: number }) {
  const [peek, setPeek] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const split = SPLITS[s.split!];
  const cards = me.cards as Card[];
  const n = cards.length;
  const canSwap = s.phase === 'playing' && !me.folded;
  const up = peek || swapping || !!me.handName;
  // Short screens: smaller cards and a small swap button between the hands, so the table keeps its height.
  const short = window.innerHeight < 700;
  const width = Math.min(window.innerWidth > 700 ? 92 : 76, Math.floor(heightCap() * (short ? 0.68 : 0.8)), Math.floor((Math.min(window.innerWidth, 560) - 64) / (n * 0.95 + 0.2)));
  const groupOf = (i: number) => (i < split.sizes[0] ? 0 : 1);
  useEffect(() => { if (!canSwap) { setSwapping(false); setSel(null); } }, [canSwap]);

  const tap = (i: number) => {
    if (!swapping) return;
    if (sel == null || groupOf(sel) === groupOf(i)) { setSel(sel === i ? null : i); return; }
    const next = [...cards];
    [next[sel], next[i]] = [next[i], next[sel]];
    send({ t: 'arrange', cards: next });
    setSel(null);
  };
  const groups = [[...Array(split.sizes[0]).keys()], [...Array(n - split.sizes[0]).keys()].map(k => k + split.sizes[0])];
  const toggleSwap = () => { setSwapping(!swapping); setSel(null); setPeek(true); };
  const swapHint = sel == null ? 'Tap a card to move · Done' : 'Now tap a card in the other hand';

  return (
    <div className={`split-hand ${me.folded ? 'folded' : ''}`}>
      <div className={`my-cards split ${up ? 'up' : ''}`}
        onClick={() => { if (!swapping) setPeek(v => !v); }} onContextMenu={e => e.preventDefault()}>
        {groups.map((idxs, g) => (
          <Fragment key={g}>
          {g === 1 && short && canSwap && (
            <button className={`swap-mini ${swapping ? 'on' : ''}`} aria-label={swapping ? 'Done swapping' : 'Swap cards'}
              onClick={e => { e.stopPropagation(); toggleSwap(); }}>{swapping ? '✓' : '⇄'}</button>
          )}
          <div className="split-group">
            <div className="split-cards">
              {idxs.map(i => (
                <div key={i} className="my-card deal-up" style={{ animationDelay: `${delay + i * 0.12}s` }} onClick={() => tap(i)}>
                  <div className={`tilt ${sel === i ? 'picked' : ''}`}>
                    <FlipCard card={cards[i]} up={up} width={width} wild={false} />
                  </div>
                </div>
              ))}
            </div>
            <div className={`split-label ${s.split === 'highlow' && g === 1 ? 'low' : ''}`}>{split.labels[g]}</div>
          </div>
          </Fragment>
        ))}
        {!up && !me.folded && <div className="peek-hint">Tap to look</div>}
        {short && swapping && <div className="peek-hint">{swapHint}</div>}
      </div>
      {canSwap && !short && (
        <button className={`pill swap-btn ${swapping ? 'on' : ''}`} onClick={toggleSwap}>
          {swapping ? swapHint : '⇄ Swap cards'}
        </button>
      )}
    </div>
  );
}

function PendingControls({ s, me, picked, setPicked, send }: {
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
    <div className="actions">
      <div className="status">{pendingTitle(p.kind, p.count)}</div>
      {s.turnMsLeft != null && (
        <div className="timer wide" key={`${s.handNo}-${s.street}-${p.kind}`}>
          <i style={{ '--from': s.turnMsLeft / s.turnMsTotal, animationDuration: `${s.turnMsLeft}ms` } as Vars} />
        </div>
      )}
      <div className="row">
        {p.kind === 'arrange' && <button className="btn" onClick={() => setPicked([])}>Reset</button>}
        <button className="btn primary" disabled={!ready} onClick={submit}>{label}</button>
      </div>
    </div>
  );
}

function Actions({ s, me, send }: { s: TableView; me?: SeatView; send: (m: ClientMsg) => void }) {
  const myTurn = s.phase === 'playing' && s.toAct === s.you && !!me;
  const [raising, setRaising] = useState(false);
  const [amount, setAmount] = useState(s.minRaiseTo);
  useEffect(() => { setRaising(false); setAmount(s.minRaiseTo); }, [s.toAct, s.street, s.handNo, s.currentBet]);

  if (me && me.chips === 0 && !(s.phase === 'playing' && me.inHand && !me.folded)) {
    return (
      <div className="actions">
        <button className="btn primary" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</button>
      </div>
    );
  }

  if (!myTurn || !me) {
    const acting = s.seats.find(x => x.id === s.toAct);
    let text = '';
    if (s.phase === 'playing' && acting) text = `Waiting for ${acting.name}…`;
    if (s.pending) text = `Waiting for ${s.seats.filter(x => x.waiting).map(x => x.name).join(', ') || 'others'}…`;
    if (s.phase === 'choosing') text = 'New hand coming up';
    return <div className="actions"><div className="status">{text || s.log[s.log.length - 1] || ''}</div></div>;
  }

  const bets = s.seats.reduce((t, x) => t + x.bet, 0);
  const potTotal = s.pot + bets;
  const clamp = (v: number) => Math.max(s.minRaiseTo, Math.min(s.maxRaiseTo, Math.round(v)));
  const canRaise = s.maxRaiseTo > s.currentBet && s.maxRaiseTo > me.bet + s.callAmount;
  const verb = s.currentBet === 0 ? 'Bet' : 'Raise';
  const allInAmount = amount >= s.maxRaiseTo;
  const doRaise = () => send({ t: 'act', action: allInAmount ? 'allin' : 'raise', amount });

  if (raising) {
    const quick: [string, number][] = [
      ['Min', s.minRaiseTo],
      ['½ Pot', clamp(s.currentBet + (potTotal + s.callAmount) / 2)],
      ['Pot', clamp(s.currentBet + potTotal + s.callAmount)],
      ['All in', s.maxRaiseTo],
    ];
    return (
      <div className="actions raise-panel">
        <div className="row quick">
          {quick.map(([label, v]) => (
            <button key={label} className={`chip-btn ${amount === v ? 'on' : ''}`} onClick={() => setAmount(v)}>{label}</button>
          ))}
        </div>
        <input type="range" min={s.minRaiseTo} max={s.maxRaiseTo} step={s.blinds.sb}
          value={amount} onChange={e => setAmount(clamp(Number(e.target.value)))} />
        <div className="row">
          <button className="btn" onClick={() => setRaising(false)}>Back</button>
          <PushChips amount={amount} label={allInAmount ? 'All in' : `${verb} to`} onPush={doRaise} />
        </div>
      </div>
    );
  }

  return (
    <div className="actions">
      <div className="row">
        <button className="btn fold" onClick={() => send({ t: 'act', action: 'fold' })}>Fold</button>
        {s.callAmount === 0
          ? <button className="btn call" onClick={() => send({ t: 'act', action: 'check' })}>Check</button>
          : <button className="btn call" onClick={() => send({ t: 'act', action: 'call' })}>
              {s.callAmount >= me.chips ? 'All in' : 'Call'} {fmt(s.callAmount)}
            </button>}
        {canRaise && <button className="btn raise" onClick={() => setRaising(true)}>{verb}</button>}
      </div>
    </div>
  );
}

/** Drag the chip stack up toward the table to bet, like pushing chips in. Tapping the button also works. */
function PushChips({ amount, label, onPush }: { amount: number; label: string; onPush: () => void }) {
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const armed = dy < -SWIPE;
  const reset = () => { start.current = null; setDy(0); };
  return (
    <div className="push"
      onPointerDown={e => { start.current = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ok */ } }}
      onPointerMove={e => { if (start.current != null) setDy(Math.max(-140, Math.min(0, e.clientY - start.current))); }}
      onPointerUp={() => { if (start.current != null && (armed || dy > -6)) onPush(); reset(); }}
      onPointerCancel={reset}>
      <div className={`push-chips ${armed ? 'armed' : ''}`} style={{ transform: `translateY(${dy}px)` }}>
        <ChipStack amount={amount} className="static" />
      </div>
      <div className="push-label">{armed ? 'Release to push' : `${label} ${fmt(amount)}`}</div>
    </div>
  );
}

function WaitingRoom({ s, send, toast }: { s: TableView; send: (m: ClientMsg) => void; toast: (m: string) => void }) {
  const isHost = s.hostId === s.you;
  const ready = s.seats.filter(x => x.chips > 0).length >= 2;
  return (
    <div className="sheet">
      <div className="sheet-title">Table {s.code}</div>
      <p className="muted">Send this code to your friends. Starting chips {fmt(s.startingChips)}, blinds {fmt(s.blinds.sb)}/{fmt(s.blinds.bb)}.</p>
      <button className="btn" onClick={() => shareTable(s.code, toast)}>Share invite</button>
      <ul className="players">
        {s.seats.map(x => (
          <li key={x.id}>
            <span className="avatar sm">{initials(x.name)}</span>
            {x.id === s.you ? `${x.name} (you)` : x.name}
            {x.id === s.hostId && <em>host</em>}
            {!x.connected && <em>away</em>}
          </li>
        ))}
      </ul>
      {isHost
        ? <button className="btn primary" disabled={!ready} onClick={() => send({ t: 'start' })}>
            {ready ? 'Start game' : 'Waiting for players…'}
          </button>
        : <p className="muted center">Waiting for the host to start…</p>}
    </div>
  );
}

function GamePicker({ s, send }: { s: TableView; send: (m: ClientMsg) => void }) {
  const [custom, setCustom] = useState(false);
  const [blackjack, setBlackjack] = useState(false);
  const [baccarat, setBaccarat] = useState(false);
  const [craps, setCraps] = useState(false);
  const [poker, setPoker] = useState(false);
  const seated = s.seats.filter(x => x.chips > 0).length;
  const myChips = s.seats.find(x => x.id === s.you)?.chips ?? 0;

  const [target, setTarget] = useState('500');
  const [farthest, setFarthest] = useState(false);
  const value = Number(target);
  const valid = target.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 999;
  if (blackjack) return <BlackjackLimits s={s} myChips={myChips} send={send} back={() => setBlackjack(false)} />;
  if (baccarat) return <BaccaratSetup s={s} myChips={myChips} send={send} back={() => setBaccarat(false)} />;
  if (craps) return <CrapsSetup s={s} myChips={myChips} send={send} back={() => setCraps(false)} />;

  if (custom) {
    return (
      <div className="sheet">
        <div className="sheet-title">Triple 9 Custom</div>
        <p className="muted">Pick the number everyone plays for (0 to 999).</p>
        <input className="target-input" inputMode="numeric" maxLength={3} value={target}
          onChange={e => setTarget(e.target.value.replace(/\D/g, ''))} />
        <div className="row">
          <button className={`chip-btn ${!farthest ? 'on' : ''}`} onClick={() => setFarthest(false)}>Closest wins</button>
          <button className={`chip-btn ${farthest ? 'on' : ''}`} onClick={() => setFarthest(true)}>Farthest wins</button>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setCustom(false)}>Back</button>
          <button className="btn primary" disabled={!valid}
            onClick={() => send({ t: 'choose', game: 'triple9_custom', target: value, farthest })}>Deal</button>
        </div>
      </div>
    );
  }

  const pick = (id: GameId) => (id === 'triple9_custom' ? setCustom(true) : id === 'blackjack' ? setBlackjack(true) : id === 'baccarat' ? setBaccarat(true) : id === 'craps' ? setCraps(true) : send({ t: 'choose', game: id }));
  const auto = !s.practice && s.turnMsLeft != null && <p className="muted center">Hold'em starts automatically if you don't pick.</p>;

  if (poker) {
    return (
      <div className="sheet">
        <div className="sheet-title">Poker: pick a way to play</div>
        <div className="games">
          {GAMES.filter(g => categoryOf(g.id) === 'poker').map(g => {
            const tooMany = seated > g.maxPlayers;
            return (
              <button key={g.id} className="game" disabled={!g.ready || tooMany} onClick={() => pick(g.id)}>
                <strong>{g.name}</strong>
                <span>{!g.ready ? 'Coming soon' : tooMany ? `Max ${g.maxPlayers} players` : g.blurb}</span>
              </button>
            );
          })}
        </div>
        <div className="row"><button className="btn" onClick={() => setPoker(false)}>Back</button></div>
        {auto}
      </div>
    );
  }

  return (
    <div className="sheet">
      <div className="sheet-title">{s.practice ? 'Pick the next game' : "You're dealing, pick the game"}</div>
      <div className="categories">
        {CATEGORIES.map(c => (
          <button key={c.id} className={`category cat-${c.id}`} onClick={() => (c.id === 'poker' ? setPoker(true) : pick(c.id))}>
            <span className="cat-icon">{c.icon}</span>
            <strong>{c.name}</strong>
            <span>{c.blurb}</span>
          </button>
        ))}
      </div>
      {auto}
    </div>
  );
}

/** Blackjack: whoever picks it is the bank and sets the table limits. */
function BlackjackLimits({ s, myChips, send, back }: { s: TableView; myChips: number; send: (m: ClientMsg) => void; back: () => void }) {
  const toCents = (v: string) => Math.round(parseFloat(v) * 100);
  const [min, setMin] = useState(fmt(s.blinds.bb));
  const [max, setMax] = useState(fmt(Math.min(s.blinds.bb * 10, myChips)));
  const lo = toCents(min);
  const hi = toCents(max);
  const [rules, setRules] = useState<BJRules>({ variant: 'classic', decks: 2, h17: false, das: true, surrender: false, sides: { pp: false, t213: false, buster: false } });
  const set = (r: Partial<BJRules>) => setRules(v => ({ ...v, ...r }));
  const freebet = rules.variant === 'freebet';
  const Toggle = ({ on, label, flip }: { on: boolean; label: string; flip: () => void }) => (
    <button className={`chip-btn ${on ? 'on' : ''}`} onClick={flip}>{label}</button>
  );
  const problem = !(lo > 0) ? 'Set a min bet'
    : !(hi >= lo) ? 'Max bet must be at least the min bet'
    : hi > myChips ? `As the bank you need the max bet in chips (you have ${fmt(myChips)})`
    : null;
  return (
    <div className="sheet">
      <div className="sheet-title">Blackjack</div>
      <p className="muted">You're the bank: everyone else plays against your chips. Set the table limits.</p>
      <div className="row">
        <label className="field"><span>Min bet</span><input inputMode="decimal" value={min} onChange={e => setMin(e.target.value)} /></label>
        <label className="field"><span>Max bet</span><input inputMode="decimal" value={max} onChange={e => setMax(e.target.value)} /></label>
      </div>
      <div className="bj-opts">
        <div className="row">
          {BJ_VARIANTS.map(v => <Toggle key={v.id} on={rules.variant === v.id} label={v.name} flip={() => set({ variant: v.id, surrender: v.id === 'freebet' ? false : rules.surrender })} />)}
        </div>
        <p className="muted">{BJ_VARIANTS.find(v => v.id === rules.variant)!.blurb}</p>
        <div className="bj-opt"><span>Decks</span><div className="row quick">{[2, 4, 6, 8].map(d => <Toggle key={d} on={rules.decks === d} label={`${d}`} flip={() => set({ decks: d })} />)}</div></div>
        <div className="bj-opt"><span>Bank on soft 17</span><div className="row quick"><Toggle on={!rules.h17} label="Stands" flip={() => set({ h17: false })} /><Toggle on={rules.h17} label="Hits" flip={() => set({ h17: true })} /></div></div>
        <div className="bj-opt"><span>Double after split</span><div className="row quick"><Toggle on={rules.das} label="Yes" flip={() => set({ das: true })} /><Toggle on={!rules.das} label="No" flip={() => set({ das: false })} /></div></div>
        {!freebet && <div className="bj-opt"><span>Surrender</span><div className="row quick"><Toggle on={rules.surrender} label="Yes" flip={() => set({ surrender: true })} /><Toggle on={!rules.surrender} label="No" flip={() => set({ surrender: false })} /></div></div>}
        <div className="bj-opt col"><span>Side bets</span>
          {BJ_SIDES.map(x => (
            <label key={x.id} className="bj-side-toggle">
              <input type="checkbox" checked={rules.sides[x.id]} onChange={e => set({ sides: { ...rules.sides, [x.id]: e.target.checked } as Record<BJSide, boolean> })} />
              <span><b>{x.name}</b> · {x.blurb}<small>{x.pays}</small></span>
            </label>
          ))}
        </div>
      </div>
      <p className="muted">Blackjack pays 3 to 2. The bank draws to 16 and {rules.h17 ? 'hits' : 'stands on'} soft 17. You pay winning side bets from the bank too.</p>
      {problem && <p className="muted bj-problem">{problem}</p>}
      <div className="row">
        <button className="btn" onClick={back}>Back</button>
        <button className="btn primary" disabled={!!problem} onClick={() => send({ t: 'choose', game: 'blackjack', bj: { min: lo, max: hi, rules } })}>Deal</button>
      </div>
    </div>
  );
}

const SPARK_COLORS = ['#ff2bd6', '#19e8ff', '#ffd84d', '#8b5cff', '#2bff9a', '#ffffff'];

/** Neon fireworks over the table at showdown. Deterministic per hand so re-renders don't reshuffle them. */
function Fireworks({ seed, big }: { seed: number; big: boolean }) {
  let x = (seed * 9301 + 49297) % 233280;
  const rnd = () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
  const bursts = Array.from({ length: big ? 6 : 3 }, (_, b) => {
    const color = SPARK_COLORS[Math.floor(rnd() * SPARK_COLORS.length)];
    const n = 18;
    return {
      left: `${15 + rnd() * 70}%`, top: `${12 + rnd() * 45}%`, delay: 0.45 + b * 0.32 + rnd() * 0.15,
      sparks: Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.2;
        const r = 46 + rnd() * 34;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, a: (a * 180) / Math.PI, c: rnd() < 0.7 ? color : SPARK_COLORS[Math.floor(rnd() * 6)] };
      }),
    };
  });
  return (
    <div className="fireworks" aria-hidden="true">
      {bursts.map((b, bi) => (
        <div key={bi} className="burst" style={{ left: b.left, top: b.top }}>
          {b.sparks.map((p, i) => (
            <i key={i} className="spark" style={{ '--x': `${p.x}px`, '--y': `${p.y}px`, '--a': `${p.a}deg`, '--c': p.c, '--d': `${b.delay}s` } as Vars} />
          ))}
        </div>
      ))}
    </div>
  );
}
