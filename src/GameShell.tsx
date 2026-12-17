import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GAMES, fmt, isAK47Wild } from '../shared/types';
import type { Card, SeatView, TableView } from '../shared/types';
import { CardView, ChipStack } from './Card';
import { BlackjackScreen, useBlackjackSounds } from './screens/Blackjack';
import { BaccaratScreen, useBaccaratSounds } from './screens/Baccarat';
import { CrapsScreen, useCrapsSounds } from './screens/Craps';
import { PendingControls, PokerActions, PokerSidebar, PokerTable, isPokerGame, pendingTitle } from './screens/Poker';
import { PartyRoom } from './screens/PartyRoom';
import { Picker } from './screens/Picker';
import { BigWin } from './screens/BigWin';
import { WinToast } from './screens/Toast';
import { EndNight } from './screens/EndNight';
import { SecretBanner } from './components/SecretBanner';
import { isNightOver } from './screens/nightApi';
import { SettingsSheet } from './screens/SettingsSheet';
import { SittingOutNote } from './screens/SittingOutNote';
import { ChatButton, FeedBubble, ReactButton, ReactionLayer, TableTalk, useTableTalk } from './TableTalk';
import { LayoutShell, useLayoutMode } from './ui/layout';
import { Swirl } from './ui/Swirl';
import type { Poker } from './net';
import { sfx } from './sound';
import { hueOf, initials, shareTable } from './util';
import type { Vars } from './util';

type Pt = { x: number; y: number };
interface Ghost { key: string; amount: number; from: Pt; to: Pt; delay: number }

const TALL = 0.62; // phone: tall oval (width / height)
const WIDE = 1.9;  // laptop: wide oval

const gameName = (id: string | null) => GAMES.find(g => g.id === id)?.name ?? 'Casino';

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

