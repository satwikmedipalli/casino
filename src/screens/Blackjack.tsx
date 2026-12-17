import { useEffect, useRef, useState } from 'react';
import { BJ_SIDES, fmt } from '../../shared/types';
import type { BJHandView, BJSeatView, BJSide, BJView, ClientMsg, RoundEvent, TableView } from '../../shared/types';
import { sfx } from '../sound';
import { FeedBubble, ReactionLayer } from '../TableTalk';
import type { Talk } from '../TableTalk';
import { AvatarTile } from '../ui/Avatar';
import { Button, IconButton } from '../ui/Button';
import { CardView, MiniCard } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Timer } from '../ui/Countdown';
import { fmtNet } from '../ui/format';
import { GameHeader } from '../ui/GameHeader';
import { Inset, Panel } from '../ui/Panel';
import { Segmented } from '../ui/Switch';
import { TurnBanner } from '../ui/TurnBanner';
import { HouseLayout } from './house/HouseLayout';
import { chipSizes } from './house/chips';
import './blackjack.css';

// ---------- helpers ----------

function cardCount(bj: BJView) {
  return bj.dealer.filter(Boolean).length + bj.players.reduce((t, y) => t + y.hands.reduce((u, h) => u + h.cards.length, 0), 0);
}

/** Card sounds as cards hit the table, and a chime when it's your move. */
export function useBlackjackSounds(bj: BJView | null, you: string) {
  const prev = useRef<BJView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bj;
    if (!bj || !before) return;
    const added = cardCount(bj) - cardCount(before);
    if (added > 0) sfx.flip(Math.min(added, 4));
    if (bj.active?.id === you && (before.active?.id !== you || before.active.hand !== bj.active.hand)) sfx.turn();
    if (bj.step === 'done' && before.step !== 'done') {
      const mine = bj.bankerId === you ? bj.bankNet : bj.players.find(y => y.id === you)?.net;
      if ((mine ?? 0) > 0) setTimeout(() => sfx.win(), 400);
    }
  }, [bj]);
}

/** "7/17" while an Ace can still count either way and the hand is still open. */
function totalLabel(h: BJHandView) {
  return h.soft && h.total < 21 && !h.done ? `${h.total - 10}/${h.total}` : `${h.total}`;
}

type Status = 'betting' | 'out' | 'waiting' | 'playing' | 'next' | 'stood' | 'bust' | 'blackjack' | 'surrendered' | 'done';
const STATUS_LABEL: Record<Status, string> = {
  betting: 'betting', out: 'sits out', waiting: 'ready', playing: 'playing', next: 'next',
  stood: 'stood', bust: 'bust', blackjack: 'blackjack', surrendered: 'surrendered', done: '',
};

/** Who plays after the active seat: the first later seat with a hand still open. */
function nextUp(bj: BJView): string | null {
  if (bj.step !== 'play' || !bj.active) return null;
  const i = bj.players.findIndex(y => y.id === bj.active!.id);
  for (const y of bj.players.slice(i + 1)) if (y.hands.some(h => !h.done && h.total < 21)) return y.id;
  return null;
}

function statusOf(bj: BJView, y: BJSeatView, next: string | null): Status {
  if (y.bet === null) return 'betting';
  if (y.bet === 0) return 'out';
  if (bj.step === 'done') return 'done';
  if (bj.active?.id === y.id) return 'playing';
  if (next === y.id) return 'next';
  const hands = y.hands.filter(h => h.cards.length);
  if (!hands.length) return 'waiting';
  // Still to play this round (SPEC statuses: stood, bust, next, playing, blackjack).
  if (hands.every(h => h.total > 21)) return 'bust';
  if (hands.length === 1 && y.hands.length === 1 && hands[0].cards.length === 2 && hands[0].total === 21) return 'blackjack';
  if (bj.step === 'play' && hands.some(h => !h.done)) return 'next';
  return 'stood';
}

const SIDE_SHORT: Record<BJSide, string> = { pp: 'Pairs', t213: '21+3', buster: 'Buster' };

