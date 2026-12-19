import { useEffect, useRef, useState } from 'react';
import { fmt } from '../../../shared/types';
import type { BJSeatView, BJView, ClientMsg, TableView } from '../../../shared/types';
import { FeedBubble, ReactionLayer } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { AvatarTile } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { MiniCard } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Timer } from '../../ui/Countdown';
import { fmtNet } from '../../ui/format';
import { GameHeader } from '../../ui/GameHeader';
import { HostControls } from './HostControls';
import { Inset, Panel } from '../../ui/Panel';
import { Segmented } from '../../ui/Switch';
import { TurnBanner } from '../../ui/TurnBanner';
import { HouseLayout } from './house/HouseLayout';
import {
  RESULT, STATUS_LABEL, bankLabel, feedName, bjAct, eventText, seatStake, sideLines, statusOf, totalLabel, peelOf, turnAt, useBetPick, useBlackjackView, variantLabel,
  type Status,
} from '../../common/blackjack';
import { BlackjackCard, PeelSpot } from '../../common/BlackjackCard';
import './blackjack.css';

// PhoneShell still imports the sounds hook from here.
export { useBlackjackSounds } from '../../common/blackjack';

/** The card you peel, on its own row under the hand so it covers nothing. */
function PeelRow({ bj, you, onTurn, label }: { bj: BJView; you: string; onTurn: (n: number) => void; label: string }) {
  const peel = peelOf(bj, you);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, [peel?.turn.n]);
  return peel && <div className="bjp-peel-row" ref={ref}><PeelSpot key={peel.turn.n} {...peel} width={112} onTurn={onTurn} label={label} /></div>;
}

// ---------- the bank ----------

