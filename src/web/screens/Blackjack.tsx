// Web Blackjack (>= 900px): WebShell with the players + round feed in the rail, the bank and every
// player's box across the felt, and every action in the dock (never inside a scroller).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmt } from '../../../shared/types';
import type { BJHandView, BJSeatView, BJView, ClientMsg, TableView } from '../../../shared/types';
import type { TableCore } from '../../common/useTableCore';
import { bankLabel, feedName,
  RESULT, SIDE_SHORT, STATUS_LABEL, bjAct, eventText, seatStake, sideLines, statusOf, totalLabel, peelOf, turnAt, useBetPick, useBlackjackView, variantLabel,
} from '../../common/blackjack';
import { BlackjackCard, PeelSpot } from '../../common/BlackjackCard';
import { FeedBubble, TableTalk } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { fmtNet } from '../../ui/format';
import { Inset } from '../../ui/Panel';
import { TurnBanner } from '../../ui/TurnBanner';
import { useCompact } from '../../common/formFactor';
import { TapTip } from '../../ui/TapTip';
import { WebShell, useTalkAs, useTalkDocked } from '../WebShell';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import '../blackjack.css';

type View = ReturnType<typeof useBlackjackView>;

/** Content box of an element (px), kept up to date with a ResizeObserver. */
function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setBox(b => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

const OVERLAP = 0.8; // each later card in a hand shows this share of its width (the rank stays readable)
/** Card width that fits `hands` side by side in a w x h box, with room for the total badge under each hand. */
function cardWidthFor(hands: number[], w: number, h: number, badge: number, max = 150): number {
  if (!w || !h) return 56;
  const n = Math.max(1, hands.length);
  w -= n * 16 + (n - 1) * 20; // hand padding + ring, gap between split hands
  const units = hands.reduce((t, k) => t + 1 + OVERLAP * Math.max(0, k - 1), 0) + 0.4 * (n - 1) + 0.25;
  const byW = w / Math.max(units, 1.25);
  const byH = (h - badge) / 1.48;
  return Math.round(Math.max(28, Math.min(byW, byH, max)));
}

function HandCards({ bj, id, k, h, cw, ring, seed, on, you }: {
  bj: BJView; id: string; k: number; h: BJHandView; cw: number; ring?: boolean; seed: string; on?: boolean; you: string;
}) {
  const bust = h.total > 21;
  return (
    <div className={`bjw-hand ${on ? 'on' : ''}`}>
      <div className="bjw-cards">
        {h.cards.map((c, i) => <BlackjackCard key={`${seed}-${i}`} card={c} width={cw} ring={ring} seed={`${seed}-${i}`}
          turn={turnAt(bj, id, k, i, h.cards.length)} you={you}
          style={{ marginLeft: i ? -Math.round(cw * (1 - OVERLAP)) : 0 }} />)}
      </div>
      <div className="bjw-hand-tags">
        {h.total > 0 && <span className={`bjw-badge ${bust ? 'bust' : ''}`}>{bust ? `bust ${h.total}` : totalLabel(h)}</span>}
        {h.result && <span className={`bjw-result bjw-result--${h.result}`}>{RESULT[h.result]}</span>}
      </div>
    </div>
  );
}

/** The betting circle on the felt before cards are dealt. */
function BetSpot({ y }: { y: BJSeatView }) {
  const stake = seatStake(y);
  return (
    <div className={`bjw-spot ${stake > 0 ? 'on' : ''}`}>
      {stake > 0 && <Chip cents={y.bet ?? stake} size={36} />}
      <span className="px-num">{y.bet === null ? 'Betting…' : y.bet === 0 ? 'Sits out' : fmt(stake)}</span>
    </div>
  );
}

// ---------- the felt ----------

function BankZone({ s, bj, v, talk, onTurn }: { s: TableView; bj: BJView; v: View; talk: Talk; onTurn: (n: number) => void }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const shown = bj.dealer.filter(Boolean).length - (bj.turn?.hand === null && bj.turn.turning ? 1 : 0); // turned and counted
  const bust = (bj.dealerTotal ?? 0) > 21;
  const settled = bj.step === 'done' && bj.bankNet !== undefined;
  const tag = bj.dealerTotal == null ? null : shown < 2 ? `shows ${bj.dealerTotal}` : bust ? `bust ${bj.dealerTotal}` : `has ${bj.dealerTotal}`;
  const name = v.nameOf(bj.bankerId);
  const cw = cardWidthFor([Math.max(2, bj.dealer.length)], box.w * 0.7, box.h, 0, 140);
  const peel = v.iAmBank ? peelOf(bj, s.you) : null;
  const compact = useCompact(); // app on a phone: chips sit by the name, the rail is folded away
  const bankSeat = s.seats.find(x => x.id === bj.bankerId);
  return (
    <section className={`bjw-bank ${v.iAmBank ? 'bjw-bank--me' : ''}`} aria-label="The bank">
      <div className="bjw-bank-who">
        <AvatarTile name={name} seat={v.seatOf(bj.bankerId)} size={36} house />
        <span className="px-label">{bankLabel(bj, s.you, name)}</span>
        {compact && bankSeat && <b className="px-num bjw-box-chips">{fmt(bankSeat.chips)}</b>}
        {bj.botBank && <span className="bjw-tag">bot</span>}
        <FeedBubble talk={talk} playerId={bj.bankerId} />
      </div>
      {/* The empty left side of the bank's row: clear of its cards and its total. */}
      {peel && <PeelSpot key={peel.turn.n} {...peel} width={Math.round(Math.max(92, Math.min(150, box.h / 1.1)))} onTurn={onTurn} label="Bank card" className="bjw-bank-peel" />}
      <div className="bjw-bank-row">
        <div className="bjw-bank-cards" ref={ref}>
          {bj.dealer.length === 0
            ? <span className="bjw-muted">Waiting for bets</span>
            : bj.dealer.map((c, i) => <BlackjackCard key={`${s.handNo}-${i}`} card={c} width={cw} seed={`bank-${s.handNo}-${i}`}
                turn={turnAt(bj, bj.bankerId, null, i, bj.dealer.length)} you={s.you}
                style={{ marginLeft: i ? -Math.round(cw * (1 - OVERLAP)) : 0 }} />)}
        </div>
        <div className="bjw-bank-side">
          {tag && <span className={`bjw-badge big ${bust ? 'bust' : ''}`}>{tag}</span>}
          {(v.iAmBank || settled) && (settled
            ? <span className="bjw-money"><span className="px-label">{v.iAmBank ? 'Your net' : 'Bank net'}</span><b className={`px-num ${fmtNet(bj.bankNet!).cls}`}>{fmtNet(bj.bankNet!).text}</b></span>
            : <span className="bjw-money"><span className="px-label">At stake vs you</span><b className="px-num">{fmt(bj.atStake)}</b></span>)}
        </div>
      </div>
      <p className="bjw-felt-print" aria-hidden="true">
        <span>{variantLabel(bj)}</span><span>Bank draws to 16, stands on 17</span>{bj.rules.variant === 'classic' && <span>Insurance pays 2 to 1</span>}
      </p>
    </section>
  );
}

const HAND_MIN = 84; // room a hand needs above the card you peel
const PEEL_MIN = 84; // a narrower card is too small to peel

function PlayerBox({ s, bj, y, v, talk, compact, onTurn, out }: { s: TableView; bj: BJView; y: BJSeatView; v: View; talk: Talk; compact: boolean; onTurn: (n: number) => void; out: 'up' | 'down' }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const you = y.id === s.you;
  const phone = useCompact();
  const status = statusOf(bj, y, v.next);
  const hands = y.hands.filter(h => h.cards.length);
  const active = bj.active?.id === y.id;
  const stake = seatStake(y);
  const sides = sideLines(bj, y, true);
  // The total badge overlaps the bottom of the cards (half a --fs-num line sticks out).
  // Split hands sit side by side, or stacked when that gives bigger cards (tall boxes).
  const counts = hands.map(h => Math.max(2, h.cards.length)); // sized for two from the first card, so the deal never resizes it
  // Peeling: your hands move to the top of the box and the large card lies under them. In a box too short
  // for both (two rows of players) it lies just outside, over a neighbour instead of over your hand.
  const peel = you ? peelOf(bj, s.you) : null;
  const under = Math.min(150, (box.h - HAND_MIN) / 1.4);
  const inside = under >= PEEL_MIN;
  const handsH = peel && inside ? box.h - under * 1.4 - 10 : box.h;
  const row = cardWidthFor(counts, box.w, handsH, 22, 130);
  const col = counts.length > 1 ? cardWidthFor([Math.max(...counts)], box.w, handsH / counts.length - 12, 22, 130) : 0;
  const stacked = col > row;
  const cw = stacked ? col : row;
  const name = you ? 'You' : v.nameOf(y.id);
  const dots = sides.map(x => <span key={x.key} className={`bjw-side-dot ${x.cls}`}><Chip cents={x.cents} size={18} /></span>);
  return (
    <article className={`bjw-box ${you ? 'bjw-box--you' : ''} ${active ? 'bjw-box--active' : ''} ${peel ? `bjw-box--peel ${inside ? 'bjw-box--in' : ''}` : ''}`} aria-label={name}>
      <header className="bjw-box-head">
        <AvatarTile name={v.nameOf(y.id)} seat={v.seatOf(y.id)} size={32} />
        <span className={`px-label bjw-box-name ${name.length > 11 ? 'long' : ''}`}>{name}</span>
        {phone && <b className="px-num bjw-box-chips">{fmt(s.seats.find(x => x.id === y.id)?.chips ?? 0)}</b>}
        <FeedBubble talk={talk} playerId={y.id} below />
      </header>
      <div className={`bjw-box-hands ${stacked ? 'bjw-box-hands--col' : ''}`} ref={ref}>
        {hands.length
          ? hands.map((h, k) => <HandCards key={k} bj={bj} id={y.id} k={k} h={h} cw={cw} ring={you} seed={`${y.id}-${s.handNo}-${k}`}
              on={hands.length > 1 && (bj.turn?.id === y.id ? bj.turn.hand === k : active && bj.active!.hand === k)} you={s.you} />)
          : <BetSpot y={y} />}
        {peel && <PeelSpot key={peel.turn.n} {...peel} width={Math.round(inside ? under : 100)} onTurn={onTurn} label="Your card" className={`bjw-peel bjw-peel--${inside ? 'in' : out}`} />}
      </div>
      <footer className="bjw-box-foot">
        {STATUS_LABEL[status] && status !== 'playing' && <span className={`bjw-status bjw-status--${status}`}>{STATUS_LABEL[status]}</span>}
        {status === 'done' && y.net !== undefined
          ? <b className={`px-num ${fmtNet(y.net).cls}`}>{fmtNet(y.net).text}</b>
          : stake > 0 && hands.length > 0 && <span className="px-num">bet {fmt(stake)}{y.insurance ? ` · ins ${fmt(y.insurance)}` : ''}</span>}
        {compact
          ? sides.length > 0 && (phone ? <TapTip className="bjw-side-dots" tip={sides.map(x => x.text).join(' · ')}>{dots}</TapTip> : <span className="bjw-side-dots" role="img" aria-label={sides.map(x => x.text).join(', ')} title={sides.map(x => x.text).join(' · ')}>
              {dots}
            </span>)
          : sides.map(x => <span key={x.key} className={`bjw-side ${x.cls}`}><Chip cents={x.cents} size={16} /><span className="px-num">{x.text}</span></span>)}
      </footer>
    </article>
  );
}

function Felt({ s, bj, v, talk, send }: { s: TableView; bj: BJView; v: View; talk: Talk; send: (m: ClientMsg) => void }) {
  const onTurn = (n: number) => send({ t: 'bj_turn', n });
  const n = bj.players.length;
  const rows = n > 5 ? 2 : 1;
  const cols = Math.max(1, Math.ceil(n / rows));
  const phone = useCompact();
  const others = useRef<HTMLDivElement>(null);
  const on = bj.active?.id;
  useEffect(() => {
    if (phone && on) others.current?.querySelector(`[data-id="${on}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [phone, on]);
  if (phone) {
    // App on a phone: the bank, the others in one row that slides to whoever is playing, then your own box, large.
    const box = (y: BJSeatView, compact: boolean) =>
      <div key={y.id} role="listitem" data-id={y.id} className="bjw-box-cell"><PlayerBox s={s} bj={bj} y={y} v={v} talk={talk} compact={compact} onTurn={onTurn} out="up" /></div>;
    const mine = bj.players.find(y => y.id === s.you);
    const rest = bj.players.filter(y => y !== mine);
    return (
      <div className={`bjw-felt bjw-phone ${mine ? '' : 'bjw-phone--watch'} ${bj.turn?.by === s.you ? 'bjw-phone--peel' : ''} ${bj.players.some(y => y.hands.length) ? '' : 'bjw-phone--bet'}`}>
        <BankZone s={s} bj={bj} v={v} talk={talk} onTurn={onTurn} />
        {rest.length > 0 && <div className="bjw-boxes bjw-others" ref={others} role="list" aria-label="Players">{rest.map(y => box(y, true))}</div>}
        {mine && <div className="bjw-mine" role="list" aria-label="You">{box(mine, false)}</div>}
        {n === 0 && <p className="bjw-muted bjw-center">Nobody is betting this round</p>}
      </div>
    );
  }
  return (
    <div className={`bjw-felt bjw-felt--rows${rows}`}>
      <BankZone s={s} bj={bj} v={v} talk={talk} onTurn={onTurn} />
      <div className="bjw-boxes" role="list" aria-label="Players" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
        {bj.players.map((y, i) => <div key={y.id} role="listitem" className="bjw-box-cell"><PlayerBox s={s} bj={bj} y={y} v={v} talk={talk} compact={rows > 1 || cols > 4} onTurn={onTurn} out={rows > 1 && i < cols ? 'down' : 'up'} /></div>)}
        {n === 0 && <p className="bjw-muted bjw-center">Nobody is betting this round</p>}
      </div>
    </div>
  );
}

// ---------- the rail ----------

function Rail({ s, bj, v, talk }: { s: TableView; bj: BJView; v: View; talk: Talk }) {
  const feedRef = useRef<HTMLOListElement>(null);
  useEffect(() => { feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight }); }, [s.events.length]);
  // The bank first, then the seats in play order, then anyone not in this round.
  const order = [bj.bankerId, ...bj.players.map(y => y.id), ...s.seats.map(x => x.id)].filter((id, i, a) => a.indexOf(id) === i);
  const r = s.lastResult;
  return (
    <>
      <Inset className="bjw-players" aria-label="Players">
        <ul>
          {order.map(id => {
            const seat = s.seats.find(x => x.id === id);
            if (!seat) return null;
            const y = bj.players.find(z => z.id === id);
            const bank = id === bj.bankerId;
            const st = y ? statusOf(bj, y, v.next) : null;
            const stake = y ? seatStake(y) : 0;
            return (
              <li key={id} className={`${bj.active?.id === id ? 'acting' : ''} ${id === s.you ? 'you' : ''}`}>
                <AvatarTile name={seat.name} seat={v.seatOf(id)} size={28} house={bank} />
                <span className="bjw-pl-who">
                  <span className="bjw-pl-name">{id === s.you ? 'You' : seat.name}</span>
                  {bank ? <span className="bjw-tag">bank</span>
                    : st === 'done' && y?.net !== undefined ? <span className={`px-num ${fmtNet(y.net).cls}`}>{fmtNet(y.net).text}</span>
                    : stake > 0 ? <span className="px-num bjw-pl-bet">bet {fmt(stake)}</span>
                    : st ? <span className="bjw-pl-st">{STATUS_LABEL[st]}</span>
                    : <span className="bjw-pl-st">next round</span>}
                </span>
                <b className="px-num bjw-pl-chips">{fmt(seat.chips)}</b>
              </li>
            );
          })}
        </ul>
      </Inset>
      <Inset className="bjw-feed">
        <span className="px-label">This round</span>
        <ol ref={feedRef} className="bjw-feed-list">
          {s.events.length === 0 && <li className="bjw-muted">Nothing yet</li>}
          {s.events.map((e, i) => {
            const bank = e.who === bj.bankerId;
            const cls = e.kind === 'bust' ? 'px-loss' : e.kind === 'blackjack' ? 'bjw-yellow' : '';
            return (
              <li key={i}>
                <AvatarTile name={v.nameOf(e.who)} seat={v.seatOf(e.who)} size={24} house={bank} />
                <span><b>{feedName(bj, e.who, s.you, v.nameOf(e.who))}</b> <span className={cls}>{eventText(e, bank, e.who === s.you)}</span></span>
              </li>
            );
          })}
          {v.myTurn && <li className="bjw-yellow">You're up</li>}
        </ol>
      </Inset>
      {r && (
        <Inset className="bjw-last" aria-label="Last round">
          <span className="px-label">Last round</span>
          <span className="bjw-last-line">
            {Object.keys(r.nets).map((id, i) => {
              const n = fmtNet(r.nets[id]);
              return <span key={id}>{i > 0 && ' · '}{id === s.you ? 'you' : v.nameOf(id)} <span className={n.cls}>{n.text}</span></span>;
            })}
          </span>
        </Inset>
      )}
    </>
  );
}

// ---------- the dock ----------

function Dock({ s, bj, v, send }: { s: TableView; bj: BJView; v: View; send: (m: ClientMsg) => void }) {
  const pick = useBetPick(s, bj, v.chips, send);
  const { y, iAmBank, me, chips } = v;
  const status = (text: string) => <p className="w-dock-status" role="status">{text}</p>;
  const line = v.detail ? `${v.title} · ${v.detail}` : v.title;

  if (v.myPeel) {
    return (
      <div className="bjw-dock-row">
        <p className="w-dock-status bjw-dock-note">Drag a corner to peel. It turns by itself soon</p>
        <Button color="blue" className="bjw-grow" onClick={() => send({ t: 'bj_turn', n: bj.turn!.n })}>Turn it over</Button>
      </div>
    );
  }
  if (iAmBank) return status(bj.step === 'done' || bj.step === 'bet' ? line : `You're the bank · at stake ${fmt(bj.atStake)} · ${line}`);
  if (me && chips === 0 && !(y && y.bet && bj.step !== 'done')) {
    return <div className="bjw-dock-row"><p className="w-dock-status">Out of chips</p><Button color="blue" className="bjw-grow" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button></div>;
  }
  if (!y) return status("You're in from the next round");
  if (v.myBet) {
    if (!pick.sizes.length) return status('Not enough chips for the min bet');
    return (
      <div className="bjw-dock-bet">
        <div className="bjw-dock-row">
          <div className="bjw-rack" role="group" aria-label="Bet size">
            {pick.sizes.map(c => (
              <button key={c} type="button" aria-pressed={pick.bet === c} className={`bjw-chip ${pick.bet === c ? 'on' : ''}`} onClick={() => pick.setAmount(c)}>
                <Chip cents={c} size={28} /><span className="px-num">{fmt(c)}</span>
              </button>
            ))}
          </div>
          <Button color="panel" onClick={pick.sitOut}>Sit out</Button>
          <Button color="blue" className="bjw-grow" disabled={pick.short} onClick={pick.place}>
            {pick.short ? 'Not enough chips' : `Bet ${fmt(pick.total)}`}
          </Button>
        </div>
        {pick.onSides.length > 0 && (
          <div className="bjw-dock-row bjw-sides" role="group" aria-label="Side bets">
            <span className="px-label">Side bets · {fmt(bj.min)} each</span>
            {pick.onSides.map(x => {
              const on = !!pick.sideOn[x.id];
              return (
                <button key={x.id} type="button" aria-pressed={on} className={`bjw-side-btn ${on ? 'on' : ''}`} title={`${x.name}: ${x.blurb}. ${x.pays}`} aria-label={`${x.name} side bet, ${on ? fmt(bj.min) : 'off'}`}
                  onClick={() => pick.setSide(x.id, on ? 0 : 1)}>
                  <span className="bjw-side-name">{SIDE_SHORT[x.id]}</span>
                  <span className="px-num">{on ? fmt(bj.min) : 'off'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
  if (y.bet === 0) return status('Sitting this round out');
  if (v.myInsurance) {
    return (
      <div className="bjw-dock-row">
        <p className="w-dock-status bjw-dock-note">The bank shows an Ace</p>
        <Button color="panel" className="bjw-grow" onClick={() => send({ t: 'bj_insure', take: false })}>No thanks</Button>
        <Button color="blue" className="bjw-grow" onClick={() => send({ t: 'bj_insure', take: true })}>Insure {fmt(bj.insuranceCost)}</Button>
      </div>
    );
  }
  if (v.myTurn) {
    const act = (a: Parameters<typeof bjAct>[1]) => bjAct(send, a);
    return (
      <div className={`bjw-dock-row bjw-play bjw-play--${bj.rules.surrender ? 5 : 4}`}>
        <Button color="blue" onClick={() => act('hit')}>Hit</Button>
        <Button color="red" onClick={() => act('stand')}>Stand</Button>
        <Button color={bj.freeDouble ? 'yellow' : 'orange'} disabled={!bj.canDouble} onClick={() => act('double')}>{bj.freeDouble ? 'Free double' : 'Double'}</Button>
        <Button color={bj.freeSplit ? 'yellow' : 'purple'} disabled={!bj.canSplit} onClick={() => act('split')}>{bj.freeSplit ? 'Free split' : 'Split'}</Button>
        {bj.rules.surrender && <Button color="panel" disabled={!bj.canSurrender} onClick={() => act('surrender')}>Surrender</Button>}
      </div>
    );
  }
  return status(line);
}

// ---------- the screen ----------

function Tools({ core }: { core: TableCore }) {
  const docked = useTalkDocked();
  return (
    <>
      <WebHostMenu s={core.s} send={core.send} onSettings={core.onSettings} />
      {!docked && <IconButton icon="chat" label="Chat" color="purple" badge={core.talk.unread} onClick={core.talk.toggle} />}
      <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
    </>
  );
}

export function WebBlackjack({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk, deadline } = core;
  const bj = s.bj!;
  const v = useBlackjackView(s, bj);
  const timed = deadline !== undefined && (bj.step === 'bet' || bj.step === 'insurance' || bj.step === 'play');
  return (
    <WebShell game="bj" title="Blackjack"
      sub={<>{variantLabel(bj)} · {fmt(bj.min)}–{fmt(bj.max)}</>}
      banner={<TurnBanner mine={v.mine} title={v.title} detail={v.detail}
        deadline={timed ? deadline : undefined} total={timed ? s.turnMsTotal : undefined}
        onExtend={s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={v.me?.extensionsLeft ?? 0} />}
      tools={<Tools core={core} />}
      rail={<Rail s={s} bj={bj} v={v} talk={talk} />}
      stage={<Felt s={s} bj={bj} v={v} talk={talk} send={send} />}
      dock={<Dock s={s} bj={bj} v={v} send={send} />}
      talk={<TableTalk talk={talk} as={useTalkAs('slideover')} />} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      {extras}
    </WebShell>
  );
}