/** "21+3 · 0.20 live", "Pairs lost", "Buster +2.00". */
function sideLines(bj: BJView, y: BJSeatView): { key: string; text: string; cls: string; cents: number }[] {
  return (Object.keys(y.sides) as BJSide[]).map(id => {
    const stake = y.sides[id]!;
    const r = y.sideResults.find(z => z.id === id);
    if (!r) return { key: id, text: `${SIDE_SHORT[id]} · ${fmt(stake)}${bj.step === 'done' ? '' : ' live'}`, cls: '', cents: stake };
    if (r.win > 0) return { key: id, text: `${SIDE_SHORT[id]} +${fmt(r.win)}`, cls: 'px-gain', cents: stake };
    return { key: id, text: `${SIDE_SHORT[id]} lost`, cls: 'px-loss', cents: stake };
  });
}

const RESULT = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust', surrender: 'Surrendered' } as const;

// ---------- the bank ----------

function BankPanel({ s, bj, name, seat, talk }: { s: TableView; bj: BJView; name: string; seat: number; talk: Talk }) {
  const mine = bj.bankerId === s.you;
  const shown = bj.dealer.filter(Boolean).length;
  const bust = (bj.dealerTotal ?? 0) > 21;
  const settled = bj.step === 'done' && bj.bankNet !== undefined;
  const tag = bj.dealerTotal == null ? null : shown < 2 ? `shows ${bj.dealerTotal}` : bust ? `bust ${bj.dealerTotal}` : `has ${bj.dealerTotal}`;
  return (
    <Inset className={`bjp-bank ${mine ? 'bjp-bank--me' : ''}`} aria-label="The bank">
      <div className="bjp-bank-who">
        <AvatarTile name={name} seat={seat} size={24} house />
        <span className="px-label bjp-bank-name">{mine ? "You're the bank" : `${name} is the bank`}</span>
        {bj.botBank && <span className="bjp-tag">bot</span>}
        <FeedBubble talk={talk} playerId={bj.bankerId} />
      </div>
      <div className="bjp-bank-cards">
        {bj.dealer.length === 0
          ? <span className="bjp-muted">Waiting for bets</span>
          : bj.dealer.map((c, i) => <CardView key={`${i}-${c ?? 'down'}`} card={c} width={44} seed={`bank-${s.handNo}-${i}`} />)}
        {tag && <span className={`bjp-total-badge ${bust ? 'bust' : ''}`}>{tag}</span>}
      </div>
      {(mine || settled) && (
        <div className="bjp-bank-money">
          {settled
            ? <><span className="px-label">{mine ? 'Your net' : 'Bank net'}</span><span className={`px-num bjp-big-num ${fmtNet(bj.bankNet!).cls}`}>{fmtNet(bj.bankNet!).text}</span></>
            : <><span className="px-label">At stake vs you</span><span className="px-num bjp-big-num">{fmt(bj.atStake)}</span></>}
        </div>
      )}
    </Inset>
  );
}

// ---------- friends ----------

function FriendSpot({ bj, y, name, seat, status }: { bj: BJView; y: BJSeatView; name: string; seat: number; status: Status }) {
  const hands = y.hands.filter(h => h.cards.length);
  const totals = hands.map(h => (h.total > 21 ? `${h.total}` : totalLabel(h))).join(' · ');
  const bet = y.hands.reduce((t, h) => t + h.bet, 0) + Object.values(y.sides).reduce((t, v) => t + (v ?? 0), 0) + (y.insurance ?? 0);
  return (
    <Panel className={`bjp-friend ${status === 'playing' ? 'bjp-friend--active' : ''}`} role="listitem" aria-label={name}>
      <div className="bjp-friend-head">
        <AvatarTile name={name} seat={seat} size={24} />
        <span className="bjp-friend-name">{name}</span>
      </div>
      <div className="bjp-friend-cards">
        {hands.map((h, k) => (
          <span key={k} className={`bjp-mini-hand ${bj.active?.id === y.id && bj.active.hand === k ? 'on' : ''}`}>
            {h.cards.map((c, i) => <MiniCard key={`${i}-${c}`} card={c} />)}
          </span>
        ))}
      </div>
      <div className="bjp-friend-line">
        {hands.length > 0 && <span className="px-num bjp-friend-total">{totals}</span>}
        {STATUS_LABEL[status] && <span className={`bjp-status bjp-status--${status}`}>{STATUS_LABEL[status]}</span>}
      </div>
      {status === 'done' && y.net !== undefined
        ? <span className={`px-num bjp-friend-money ${fmtNet(y.net).cls}`}>{fmtNet(y.net).text}</span>
        : bet > 0 && <span className="px-num bjp-friend-money">bet {fmt(bet)}</span>}
    </Panel>
  );
}

