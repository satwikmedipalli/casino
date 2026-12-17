import { useEffect, useMemo, useRef, useState } from 'react';
import { BAC_SPOTS, BAC_VARIANTS, fmt } from '../../../shared/types';
import type { BacRoadCell, BacRules, BacSpot, BacView, Card, ClientMsg, RoundEvent, TableView } from '../../../shared/types';
import { CardView } from '../../ui/Card';
import { Panel, Inset } from '../../ui/Panel';
import { Button } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { AvatarTile } from '../../ui/Avatar';
import { GameHeader } from '../../ui/GameHeader';
import { TurnBanner } from '../../ui/TurnBanner';
import { CountdownBar, Timer } from '../../ui/Countdown';
import { ResultsGrid } from '../../ui/ResultsGrid';
import { Swirl } from '../../ui/Swirl';
import { fmtNet } from '../../ui/format';
import { useReducedMotion } from '../../ui/motion';
import { chipSizes } from '../../common/chips';
import { SqueezeStage } from './BaccaratSqueeze';
import { FeedBubble, ReactionLayer, TableTalk } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { sfx } from '../../sound';
import { HostControls } from './HostControls';
import './baccarat.css';

const spotInfo = (id: BacSpot) => BAC_SPOTS.find(x => x.id === id)!;
const MAIN: BacSpot[] = ['player', 'tie', 'banker'];
const ROAD_CELLS = 64;
const ROAD_ROWS = 6;

function openSpots(r: BacRules): BacSpot[] {
  return BAC_SPOTS.filter(x => {
    if (x.ez) return r.variant === 'ez';
    if (x.group) return r.sides[x.group];
    if (r.variant === 'chemmy') return x.id === 'player';
    return true;
  }).map(x => x.id);
}

/** Baccarat points of a hand, for the squeezer's own screen. */
function points(cards: Card[]) {
  return cards.reduce((t, c) => t + (c[0] === 'A' ? 1 : 'TJQK'.includes(c[0]) ? 0 : Number(c[0])), 0) % 10;
}

/** Card sounds as cards land, chips as they go down, and a chime when you win. */
export function useBaccaratSounds(bac: BacView | null, you: string) {
  const prev = useRef<BacView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bac;
    if (!bac || !before) return;
    const n = (v: BacView) => v.player.filter(Boolean).length + v.banker.filter(Boolean).length;
    const added = n(bac) - n(before);
    if (added > 0) sfx.flip(Math.min(added, 4));
    const staked = (v: BacView) => v.seats.reduce((t, y) => t + Object.values(y.bets).reduce((u, x) => u + (x ?? 0), 0), 0);
    if (bac.step === 'bet' && staked(bac) > staked(before)) sfx.chip(2);
    if (bac.step === 'done' && before.step !== 'done') {
      const mine = bac.bankerId === you ? bac.bankNet : bac.seats.find(y => y.id === you)?.net;
      if ((mine ?? 0) > 0) setTimeout(() => sfx.win(), 400);
    }
  }, [bac]);
}