export function GameShell({ poker }: { poker: Poker }) {
  const s = poker.state!;
  const send = poker.send;
  const [toast, setToast] = useState<string | null>(null);
  const shownToast = poker.error ?? toast;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const talk = useTableTalk(s, send, poker.onReaction);
  // Poker hands (and the dealer's pick after one) use the Arcade poker table screen.
  const pokerView = !s.bj && !s.bac && !s.craps && s.phase !== 'lobby' && (s.phase !== 'choosing' || isPokerGame(s.game));
  const layout = useLayoutMode();
  useEffect(() => {
    if (!shownToast) return;
    const t = setTimeout(() => { poker.clearError(); setToast(null); }, 2500);
    return () => clearTimeout(t);
  }, [shownToast]);

  // ---- table size ----
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 280, h: 280 / TALL, wide: false });
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return; // poker and the house games draw their own screens (no oval table)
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
  }, [pokerView, !!s.bj]);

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

  // Blackjack: its own party layout (SPEC 4.6) instead of the oval table.
  if (s.bj) {
    // receivedAt is performance.now(); the shared Timer counts in Date.now().
    const deadline = s.turnMsLeft != null ? Date.now() - (performance.now() - poker.receivedAt) + Math.min(s.turnMsLeft, s.turnMsTotal) - 1 : undefined;
    return (
      <Swirl game="bj">
        <LayoutShell
          mode={layout} className="bjp-shell"
          talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
          sidebar={<TableSidebar s={s} />}
          talk={as => <TableTalk talk={talk} as={as} />}
        >
          <BlackjackScreen s={s} bj={s.bj} send={send} talk={talk} deadline={deadline} docked={layout === 'three'}
            onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
            onLeave={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }} />
          {!poker.connected && <div className="reconnecting">Reconnecting…</div>}
          <SecretBanner poker={poker} me={s.you} />
          {s.hostId === s.you && <SettingsSheet s={s} send={send} open={settingsOpen} onClose={() => setSettingsOpen(false)} />}
          <WinToast s={s} />
          {!isNightOver(s) && <BigWin s={s} send={send} />}
          {isNightOver(s) && <EndNight s={s} send={send} toast={toastFn} />}
          <SittingOutNote s={s} />
          {shownToast && <div className="toast">{shownToast}</div>}
        </LayoutShell>
      </Swirl>
    );
  }

  return (
    <LayoutShell
      mode={layout}
      className={pokerView ? 'pk-shell' : ''}
      talkOpen={talk.open && !s.bac} onTalkClose={() => talk.setOpen(false)}
      sidebar={pokerView ? <PokerSidebar s={s} send={send} talk={talk} onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined} /> : <TableSidebar s={s} />}
      talk={as => <TableTalk talk={talk} as={as} />}
    >
      {pokerView && (
        <PokerTable s={s} send={send} connected={poker.connected} talk={talk} layout={layout}
          onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
          picked={picked} setPicked={setPicked} onTapCard={tapCard} />
      )}
      {!pokerView && (<>
      <header className="topbar">
        {s.practice
          ? <span className="pill gold">Practice</span>
          : <button className="pill gold" onClick={() => shareTable(s.code, toastFn)}><span className="invite-word">Invite · </span>{s.code}</button>}
        <div className="title">
          <div>{gameName(s.game)}</div>
          <small>
            {s.target ? `${s.target.farthest ? 'Farthest from' : 'Closest to'} ${s.target.value} · ` : ''}
            {s.bac ? `Bets ${fmt(s.bac.min)} to ${fmt(s.bac.max)}` : s.craps ? `Bets ${fmt(s.craps.min)} to ${fmt(s.craps.max)}` : `Blinds ${fmt(s.blinds.sb)}/${fmt(s.blinds.bb)}`}
          </small>
        </div>
        <div className="top-right">
          {s.hostId === s.you && !s.practice && s.phase !== 'lobby' && !isNightOver(s) && (
            <button className="pill" onClick={() => { if (confirm('End the night for everyone?')) send({ t: 'end_night', tz: new Date().getTimezoneOffset() }); }}>End night</button>
          )}
          {/* Craps has its own header with Chat and React; keep only one set in the DOM. */}
          {!s.craps && layout !== 'three' && <ChatButton talk={talk} />}
          {!s.craps && <ReactButton talk={talk} />}
          {s.hostId === s.you && s.phase !== 'lobby' && <button className="pill" onClick={() => setSettingsOpen(true)}>Settings</button>}
          <button className="pill" onClick={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }}>Leave</button>
        </div>
      </header>

      {!poker.connected && <div className="reconnecting">Reconnecting…</div>}

      <div className="table-wrap" ref={wrapRef}>
        <div className={`table ${size.wide ? 'wide' : ''} ${turnCls}`} style={{ width: size.w, height: size.h, '--turn-hue': turnHue } as Vars}>
          <div className="rail" />
          <div className="felt" />
          <div className="felt-logo">CASINO</div>



          {/* Craps draws its own full screen (CrapsScreen, below). */}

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
                {!seat.connected && <div className="away-tag">away</div>}
                {seat.waiting && !s.craps && <div className="away-tag">{s.bac?.step === 'squeeze' ? 'squeezing…' : s.bac?.step === 'draw' ? 'deciding…' : s.bj || s.bac ? 'betting…' : 'choosing…'}</div>}
                <FeedBubble talk={talk} playerId={seat.id} below={g.seat.y < size.h * 0.3} />
              </div>
            );
          })}

          {s.pending && (
            <div className="table-banner">{pendingTitle(s.pending.kind, s.pending.count, true)}</div>
          )}
          {s.phase === 'choosing' && s.chooserId !== s.you && (
            <div className="table-banner">{dealer?.name ?? 'Dealer'} is picking the game…</div>
          )}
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
        {s.bj || s.bac ? null : me && me.cards.length > 0 && !s.craps
          ? null /* poker hands render in PokerTable */
          : <div className="my-cards-empty" />}
        <div className="my-hand-name">
          {me?.folded ? 'Folded' : (s.myHandName ?? '').split(' · ').map(line => <div key={line}>{line}</div>)}
        </div>
      </div>

      {s.bac
        ? null
        : s.craps
        ? null
        : choosing && me
        ? <PendingControls s={s} me={me} picked={picked} setPicked={setPicked} send={send} />
        : <PokerActions s={s} me={me} send={send} />}
      </>)}

      {s.phase === 'lobby' && <PartyRoom s={s} send={send} toast={toastFn} />}
      {s.phase === 'choosing' && <Picker s={s} send={send} error={poker.error} />}
      {s.craps && <CrapsScreen s={s} c={s.craps} me={me} send={send} talk={talk} docked={layout === 'three'}
        onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined}
        onLeave={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }} />}
      {s.bac && <BaccaratScreen s={s} send={send} talk={talk} onSettings={s.hostId === s.you ? () => setSettingsOpen(true) : undefined} />}
      {s.hostId === s.you && s.phase !== 'lobby' && <SettingsSheet s={s} send={send} open={settingsOpen} onClose={() => setSettingsOpen(false)} />}
      <SecretBanner poker={poker} me={s.you} />
      <WinToast s={s} />
      {!isNightOver(s) && <BigWin s={s} send={send} />}
      {isNightOver(s) && <EndNight s={s} send={send} toast={toastFn} />}
      {!s.bac && !pokerView && <ReactionLayer talk={talk} />}
      <SittingOutNote s={s} />
      {shownToast && <div className="toast">{shownToast}</div>}
    </LayoutShell>
  );
}

/** Placeholder sidebar slot content (laptop only): game, code and players. Game screens replace it with their own. */
function TableSidebar({ s }: { s: TableView }) {
  return (
    <>
      <div className="sidebar-block">
        <div className="sidebar-title">{gameName(s.game)}</div>
        {!s.practice && <small>Table {s.code}</small>}
      </div>
      <ul className="sidebar-players">
        {s.seats.map(x => (
          <li key={x.id} className={x.id === s.toAct ? 'acting' : ''}>
            <span>{x.id === s.you ? 'You' : x.name}</span><b>{fmt(x.chips)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}