// ---------- you ----------

function YourSpot({ s, bj, y, deadline }: { s: TableView; bj: BJView; y: BJSeatView; deadline?: number }) {
  const myTurn = bj.step === 'play' && bj.active?.id === s.you;
  const hands = y.hands.filter(h => h.cards.length);
  const [tab, setTab] = useState(0);
  useEffect(() => { if (myTurn) setTab(bj.active!.hand); }, [myTurn, bj.active?.hand]);
  useEffect(() => setTab(0), [s.handNo]);
  const k = Math.min(tab, Math.max(0, hands.length - 1));
  const h = hands[k];
  const sides = sideLines(bj, y);
  return (
    <Panel className={`bjp-you ${myTurn ? 'bjp-you--turn' : ''}`} aria-label="Your spot">
      <div className="bjp-you-head">
        <span className="px-label">{myTurn ? 'Your turn' : 'Your spot'}</span>
        {myTurn && deadline !== undefined && <Timer deadline={deadline} className="bjp-countdown" />}
      </div>
      {hands.length > 1 && (
        <div className="bjp-tabs" role="tablist" aria-label="Your hands">
          {hands.map((x, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === k} className={`bjp-tab ${i === k ? 'on' : ''}`} onClick={() => setTab(i)}>
              Hand {i + 1} <span className="px-num">{x.total > 21 ? 'bust' : totalLabel(x)}</span>
            </button>
          ))}
        </div>
      )}
      {h && (
        <div className="bjp-you-hand">
          <div className="bjp-you-cards">
            {h.cards.map((c, i) => <CardView key={`${i}-${c}`} card={c} width={56} ring style={{ marginLeft: i ? -12 : 0 }} />)}
          </div>
          <span className={`bjp-total-badge big ${h.total > 21 ? 'bust' : ''}`}>{h.total > 21 ? `bust ${h.total}` : totalLabel(h)}</span>
          {sides.length > 0 && (
            <div className="bjp-side-chips">
              {sides.map(x => <span key={x.key} className={`bjp-side-chip ${x.cls}`}><Chip cents={x.cents} size={12} /><span className="px-num">{x.text}</span></span>)}
            </div>
          )}
        </div>
      )}
      <div className="bjp-you-money">
        {h && <span className="px-num">Bet {fmt(h.bet)}{h.free ? ` + ${fmt(h.free)} free` : ''}{h.doubled ? ' · doubled' : ''}</span>}
        {!!y.insurance && <span className="px-num">Insured {fmt(y.insurance)}</span>}
        {h?.result && <span className={`bjp-result bjp-result--${h.result}`}>{RESULT[h.result]}</span>}
        {bj.step === 'done' && y.net !== undefined && <span className={`px-num bjp-big-num ${fmtNet(y.net).cls}`}>{fmtNet(y.net).text}</span>}
      </div>
    </Panel>
  );
}

// ---------- actions ----------