function BankPanel({ s, bj, name, seat, talk, onTurn }: { s: TableView; bj: BJView; name: string; seat: number; talk: Talk; onTurn: (n: number) => void }) {
  const mine = bj.bankerId === s.you;
  const shown = bj.dealer.filter(Boolean).length - (bj.turn?.hand === null && bj.turn.turning ? 1 : 0); // turned and counted
  const bust = (bj.dealerTotal ?? 0) > 21;
  const settled = bj.step === 'done' && bj.bankNet !== undefined;
  const tag = bj.dealerTotal == null ? null : shown < 2 ? `shows ${bj.dealerTotal}` : bust ? `bust ${bj.dealerTotal}` : `has ${bj.dealerTotal}`;
  return (
    <Inset className={`bjp-bank ${mine ? 'bjp-bank--me' : ''}`} aria-label="The bank">
      <div className="bjp-bank-who">
        <AvatarTile name={name} seat={seat} size={24} house />
        <span className="px-label bjp-bank-name">{bankLabel(bj, s.you, name)}</span>
        {bj.botBank && <span className="bjp-tag">bot</span>}
        <FeedBubble talk={talk} playerId={bj.bankerId} />
      </div>
      <div className="bjp-bank-cards">
        {bj.dealer.length === 0
          ? <span className="bjp-muted">Waiting for bets</span>
          : bj.dealer.map((c, i) => <BlackjackCard key={`${s.handNo}-${i}`} card={c} width={44} seed={`bank-${s.handNo}-${i}`}
              turn={turnAt(bj, bj.bankerId, null, i, bj.dealer.length)} you={s.you} />)}
        {tag && <span className={`bjp-total-badge ${bust ? 'bust' : ''}`}>{tag}</span>}
      </div>
      {mine && <PeelRow bj={bj} you={s.you} onTurn={onTurn} label="Bank card" />}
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
  const totals = hands.filter(h => h.total > 0).map(h => (h.total > 21 ? `${h.total}` : totalLabel(h))).join(' · ');
  const bet = seatStake(y);
  return (
    <Panel className={`bjp-friend ${status === 'playing' ? 'bjp-friend--active' : ''}`} role="listitem" aria-label={name}>
      <div className="bjp-friend-head">
        <AvatarTile name={name} seat={seat} size={24} />
        <span className="bjp-friend-name">{name}</span>
      </div>
      <div className="bjp-friend-cards">
        {hands.map((h, k) => (
          <span key={k} className={`bjp-mini-hand ${bj.active?.id === y.id && (bj.turn?.hand ?? bj.active.hand) === k ? 'on' : ''}`}>
            {h.cards.map((c, i) => <MiniCard key={`${i}-${c}`} card={c} className={turnAt(bj, y.id, k, i, h.cards.length)?.turning ? 'bjp-mini-turn' : ''} />)}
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

function YourSpot({ s, bj, y, deadline, onTurn }: { s: TableView; bj: BJView; y: BJSeatView; deadline?: number; onTurn: (n: number) => void }) {
  const myTurn = bj.step === 'play' && bj.active?.id === s.you;
  const hands = y.hands.filter(h => h.cards.length);
  const [tab, setTab] = useState(0);
  // Follow the hand in play; a split's second card lands on the second hand.
  const inPlay = bj.turn?.id === s.you && bj.turn.hand !== null ? bj.turn.hand : bj.active?.hand;
  useEffect(() => { if (myTurn) setTab(inPlay!); }, [myTurn, inPlay]);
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
            {h.cards.map((c, i) => <BlackjackCard key={`${s.handNo}-${i}`} card={c} width={56} ring seed={`you-${s.handNo}-${i}`}
              turn={turnAt(bj, y.id, k, i, h.cards.length)} you={s.you} style={{ marginLeft: i ? -12 : 0 }} />)}
          </div>
          {h.total > 0 && <span className={`bjp-total-badge big ${h.total > 21 ? 'bust' : ''}`}>{h.total > 21 ? `bust ${h.total}` : totalLabel(h)}</span>}
          {sides.length > 0 && (
            <div className="bjp-side-chips">
              {sides.map(x => <span key={x.key} className={`bjp-side-chip ${x.cls}`}><Chip cents={x.cents} size={12} /><span className="px-num">{x.text}</span></span>)}
            </div>
          )}
        </div>
      )}
      <PeelRow bj={bj} you={s.you} onTurn={onTurn} label="Your card" />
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

type BetPick = ReturnType<typeof useBetPick>;

/** Side bets while betting: in the scrolling area (with what they pay), the chips and Bet button sit in the action bar. */
function SidePicks({ bj, pick }: { bj: BJView; pick: BetPick }) {
  if (!pick.onSides.length) return null;
  return (
    <Inset className="bjp-sides" aria-label="Side bets">
      <span className="px-label">Side bets</span>
      {pick.onSides.map(x => (
        <div key={x.id} className="bjp-side-pick">
          <span className="bjp-side-name"><span className="px-label">{x.name}</span><small>{x.pays}</small></span>
          <Segmented label={`${x.name} side bet`} value={pick.sideOn[x.id] ?? 0}
            options={[{ value: 0, label: 'Off' }, { value: 1, label: fmt(bj.min) }]}
            onChange={v => pick.setSide(x.id, v as 0 | 1)} />
        </div>
      ))}
    </Inset>
  );
}

function BetControls({ pick }: { pick: BetPick }) {
  if (!pick.sizes.length) return <p className="bjp-muted bjp-center">Not enough chips for the min bet</p>;
  return (
    <div className="bjp-actions">
      <div className="bjp-chip-row" role="group" aria-label="Bet size">
        {pick.sizes.map(v => (
          <button key={v} type="button" aria-pressed={pick.bet === v} className={`bjp-chip-btn ${pick.bet === v ? 'on' : ''}`} onClick={() => pick.setAmount(v)}>
            <Chip cents={v} size={24} />
            <span className="px-num">{fmt(v)}</span>
          </button>
        ))}
      </div>
      <div className="bjp-row">
        <Button color="panel" onClick={pick.sitOut}>Sit out</Button>
        <Button color="blue" className="bjp-grow" disabled={pick.short} onClick={pick.place}>
          {pick.short ? 'Not enough chips' : `Bet ${fmt(pick.total)}`}
        </Button>
      </div>
    </div>
  );
}

function PlayControls({ bj, send }: { bj: BJView; send: (m: ClientMsg) => void }) {
  const act = (a: Parameters<typeof bjAct>[1]) => bjAct(send, a);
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
              <span><b>{feedName(bj, e.who, s.you, nameOf(e.who))}</b> <span className={cls}>{eventText(e, bank, e.who === s.you)}</span></span>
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

const SHORT = '(max-height: 740px)';
/** Short phones (375x667): your spot goes above your friends, so your cards and total clear the buttons. */
function useShort() {
  const [short, setShort] = useState(() => window.matchMedia(SHORT).matches);
  useEffect(() => {
    const mq = window.matchMedia(SHORT);
    const on = () => setShort(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return short;
}

/** Blackjack with the party: the bank on top, friends in a row, your spot, the round feed; actions pinned at the bottom. */
export function BlackjackScreen({ s, bj, send, talk, deadline, docked, onSettings, onLeave }: {
  s: TableView; bj: BJView; send: (m: ClientMsg) => void; talk: Talk; deadline?: number;
  /** Laptop: Table talk is a docked column, so no Chat button. */
  docked?: boolean; onSettings?: () => void; onLeave: () => void;
}) {
  const v = useBlackjackView(s, bj);
  const { seatOf, nameOf, me, chips, iAmBank, y, next, myBet, myInsurance, myTurn, myPeel } = v;
  const onTurn = (n: number) => send({ t: 'bj_turn', n });
  const pick = useBetPick(s, bj, chips, send);
  const friends = bj.players.filter(z => z.id !== s.you);
  const timed = deadline !== undefined && (bj.step === 'bet' || bj.step === 'insurance' || bj.step === 'play');

  const header = (
    <GameHeader title="Blackjack" subtitle={<>{variantLabel(bj)} · <span className="bjp-nowrap">{fmt(bj.min)}–{fmt(bj.max)}</span></>}
      onChat={docked ? undefined : talk.toggle} unread={talk.unread} onReact={() => talk.setOpen(true)}>
      <HostControls s={s} send={send} onSettings={onSettings} />
      <IconButton icon="close" label="Leave table" onClick={onLeave} />
    </GameHeader>
  );

  const friendsLast = useShort() && !iAmBank;
  const friendSpots = friends.length > 0 && (
    <div className={`bjp-friends ${friends.length > 3 ? 'bjp-friends--scroll' : ''}`} role="list" aria-label="Players">
      {friends.map(z => <FriendSpot key={z.id} bj={bj} y={z} name={nameOf(z.id)} seat={seatOf(z.id)} status={statusOf(bj, z, next)} />)}
    </div>
  );
  const table = (
    <div className="bjp-table">
      <BankPanel s={s} bj={bj} name={nameOf(bj.bankerId)} seat={seatOf(bj.bankerId)} talk={talk} onTurn={onTurn} />
      {!friendsLast && friendSpots}
      <ReactionLayer talk={talk} />
    </div>
  );

  // The middle (scrolls) and the action bar (pinned).
  let mine: JSX.Element | null = null;
  let actions: JSX.Element | null = null;
  if (iAmBank) {
    mine = <p className="bjp-muted bjp-center">You're the bank: everyone plays against you this round.</p>;
  } else if (me && chips === 0 && !(y && y.bet && bj.step !== 'done')) {
    actions = <Button color="blue" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>;
  } else if (!y) {
    mine = <p className="bjp-muted bjp-center">You're in from the next round.</p>;
  } else if (myBet) {
    mine = <SidePicks bj={bj} pick={pick} />;
    actions = <BetControls pick={pick} />;
  } else if (y.bet === 0) {
    mine = <p className="bjp-muted bjp-center">Sitting this round out</p>;
  } else {
    mine = y.hands.some(h => h.cards.length) ? <YourSpot s={s} bj={bj} y={y} deadline={timed ? deadline : undefined} onTurn={onTurn} /> : <p className="bjp-muted bjp-center">You bet {fmt(y.bet ?? 0)}</p>;
    if (myInsurance) actions = (
      <div className="bjp-row">
        <Button color="panel" className="bjp-grow" onClick={() => send({ t: 'bj_insure', take: false })}>No thanks</Button>
        <Button color="blue" className="bjp-grow" onClick={() => send({ t: 'bj_insure', take: true })}>Insure {fmt(bj.insuranceCost)}</Button>
      </div>
    );
    else if (myTurn) actions = <PlayControls bj={bj} send={send} />;
  }

  if (myPeel) actions = (
    <div className="bjp-actions">
      <p className="bjp-muted bjp-center bjp-peel-note">Drag a corner. It turns by itself soon</p>
      <Button color="blue" block onClick={() => onTurn(bj.turn!.n)}>Turn it over</Button>
    </div>
  );

  return (
    <HouseLayout
        className="bjp-screen"
        header={header}
        banner={<TurnBanner mine={v.mine} title={v.title} detail={v.detail}
          deadline={timed ? deadline : undefined} total={timed ? s.turnMsTotal : undefined}
          onExtend={s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />}
        table={table}
        mine={mine && <div className="bjp-mine">{mine}</div>}
        chips={friendsLast && friendSpots}
        feed={<Feed s={s} bj={bj} talk={talk} nameOf={nameOf} seatOf={seatOf} />}
        results={<LastRound s={s} nameOf={nameOf} />}
        actions={actions}
      />
  );
}