/** Wide layout from 900px: table on the left, feed/results/road on the right. */
function useWide() {
  const q = '(min-width: 900px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return;
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** The server's deadline for this state, as a local timestamp. */
function useDeadline(s: TableView) {
  return useMemo(() => (s.turnMsLeft != null ? Date.now() + s.turnMsLeft : null), [s]);
}

/** docked: the shell shows Table talk in its own column (laptop >= 1280), like the other games. */
export function BaccaratScreen({ s, send, talk, onSettings, docked }: { s: TableView; send: (m: ClientMsg) => void; talk: Talk; onSettings?: () => void; docked?: boolean }) {
  const bac = s.bac!;
  const wide = useWide();
  const reduced = useReducedMotion();
  const deadline = useDeadline(s);
  const me = s.seats.find(x => x.id === s.you);
  const seatNo = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => s.seats.find(x => x.id === id)?.name ?? '?';
  const youOr = (id: string) => (id === s.you ? 'You' : nameOf(id));
  const houseName = nameOf(bac.bankerId);
  const variant = BAC_VARIANTS.find(v => v.id === bac.rules.variant)!;
  const mySeat = bac.seats.find(y => y.id === s.you);
  const amHouse = bac.bankerId === s.you;
  const betting = bac.step === 'bet' && !!mySeat && !mySeat.placed;
  const open = openSpots(bac.rules);
  const sizes = chipSizes(bac.min, bac.max, me?.chips ?? 0);
  const [chip, setChip] = useState(bac.min);
  const [taps, setTaps] = useState<BacSpot[]>([]);
  useEffect(() => { setTaps([]); }, [s.handNo]);
  const chipNow = sizes.includes(chip) ? chip : sizes[0] ?? 0;
  const myBets = mySeat?.bets ?? {};
  const myStake = Object.values(myBets).reduce((t, v) => t + (v ?? 0), 0);

  const add = (spot: BacSpot) => {
    if (!betting || !chipNow) return;
    send({ t: 'bac_add', spot, amount: chipNow });
    setTaps(t => [...t, spot]);
  };
  const undo = () => {
    const spot = [...taps].reverse().find(x => myBets[x]) ?? (Object.keys(myBets)[0] as BacSpot | undefined);
    if (!spot) return;
    send({ t: 'bac_take', spot });
    setTaps(t => t.filter(x => x !== spot));
  };

  // ---------- status banner ----------
  const sqSides = (['player', 'banker'] as const).filter(side =>
    bac.step === 'squeeze' && bac.squeeze[side] && !bac.squeeze[side === 'player' ? 'playerOpen' : 'bankerOpen']);
  const mySqueeze = (['player', 'banker'] as const)
    .filter(side => bac.myCards[side].length)
    .map(side => ({ side, cards: bac.myCards[side] }));
  const total = s.turnMsTotal || 30_000;
  /** +30s on your own decision (bets, squeeze, draw call); the server says when it's allowed. */
  const ext = { onExtend: s.canExtend ? () => send({ t: 'extend' }) : undefined, extensionsLeft: me?.extensionsLeft ?? 0 };
  let banner: JSX.Element;
  if (bac.step === 'done' && bac.winner) {
    const p = bac.playerTotal ?? 0;
    const b = bac.bankerTotal ?? 0;
    const pts = bac.winner === 'banker' ? b : p;
    const squeezed = [bac.squeeze.player, bac.squeeze.banker].filter(Boolean) as string[];
    const sub = squeezed.includes(s.you)
      ? `you squeezed the ${bac.squeeze.player === s.you && bac.squeeze.banker === s.you ? 'Player and Banker' : bac.squeeze.player === s.you ? 'Player' : 'Banker'} cards`
      : squeezed.length ? `${nameOf(squeezed[0])} squeezed` : variant.name;
    const line = bac.winner === 'tie' ? `Tie at ${p}` : `${bac.winner === 'player' ? 'Player' : 'Banker'} wins ${bac.natural ? `with a natural ${pts}` : `${pts} to ${bac.winner === 'player' ? b : p}`}`;
    banner = (
      <div className={`bac-status ${bac.winner}`} role="status">
        <div className="bac-status-sub">Coup {bac.coupNo} · {sub}</div>
        <div className="bac-status-main">{line}</div>
      </div>
    );
  } else if (bac.step === 'bet') {
    const waiting = bac.seats.filter(y => !y.placed).map(y => youOr(y.id));
    banner = betting
      ? <TurnBanner mine title={`Coup ${bac.coupNo} · place your bets`} detail={`${fmt(bac.min)} to ${fmt(bac.max)} a spot · tap a spot, then Done`}
          deadline={deadline ?? undefined} total={total} {...ext} />
      : <TurnBanner mine={false} title={`Coup ${bac.coupNo} · bets open`}
          detail={waiting.length ? `Waiting for ${waiting.join(', ')}` : 'Dealing…'} deadline={deadline ?? undefined} total={total} />;
  } else if (bac.step === 'squeeze') {
    const others = sqSides.filter(side => bac.squeeze[side] !== s.you)
      .map(side => `${nameOf(bac.squeeze[side]!)} is squeezing the ${side === 'player' ? 'Player' : 'Banker'} cards…`);
    banner = mySqueeze.length
      ? <TurnBanner mine title="Your squeeze" detail={others.length ? others.join(' ') : 'Peel the corners, then show the table'} deadline={deadline ?? undefined} total={total} {...ext} />
      : <TurnBanner mine={false} title={`Coup ${bac.coupNo} · squeeze`} detail={others.join(' ') || 'Turning the cards…'} deadline={deadline ?? undefined} total={total} />;
  } else if (bac.step === 'draw' && bac.decider) {
    banner = bac.decider === s.you
      ? <TurnBanner mine title="Player has 5 · your call" detail="Draw a third card, or stand?" deadline={deadline ?? undefined} total={total} {...ext} />
      : <TurnBanner mine={false} title={`${nameOf(bac.decider)} is deciding…`} detail="Player has 5: draw or stand" deadline={deadline ?? undefined} total={total} />;
  } else {
    banner = <TurnBanner mine={false} title={`Coup ${bac.coupNo}`} detail="Dealing…" />;
  }

  // ---------- hands ----------
  const cardW = wide ? 72 : 56;
  const hand = (side: 'player' | 'banker') => {
    const cards = bac[side];
    const tot = side === 'player' ? bac.playerTotal : bac.bankerTotal;
    const won = bac.winner === side;
    const lost = !!bac.winner && bac.winner !== 'tie' && !won;
    const squeezer = bac.squeeze[side];
    const beingSqueezed = sqSides.includes(side);
    return (
      <div className={`bac-hand ${side} ${won ? 'won' : ''} ${lost ? 'lost' : ''}`}>
        <div className="bac-hand-head">
          <span className={`bac-side-tag ${side}`}>{side === 'player' ? 'Player' : 'Banker'}</span>
          <span className="bac-points px-num" aria-label={`${side} points`}>{tot ?? '–'}</span>
        </div>
        <div className={`bac-hand-cards ${cards.length > 2 ? 'three' : ''} ${beingSqueezed && !reduced ? 'squeezing' : ''}`}>
          {cards.length === 0
            ? [0, 1].map(i => <div key={i} className="bac-slot" style={{ width: cardW, height: Math.round(cardW * 1.4) }} />)
            : cards.map((c, i) => (
              <CardView key={`${s.handNo}-${side}-${i}-${c ?? 'x'}`} card={c} width={cardW} seed={`${s.handNo}${side}${i}`}
                className={reduced ? '' : 'bac-deal'} style={cards.length > 2 && i > 0 ? { marginLeft: -cardW * 0.2 } : undefined} />
            ))}
        </div>
        {beingSqueezed && squeezer && squeezer !== s.you && <div className="bac-hand-note">{nameOf(squeezer)} is squeezing…</div>}
      </div>
    );
  };

  // ---------- bet spots ----------
  const tagsOn = (spot: BacSpot) => bac.seats.filter(y => y.bets[spot]).map(y => (
    <ChipTag key={y.id} name={y.id === s.you ? 'You' : nameOf(y.id)} seat={seatNo(y.id)} amount={y.bets[spot]!}
      className={y.id === s.you ? 'mine' : ''} />
  ));
  const spotResult = (spot: BacSpot) => {
    if (bac.step !== 'done') return '';
    const r = mySeat?.results?.find(x => x.spot === spot);
    if (r) return r.win > 0 ? 'hit' : r.win < 0 ? 'miss' : '';
    if (spot === bac.winner) return 'hit';
    if (MAIN.includes(spot) && bac.winner && !(bac.winner === 'tie' && spot !== 'tie')) return 'miss';
    return '';
  };
  const mainSpots = MAIN.filter(x => open.includes(x));
  const sideSpots = open.filter(x => !MAIN.includes(x));
  const spots = (
    <Panel className="bac-felt">
      <div className={`bac-spots n${mainSpots.length}`}>
        {mainSpots.map(id => (
          <button key={id} type="button" className={`bac-spot ${id} ${spotResult(id)} ${bac.winner === id ? 'winner' : ''}`}
            onClick={() => add(id)} disabled={!betting || !chipNow}
            aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}${myBets[id] ? `, your bet ${fmt(myBets[id]!)}` : ''}`}>
            <span className="bac-spot-name">{spotInfo(id).name}</span>
            <span className="bac-spot-pays px-num">{spotInfo(id).pays}</span>
            <span className="bac-spot-tags">{tagsOn(id)}</span>
          </button>
        ))}
      </div>
      {sideSpots.length > 0 && (
        <div className="bac-sides">
          {sideSpots.map(id => (
            <button key={id} type="button" className={`bac-side ${spotResult(id)} ${myBets[id] ? 'on' : ''}`} onClick={() => add(id)}
              disabled={!betting || !chipNow} aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}`}>
              <span className="bac-side-name">{spotInfo(id).name}</span>
              <span className="bac-side-pays px-num">{spotInfo(id).pays}</span>
              {bac.seats.some(y => y.bets[id]) && <span className="bac-side-tags">{tagsOn(id)}</span>}
            </button>
          ))}
        </div>
      )}
    </Panel>
  );

  // ---------- your controls ----------
  let mine: JSX.Element | null = null;
  if (mySqueeze.length) {
    mine = (
      <Panel className="bac-mine">
        <SqueezeStage key={`${s.handNo}-${mySqueeze.map(x => x.side).join()}`} sides={mySqueeze} send={send}
          cardW={Math.min(wide ? 150 : 132, Math.floor(((wide ? 560 : Math.min(window.innerWidth, 560)) - 80) / 2))} points={points} />
      </Panel>
    );
  } else if (bac.step === 'draw' && bac.decider === s.you) {
    mine = (
      <Panel className="bac-mine bac-decide">
        <div className="bac-mine-row">
          <Button color="blue" block onClick={() => send({ t: 'bac_draw', draw: true })}>Draw</Button>
          <Button color="red" block onClick={() => send({ t: 'bac_draw', draw: false })}>Stand</Button>
        </div>
      </Panel>
    );
  } else if (betting) {
    mine = (
      <Panel className="bac-mine">
        <div className="bac-chips" role="radiogroup" aria-label="Chip size">
          {sizes.map(v => (
            <button key={v} type="button" role="radio" aria-checked={chipNow === v} className={`bac-chip-btn ${chipNow === v ? 'on' : ''}`}
              onClick={() => setChip(v)} aria-label={`Chip ${fmt(v)}`}>
              <Chip cents={v} size={40} />
              <span className="px-num">{fmt(v)}</span>
            </button>
          ))}
        </div>
        <div className="bac-mine-row">
          <Button color="panel" size="sm" onClick={undo} disabled={!myStake}>Undo</Button>
          <Button color="yellow" block onClick={() => send({ t: 'bac_done' })}>
            {myStake ? `Done · ${fmt(myStake)}` : 'Sit this one out'}
          </Button>
        </div>
      </Panel>
    );
  } else if (amHouse) {
    const onTable = bac.seats.reduce((t, y) => t + Object.values(y.bets).reduce((u, v) => u + (v ?? 0), 0), 0);
    mine = (
      <Inset className="bac-note">
        {bac.step === 'done' && bac.bankNet !== undefined
          ? <>You're the house · <span className={fmtNet(bac.bankNet).cls}>{fmtNet(bac.bankNet).text}</span> this coup</>
          : <>You're the house · {fmt(onTable)} on the table</>}
      </Inset>
    );
  } else if (me && me.chips === 0 && !(mySeat && myStake && bac.step !== 'done')) {
    mine = <Button color="yellow" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>;
  } else if (!mySeat) {
    mine = <Inset className="bac-note">You're sitting out this coup. You're in from the next one.</Inset>;
  } else if (bac.step === 'bet') {
    mine = <Inset className="bac-note">{myStake ? `You're in for ${fmt(myStake)}. Waiting for the others…` : 'Sitting this one out.'}</Inset>;
  } else if (bac.step === 'done' && mySeat.net !== undefined && myStake) {
    const n = fmtNet(mySeat.net);
    mine = <Inset className="bac-note">This coup: <span className={n.cls}>{n.text}</span></Inset>;
  }

  // ---------- feed, results, road ----------
  const feed = s.events.length > 0 && (
    <Panel className="bac-feed">
      <h2 className="px-label">Play by play</h2>
      <ol className="bac-feed-list">
        {s.events.map((e, i) => {
          const lastOfWho = !s.events.slice(i + 1).some(x => x.who === e.who);
          return (
            <li key={i}>
              <AvatarTile name={nameOf(e.who)} seat={seatNo(e.who)} size={20} house={e.who === bac.bankerId} />
              <span>{eventText(e, youOr(e.who), e.who === bac.bankerId)}</span>
              {lastOfWho && <FeedBubble talk={talk} playerId={e.who} />}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
  const results = bac.step === 'done' && (
    <Panel className="bac-results">
      <h2 className="px-label">This coup</h2>
      <ResultsGrid rows={[
        ...bac.seats.filter(y => y.net !== undefined && Object.keys(y.bets).length).map(y => ({ id: y.id, name: youOr(y.id), seat: seatNo(y.id), net: y.net! })),
        { id: bac.bankerId, name: youOr(bac.bankerId), seat: seatNo(bac.bankerId), net: bac.bankNet ?? 0, house: true },
      ]} />
    </Panel>
  );
  const road = <Road cells={bac.road} />;
  const bottom = bac.step === 'bet' && deadline ? (
    <div className="bac-bottom">
      <div className="bac-bottom-row"><span>Bets open for the next coup</span><Timer deadline={deadline} /></div>
      <CountdownBar deadline={deadline} total={total} />
    </div>
  ) : null;

  const header = (
    <GameHeader title="Baccarat" subtitle={`${variant.name === 'Classic' ? '' : `${variant.name} · `}${amHouse ? "You're" : `${houseName} is`} the house · no commission`}
      onBack={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }}
      onChat={docked ? undefined : talk.toggle} unread={talk.unread} onReact={() => talk.setOpen(true)}>
      <HostControls s={s} send={send} onSettings={onSettings} />
    </GameHeader>
  );
  const table = (
    <>
      {banner}
      <Panel className="bac-hands">{hand('player')}{hand('banker')}</Panel>
      {mine}
      {spots}
    </>
  );
  const chatDocked = wide && talk.open && !docked;
  return (
    <Swirl game="bac" className={`bac-screen ${docked ? 'bac-screen--docked' : ''}`}>
      <div className={`bac-layout ${wide ? 'wide' : ''} ${chatDocked ? 'chat' : ''}`}>
        <div className="bac-head">{header}</div>
        <main className="bac-main">{table}</main>
        <aside className="bac-aside">{results}{feed}{road}</aside>
        {chatDocked && <div className="bac-chat"><TableTalk talk={talk} as="slideover" /></div>}
        {bottom}
      </div>
      {!wide && <TableTalk talk={talk} as="sheet" />}
      <ReactionLayer talk={talk} />
    </Swirl>
  );
}

function eventText(e: RoundEvent, who: string, house: boolean) {
  const spot = e.note && BAC_SPOTS.some(x => x.id === e.note) ? spotInfo(e.note as BacSpot).name : '';
  switch (e.kind) {
    case 'bet': return `${who} ${who === 'You' ? 'put' : 'puts'} ${fmt(e.amount ?? 0)} on ${spot}`;
    case 'takedown': return `${who} ${who === 'You' ? 'take' : 'takes'} ${fmt(e.amount ?? 0)} off ${spot}`;
    case 'done': return e.amount ? `${who} ${who === 'You' ? 'are' : 'is'} in for ${fmt(e.amount)}` : `${who} ${who === 'You' ? 'sit' : 'sits'} this one out`;
    case 'squeeze': return `${who} ${who === 'You' ? 'squeeze' : 'squeezes'} the ${e.note === 'banker' ? 'Banker' : 'Player'} cards`;
    case 'reveal': return `${who} ${who === 'You' ? 'turn' : 'turns'} the cards over`;
    case 'draw': return house || e.note === 'banker' ? 'Banker draws' : `${who} ${who === 'You' ? 'draw' : 'draws'} on 5`;
    case 'stand': return `${who} ${who === 'You' ? 'stand' : 'stands'} on 5`;
    default: return `${who} ${e.kind}`;
  }
}

/** Bead road: the last 64 coups, 6 rows, filled column by column, with P/B/T counts. */
function Road({ cells }: { cells: BacRoadCell[] }) {
  const last = cells.slice(-ROAD_CELLS);
  const cols = Math.ceil(ROAD_CELLS / ROAD_ROWS);
  const count = (w: BacRoadCell['w']) => last.filter(c => c.w === w).length;
  const blanks = cols * ROAD_ROWS - last.length;
  return (
    <Panel className="bac-road-panel">
      <div className="bac-road-head">
        <h2 className="px-label">Road</h2>
        <span className="bac-road-count P">P {count('P')}</span>
        <span className="bac-road-count B">B {count('B')}</span>
        <span className="bac-road-count T">T {count('T')}</span>
      </div>
      <div className="bac-road" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} aria-label={`Last ${last.length} coups: Player ${count('P')}, Banker ${count('B')}, Tie ${count('T')}`}>
        {last.map((c, i) => (
          <span key={i} className={`bac-bead ${c.w}`} title={`${c.w === 'P' ? 'Player' : c.w === 'B' ? 'Banker' : 'Tie'} ${c.n}`}>
            <span className="px-num">{c.n}</span>
            {c.pp && <i className="pp" />}
            {c.bp && <i className="bp" />}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => <span key={`e${i}`} className="bac-bead empty" />)}
      </div>
    </Panel>
  );
}