function BetControls({ s, bj, chips, send }: { s: TableView; bj: BJView; chips: number; send: (m: ClientMsg) => void }) {
  const sizes = chipSizes(bj.min, bj.max, chips);
  const [amount, setAmount] = useState(sizes[0] ?? bj.min);
  const [sideOn, setSideOn] = useState<Partial<Record<BJSide, 0 | 1>>>({});
  useEffect(() => setAmount(sizes[0] ?? bj.min), [s.handNo, bj.min]);
  if (!sizes.length) return <p className="bjp-muted bjp-center">Not enough chips for the min bet</p>;
  const onSides = BJ_SIDES.filter(x => bj.rules.sides[x.id]);
  // A side bet is the table min (the server allows min up to your main bet).
  const sides: Partial<Record<BJSide, number>> = {};
  for (const x of onSides) if (sideOn[x.id]) sides[x.id] = bj.min;
  const sideTotal = Object.values(sides).reduce((t, v) => t + (v ?? 0), 0);
  const bet = sizes.includes(amount) ? amount : sizes[0];
  const short = bet + sideTotal > chips;
  return (
    <div className="bjp-actions">
      <div className="bjp-chip-row" role="group" aria-label="Bet size">
        {sizes.map(v => (
          <button key={v} type="button" aria-pressed={bet === v} className={`bjp-chip-btn ${bet === v ? 'on' : ''}`} onClick={() => setAmount(v)}>
            <Chip cents={v} size={30} />
            <span className="px-num">{fmt(v)}</span>
          </button>
        ))}
      </div>
      {onSides.map(x => (
        <div key={x.id} className="bjp-side-pick">
          <span className="bjp-side-name"><span className="px-label">{x.name}</span><small>{x.pays}</small></span>
          <Segmented label={`${x.name} side bet`} value={sideOn[x.id] ?? 0}
            options={[{ value: 0, label: 'Off' }, { value: 1, label: fmt(bj.min) }]}
            onChange={v => setSideOn(o => ({ ...o, [x.id]: v as 0 | 1 }))} />
        </div>
      ))}
      <div className="bjp-row">
        <Button color="panel" onClick={() => send({ t: 'bj_bet', amount: 0 })}>Sit out</Button>
        <Button color="blue" className="bjp-grow" disabled={short} onClick={() => send({ t: 'bj_bet', amount: bet, sides })}>
          {short ? 'Not enough chips' : `Bet ${fmt(bet + sideTotal)}`}
        </Button>
      </div>
    </div>
  );
}

function PlayControls({ bj, send }: { bj: BJView; send: (m: ClientMsg) => void }) {
  const act = (action: 'hit' | 'stand' | 'double' | 'split' | 'surrender') => send({ t: 'bj_act', action });
  return (
    <div className="bjp-actions">
      <div className="bjp-row bjp-play-row">
        <Button color="blue" className="bjp-grow" onClick={() => act('hit')}>Hit</Button>
        <Button color="red" className="bjp-grow" onClick={() => act('stand')}>Stand</Button>
        <Button color={bj.freeDouble ? 'yellow' : 'orange'} className="bjp-grow" disabled={!bj.canDouble} onClick={() => act('double')}>
          {bj.freeDouble ? 'Free double' : 'Double'}
        </Button>
      </div>
      <div className="bjp-links">
        <button type="button" className="bjp-link" disabled={!bj.canSplit} onClick={() => act('split')}>{bj.freeSplit ? 'Free split' : 'Split'}</button>
        {bj.rules.surrender && <button type="button" className="bjp-link" disabled={!bj.canSurrender} onClick={() => act('surrender')}>Surrender</button>}
      </div>
    </div>
  );
}

// ---------- feed and last round ----------

/** The feed line after the name. `you` picks the verb form for "You" (You draw, You stand). */
function eventText(e: RoundEvent, bank: boolean, you: boolean): string {
  const amt = e.amount ? fmt(e.amount) : '';
  switch (e.kind) {
    case 'bet': return `bet ${amt}${e.note ? ` (${e.note})` : ''}`;
    case 'insure': return `took insurance ${amt}`;
    case 'hit': return bank ? `${you ? 'draw' : 'draws'} · ${e.note}` : `hit · ${e.note}`;
    case 'stand': return `${bank ? (you ? 'stand' : 'stands') : 'stood'} on ${e.note}`;
    case 'double': return e.note?.startsWith('free') ? `free double · ${e.note.slice(7)}` : `doubled ${amt} · ${e.note}`;
    case 'split': return e.note === 'free' ? 'free split' : `split ${amt}`;
    case 'surrender': return 'surrendered';
    case 'bust': return `bust · ${e.note}`;
    case 'blackjack': return 'blackjack!';
    case 'reveal': return `${you ? 'turn' : 'turns'} over · ${e.note}`;
    default: return e.kind;
  }
}

function Feed({ s, bj, talk, nameOf, seatOf }: { s: TableView; bj: BJView; talk: Talk; nameOf: (id: string) => string; seatOf: (id: string) => number }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }); }, [s.events.length]);
  const yourTurn = bj.step === 'play' && bj.active?.id === s.you;
  if (!s.events.length && !yourTurn) return null;
  const lastOf = new Map(s.events.map((e, i) => [e.who, i]));
  return (
    <Inset className="bjp-feed">
      <span className="px-label">This round</span>
      <ol ref={ref} className="bjp-feed-list">
        {s.events.map((e, i) => {
          const bank = e.who === bj.bankerId;
          const cls = e.kind === 'bust' ? 'px-loss' : e.kind === 'blackjack' ? 'bjp-yellow' : '';
          return (
            <li key={i} className="bjp-feed-line">
              <AvatarTile name={nameOf(e.who)} seat={seatOf(e.who)} size={16} house={bank} />
              <span><b>{e.who === s.you ? 'You' : bank ? `${nameOf(e.who)} (bank)` : nameOf(e.who)}</b> <span className={cls}>{eventText(e, bank, e.who === s.you)}</span></span>
              {lastOf.get(e.who) === i && <FeedBubble talk={talk} playerId={e.who} />}
            </li>
          );
        })}
        {yourTurn && <li className="bjp-feed-line bjp-yellow">You're up</li>}
      </ol>
    </Inset>
  );
}

function LastRound({ s, nameOf }: { s: TableView; nameOf: (id: string) => string }) {
  const r = s.lastResult;
  if (!r) return null;
  const named = new Map(r.winners.map(w => [w.id, w.handName]));
  return (
    <div className="bjp-last" aria-label="Last round">
      <span className="px-label">Last round</span>
      <span className="bjp-last-line">
        {Object.keys(r.nets).map((id, i) => {
          const n = fmtNet(r.nets[id]);
          const hn = named.get(id);
          return (
            <span key={id}>
              {i > 0 && ' · '}
              {id === s.you ? 'you' : nameOf(id)}{hn ? ` ${hn.toLowerCase()}` : ''} <span className={n.cls}>{n.text}</span>
            </span>
          );
        })}
      </span>
    </div>
  );
}

// ---------- the screen ----------

/** Blackjack with the party: the bank on top, friends in a row, your spot and actions, the round feed. */
export function BlackjackScreen({ s, bj, send, talk, deadline, docked, onSettings, onLeave }: {
  s: TableView; bj: BJView; send: (m: ClientMsg) => void; talk: Talk; deadline?: number;
  /** Laptop: Table talk is a docked column, so no Chat button. */
  docked?: boolean; onSettings?: () => void; onLeave: () => void;
}) {
  // Phones keep the header for the title and the round buttons; Settings moves under the results.
  const wide = typeof window !== 'undefined' && window.innerWidth >= 900;
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => s.seats.find(x => x.id === id)?.name ?? '?';
  const me = s.seats.find(x => x.id === s.you);
  const chips = me?.chips ?? 0;
  const iAmBank = bj.bankerId === s.you;
  const y = bj.players.find(z => z.id === s.you);
  const friends = bj.players.filter(z => z.id !== s.you);
  const next = nextUp(bj);
  const variant = bj.rules.variant === 'freebet' ? 'Free Bet · 22 pushes' : `Classic · 3 to 2${bj.rules.h17 ? ' · hits soft 17' : ''}`;

  // The banner: what the table is waiting on, and whose move it is.
  const waitingBets = bj.players.filter(z => z.bet === null);
  const myBet = bj.step === 'bet' && y?.bet === null;
  const myInsurance = bj.step === 'insurance' && y?.insurance === null;
  const myTurn = bj.step === 'play' && bj.active?.id === s.you;
  let title = '';
  let detail = '';
  if (bj.step === 'bet') {
    title = myBet ? 'Place your bet' : 'Bets open';
    detail = waitingBets.length ? `Waiting for ${waitingBets.map(z => (z.id === s.you ? 'you' : nameOf(z.id))).join(', ')}` : 'Dealing';
  } else if (bj.step === 'insurance') {
    title = 'Insurance';
    detail = 'The bank shows an Ace · insurance pays 2 to 1';
  } else if (bj.step === 'play' && bj.active) {
    const hands = y?.hands.length ?? 0;
    title = myTurn ? 'Your turn' : `${nameOf(bj.active.id)}'s turn`;
    detail = myTurn && hands > 1 ? `Hand ${bj.active.hand + 1} of ${hands}` : !myTurn && next === s.you ? "You're next" : '';
  } else if (bj.step === 'bank') {
    title = iAmBank ? 'You draw' : 'The bank draws';
    detail = 'Draws to 16, stands on 17';
  } else {
    title = 'Round over';
    detail = iAmBank && bj.bankNet !== undefined ? `Your net ${fmtNet(bj.bankNet).text}` : y?.net !== undefined ? `Your net ${fmtNet(y.net).text}` : '';
  }
  const timed = deadline !== undefined && (bj.step === 'bet' || bj.step === 'insurance' || bj.step === 'play');

  const header = (
    <GameHeader title="Blackjack" subtitle={<>{variant} · <span className="bjp-nowrap">{fmt(bj.min)}–{fmt(bj.max)}</span></>}
      onChat={docked ? undefined : talk.toggle} unread={talk.unread} onReact={() => talk.setOpen(true)}>
      {onSettings && wide && <Button color="panel" size="sm" onClick={onSettings}>Settings</Button>}
      <IconButton icon="close" label="Leave table" onClick={onLeave} />
    </GameHeader>
  );

  const table = (
    <div className="bjp-table">
      <BankPanel s={s} bj={bj} name={nameOf(bj.bankerId)} seat={seatOf(bj.bankerId)} talk={talk} />
      {friends.length > 0 && (
        <div className={`bjp-friends ${friends.length > 3 ? 'bjp-friends--scroll' : ''}`} role="list" aria-label="Players">
          {friends.map(z => <FriendSpot key={z.id} bj={bj} y={z} name={nameOf(z.id)} seat={seatOf(z.id)} status={statusOf(bj, z, next)} />)}
        </div>
      )}
      <ReactionLayer talk={talk} />
    </div>
  );

  let mine: JSX.Element;
  if (iAmBank) {
    mine = <p className="bjp-muted bjp-center">You're the bank: everyone plays against you this round.</p>;
  } else if (me && chips === 0 && !(y && y.bet && bj.step !== 'done')) {
    mine = <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>;
  } else if (!y) {
    mine = <p className="bjp-muted bjp-center">You're in from the next round.</p>;
  } else if (myBet) {
    mine = <BetControls s={s} bj={bj} chips={chips} send={send} />;
  } else if (y.bet === 0) {
    mine = <p className="bjp-muted bjp-center">Sitting this round out</p>;
  } else {
    mine = (
      <>
        {y.hands.some(h => h.cards.length) ? <YourSpot s={s} bj={bj} y={y} deadline={deadline} /> : <p className="bjp-muted bjp-center">You bet {fmt(y.bet ?? 0)}</p>}
        {myInsurance && (
          <div className="bjp-row">
            <Button color="panel" className="bjp-grow" onClick={() => send({ t: 'bj_insure', take: false })}>No thanks</Button>
            <Button color="blue" className="bjp-grow" onClick={() => send({ t: 'bj_insure', take: true })}>Insure {fmt(bj.insuranceCost)}</Button>
          </div>
        )}
        {myTurn && <PlayControls bj={bj} send={send} />}
      </>
    );
  }

  return (
    <HouseLayout
        className="bjp-screen"
        header={header}
        banner={<TurnBanner mine={myBet || myInsurance || myTurn} title={title} detail={detail}
          deadline={timed ? deadline : undefined} total={timed ? s.turnMsTotal : undefined}
          onExtend={s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />}
        table={table}
        mine={<div className="bjp-mine">{mine}</div>}
        feed={<Feed s={s} bj={bj} talk={talk} nameOf={nameOf} seatOf={seatOf} />}
        results={<>
          <LastRound s={s} nameOf={nameOf} />
          {onSettings && !wide && <button type="button" className="bjp-link bjp-settings" onClick={onSettings}>Table settings</button>}
        </>}
      />
  );
}
