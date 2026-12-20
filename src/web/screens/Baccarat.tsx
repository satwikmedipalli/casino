// Web Baccarat (Classic, EZ, Super 6, Squeeze, Chemin de Fer): WebShell with players + feed + road in the rail,
// both hands and every bet spot on the felt at once, chips / Undo / Done (or Draw / Stand, Turn it over) in the dock.
import { useEffect, useRef, type ReactNode } from 'react';
import { fmt } from '../../../shared/types';
import type { BacRoadCell, BacSpot } from '../../../shared/types';
import { CardView } from '../../ui/Card';
import { Button, IconButton } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { AvatarTile } from '../../ui/Avatar';
import { TurnBanner } from '../../ui/TurnBanner';
import { fmtNet } from '../../ui/format';
import { useReducedMotion } from '../../ui/motion';
import { FeedBubble, ReactionLayer, TableTalk } from '../../TableTalk';
import { ROAD_ROWS, bacBanner, bacEventText, bacStake, bacSubtitle, sideGrid, spotBettors, spotInfo, useBaccarat, useBox, type Bac } from '../../common/baccarat';
import { BacFocusStage } from '../../common/BaccaratSqueeze';
import { IN_APP, useCompact } from '../../common/formFactor';
import { TapTip } from '../../ui/TapTip';
import { WebShell, useTalkAs, useTalkDocked } from '../WebShell';
import type { WebScreenProps } from '../types';
import { WebHostMenu } from './Overlays';
import '../baccarat.css';

export function WebBaccarat({ core, overlay, extras }: WebScreenProps) {
  const { s, send, talk } = core;
  const b = useBaccarat(s, send);
  const { bac } = b;
  const docked = useTalkDocked();

  const info = bacBanner(s, b);
  const total = s.turnMsTotal || 30_000;
  // The how-to half of a detail shows only where the header has room for all of it (baccarat.css).
  const how = info.kind === 'turn' ? info.detail.match(/^(.*?)( a spot · .*| · swipe to open)$/) : null;
  const detail = info.kind !== 'turn' ? null : how ? <>{how[1]}<span className={b.betting ? 'wb-how wb-how--long' : 'wb-how'}>{how[2]}</span></> : info.detail;
  const banner = info.kind === 'result'
    ? (
      <div className={`wb-result ${info.winner}`} role="status">
        <span className="wb-result-sub">{info.sub}</span>
        <span className="wb-result-line">{info.line}</span>
      </div>
    )
    : <TurnBanner mine={info.mine} title={info.title} detail={detail}
        deadline={info.timed ? core.deadline : undefined} total={info.timed ? total : undefined}
        onExtend={info.extend && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={core.me?.extensionsLeft ?? 0} />;

  const tools = (
    <>
      <WebHostMenu s={s} send={send} onSettings={core.onSettings} />
      {!docked && <IconButton icon="chat" label="Chat" color="purple" badge={talk.unread} onClick={talk.toggle} />}
      <Button size="sm" color="panel" onClick={core.onLeave}>Leave</Button>
    </>
  );

  return (
    <WebShell game="bac" title="Baccarat" sub={bacSubtitle(b)} banner={banner} tools={tools}
      rail={<Rail b={b} s={s} talk={talk} />}
      stage={<Felt b={b} handNo={s.handNo} send={send} />}
      dock={<Dock b={b} send={send} rebuy={s.startingChips} />}
      talk={<TableTalk talk={talk} as={useTalkAs()} />} talkOpen={talk.open} onTalkClose={() => talk.setOpen(false)}
      overlay={overlay}>
      <ReactionLayer talk={talk} />
      {extras}
    </WebShell>
  );
}

/* ---------- the felt: hands on top (the card being opened between them), every bet spot below ---------- */
function Felt({ b, handNo, send }: { b: Bac; handNo: number; send: WebScreenProps['core']['send'] }) {
  const { bac } = b;
  const reduced = useReducedMotion();
  const [topRef, top] = useBox<HTMLDivElement>();
  const live = bac.step !== 'bet'; // bets are locked: the card being opened takes the middle
  // App on a phone held upright: the card being opened goes under the two hands, as large as the felt allows.
  const phone = useCompact();
  const under = phone && live && window.innerHeight > window.innerWidth && window.innerHeight > 600;

  // Cards fill the hands band: two hands side by side, up to 3 cards each (2.6 card widths with the overlap).
  // The card in the middle: as tall as the band allows, a third of its width at most.
  const smallH = Math.round(Math.max(30, Math.min(44, top.h * 0.1)) * 1.4); // the hands above it
  const focusW = under
    ? Math.max(90, Math.min(380, Math.floor(Math.min(top.w * 0.8, (top.h - smallH - 98) / 1.4))))
    : Math.max(90, Math.min(380, Math.floor(Math.min(top.w * 0.32, (top.h - (phone ? 34 : 64)) / 1.4))));
  const handW = live && !under ? (top.w - focusW - 6 * 16) / 2 : (top.w - 3 * 16) / 2;
  const cardH = under ? smallH : top.h - (phone ? 60 : 96); // hand header + padding
  const cardW = Math.max(under ? 30 : phone ? 32 : 48, Math.min(220, Math.floor(Math.min(handW / 2.8, cardH / 1.4))));
  const hand = (side: 'player' | 'banker') => {
    const cards = bac[side];
    const tot = b.totalOf(side);
    const won = bac.winner === side;
    const lost = !!bac.winner && bac.winner !== 'tie' && !won;
    const squeezer = bac.squeeze[side];
    return (
      <div className={`wb-hand ${side} ${won ? 'won' : ''} ${lost ? 'lost' : ''}`}>
        <div className="wb-hand-head">
          <span className={`wb-side-tag ${side}`}>{side === 'player' ? 'Player' : 'Banker'}</span>
          <span className="wb-points px-num" aria-label={`${side} points`}>{tot ?? '–'}</span>
        </div>
        <div className="wb-hand-cards">
          {cards.length === 0
            ? [0, 1].map(i => <div key={i} className="wb-slot" style={{ width: cardW, height: Math.round(cardW * 1.4) }} />)
            : cards.map((c, i) => {
              const tuck = cards.length > 2 && i > 0 ? { marginLeft: -cardW * 0.2 } : undefined;
              return b.inMiddle(side, i)
                ? <div key={`${handNo}-${side}-${i}-up`} className="wb-slot" style={{ width: cardW, height: Math.round(cardW * 1.4), ...tuck }} />
                : <CardView key={`${handNo}-${side}-${i}-${c ?? 'x'}`} card={c} width={cardW} seed={`${handNo}${side}${i}`}
                    className={reduced ? '' : 'bac-deal'} style={tuck} />;
            })}
        </div>
        {live && squeezer && !under && <div className="wb-hand-note">{squeezer === b.me?.id ? 'You squeeze' : `${b.nameOf(squeezer)} squeezes`}</div>}
      </div>
    );
  };

  const you = b.me?.id ?? '';
  const tagsOn = (spot: BacSpot) => {
    // One tag and "+N" where two would not fit: the narrow Tie spot, and long amounts, below a big window.
    const long = bac.seats.some(y => fmt(y.bets[spot] ?? 0).length > 6);
    const { shown, rest } = spotBettors(bac, spot, you, phone ? (b.mainSpots.length === 1 ? 3 : 1) : top.w < 1200 && (spot === 'tie' || long) ? 1 : 2);
    return (
      <>
        {shown.map(y => <ChipTag key={y.id} name={b.youOr(y.id)} seat={b.seatNo(y.id)} amount={y.bets[spot]!} className={y.id === you ? 'mine' : ''} />)}
        {rest.length > 0 && IN_APP && <TapTip className="px-chiptag bac-more" tip={rest.map(y => `${b.youOr(y.id)} ${fmt(y.bets[spot]!)}`).join(', ')}><span className="px-num">+{rest.length}</span></TapTip>}
        {rest.length > 0 && !IN_APP && (
          <span className="px-chiptag bac-more" title={rest.map(y => `${b.youOr(y.id)} ${fmt(y.bets[spot]!)}`).join(', ')}
            aria-label={rest.map(y => `${b.youOr(y.id)} ${fmt(y.bets[spot]!)}`).join(', ')}>
            <span className="px-num">+{rest.length}</span>
          </span>
        )}
      </>
    );
  };
  const canBet = b.betting && !!b.chipNow;
  const sides = sideGrid(b.sideSpots.length, b.sideSpots.length <= (phone ? 4 : 5) ? 1 : 2); // one row up to 5, else two full rows

  return (
    <div className={`wb-felt ${b.sideSpots.length ? 'has-sides' : ''} ${b.sideSpots.length > 5 ? 'two-rows' : ''} ${live ? 'live' : ''} ${bac.step === 'done' ? 'settled' : ''}`}>
      <div className={`wb-top ${under ? 'wb-top--under' : ''}`} ref={topRef}>
        {hand('player')}
        {live && <BacFocusStage key="focus" b={b} handNo={handNo} width={focusW} send={send} />}
        {hand('banker')}
      </div>
      <div className={`wb-spots n${b.mainSpots.length}`}>
        {b.mainSpots.map(id => (
          <button key={id} type="button" className={`wb-spot ${id} ${b.spotResult(id)} ${bac.winner === id ? 'winner' : ''} ${b.myBets[id] ? 'on' : ''}`}
            onClick={() => b.add(id)} disabled={!canBet}
            aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}${b.myBets[id] ? `, your bet ${fmt(b.myBets[id]!)}` : ''}`}>
            <span className="wb-spot-name">{spotInfo(id).name}</span>
            <span className="wb-spot-pays px-num">{spotInfo(id).pays}</span>
            <span className="wb-tags">{tagsOn(id)}</span>
          </button>
        ))}
      </div>
      {b.sideSpots.length > 0 && (
        <div className="wb-sides" style={{ gridTemplateColumns: `repeat(${sides.cols}, minmax(0, 1fr))` }}>
          {b.sideSpots.map((id, i) => (
            <button key={id} type="button" style={{ gridColumn: `span ${sides.span(i)}` }} className={`wb-side ${b.spotResult(id)} ${b.myBets[id] ? 'on' : ''}`} onClick={() => b.add(id)}
              disabled={!canBet} aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}${b.myBets[id] ? `, your bet ${fmt(b.myBets[id]!)}` : ''}`}>
              <span className="wb-side-name">{spotInfo(id).name}</span>
              <span className="wb-side-pays px-num">{spotInfo(id).pays}</span>
              {bac.seats.some(y => y.bets[id]) && <span className="wb-tags">{tagsOn(id)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


/* ---------- the dock: your action for this moment, or a status line ---------- */
function Dock({ b, send, rebuy }: { b: Bac; send: WebScreenProps['core']['send']; rebuy: number }) {
  const { bac, me, mySeat, myStake } = b;
  if (b.myPeel) {
    return (
      <>
        <span className="w-dock-status wb-dock-help">Drag any side or corner to bend it. Swipe across to open.</span>
        <Button color="panel" className="wb-dock-main" onClick={() => send({ t: 'bac_open', side: b.peeling!.side, i: b.peeling!.i })}>Turn it over</Button>
      </>
    );
  }
  if (b.deciding) {
    return (
      <>
        <span className="w-dock-status wb-dock-help">Player has 5</span>
        <Button color="blue" className="wb-dock-main" onClick={() => send({ t: 'bac_draw', draw: true })}>Draw</Button>
        <Button color="red" className="wb-dock-main" onClick={() => send({ t: 'bac_draw', draw: false })}>Stand</Button>
      </>
    );
  }
  if (b.betting) {
    return (
      <>
        <div className="wb-chips" role="radiogroup" aria-label="Chip size">
          {b.sizes.map(v => (
            <button key={v} type="button" role="radio" aria-checked={b.chipNow === v} className={`wb-chip ${b.chipNow === v ? 'on' : ''}`}
              onClick={() => b.setChip(v)} aria-label={`Chip ${fmt(v)}`}>
              <Chip cents={v} size={36} />
              <span className="px-num">{fmt(v)}</span>
            </button>
          ))}
        </div>
        <Button color="panel" onClick={b.undo} disabled={!myStake}>Undo</Button>
        <Button color="yellow" className="wb-dock-main" onClick={b.done}>{myStake ? `Done · ${fmt(myStake)}` : 'Sit this one out'}</Button>
      </>
    );
  }
  let line: ReactNode = '';
  if (b.amHouse) {
    line = bac.step === 'done' && bac.bankNet !== undefined
      ? <>You're the house · <span className={fmtNet(bac.bankNet).cls}>{fmtNet(bac.bankNet).text}</span> this coup</>
      : <>You're the house · {fmt(b.onTable)} on the table</>;
  } else if (me && me.chips === 0 && !(mySeat && myStake && bac.step !== 'done')) {
    return <Button color="yellow" className="wb-dock-main" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(rebuy)}</Button>;
  } else if (!mySeat) {
    line = "You're sitting out this coup. You're in from the next one.";
  } else if (bac.step === 'bet') {
    line = myStake ? `You're in for ${fmt(myStake)}. Waiting for the others…` : 'Sitting this one out.';
  } else if (bac.step === 'done' && mySeat.net !== undefined && myStake) {
    const n = fmtNet(mySeat.net);
    line = <>This coup: <span className={n.cls}>{n.text}</span></>;
  } else if (bac.step === 'done') {
    line = 'Next coup coming up…';
  } else {
    line = myStake ? `You have ${fmt(myStake)} on this coup.` : 'Watching this coup.';
  }
  return <div className="w-dock-status" role="status">{line}</div>;
}

/* ---------- the rail: players and their bets, Play by play, bead road ---------- */
function Rail({ b, s, talk }: { b: Bac; s: WebScreenProps['core']['s']; talk: WebScreenProps['core']['talk'] }) {
  const { bac } = b;
  const feed = useRef<HTMLOListElement>(null);
  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight }); }, [s.events.length]);
  return (
    <>
      <ul className="wb-players" aria-label="Players">
        {s.seats.map((x, i) => {
          const y = bac.seats.find(z => z.id === x.id);
          const house = x.id === bac.bankerId;
          const stake = y ? bacStake(y) : 0;
          const net = house ? bac.bankNet : y?.net;
          const acting = (bac.step === 'bet' && y && !y.placed) || bac.decider === x.id && bac.step === 'draw' || b.peeling?.by === x.id;
          return (
            <li key={x.id} className={`px-panel ${acting ? 'acting' : ''}`}>
              <AvatarTile name={x.name} seat={i} size={28} house={house} />
              <span className="wb-p-name">{x.id === s.you ? 'You' : x.name}{house && <span className="wb-p-tag">House</span>}</span>
              <span className="wb-p-right">
                <b className="px-num">{fmt(x.chips)}</b>
                <span className="wb-p-bet">
                  {bac.step === 'done' && net !== undefined && (house || stake)
                    ? <span className={fmtNet(net).cls}>{fmtNet(net).text}</span>
                    : house ? 'bank' : !y ? 'next coup' : stake ? `on ${fmt(stake)}` : y.placed ? 'sits out' : 'betting'}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <section className="px-panel wb-feed">
        <h2 className="px-label">Play by play</h2>
        <ol className="wb-feed-list" ref={feed}>
          {s.events.length === 0 && <li className="wb-feed-empty">Bets go up here as they land.</li>}
          {s.events.map((e, i) => {
            const lastOfWho = !s.events.slice(i + 1).some(x => x.who === e.who);
            return (
              <li key={i}>
                <AvatarTile name={b.nameOf(e.who)} seat={b.seatNo(e.who)} size={24} house={e.who === bac.bankerId} />
                <span>{bacEventText(e, b.youOr(e.who), e.who === bac.bankerId)}</span>
                {lastOfWho && <FeedBubble talk={talk} playerId={e.who} />}
              </li>
            );
          })}
        </ol>
      </section>
      <Road cells={bac.road} />
    </>
  );
}

/** Bead road: as many recent coups as fit the rail, 6 rows, filled column by column, with P/B/T counts. */
function Road({ cells }: { cells: BacRoadCell[] }) {
  const [ref, box] = useBox<HTMLDivElement>();
  const bead = Math.max(30, Math.round(box.w / 9)); // px incl. the 4px gap: ~30 at 1280, ~40 at 2560
  const cols = Math.max(4, Math.floor((box.w + 4) / bead));
  const last = cells.slice(-cols * ROAD_ROWS);
  const count = (w: BacRoadCell['w']) => cells.filter(c => c.w === w).length;
  const blanks = cols * ROAD_ROWS - last.length;
  return (
    <section className="px-panel wb-road-panel">
      <div className="wb-road-head">
        <h2 className="px-label">Road</h2>
        <span className="wb-road-count P">P {count('P')}</span>
        <span className="wb-road-count B">B {count('B')}</span>
        <span className="wb-road-count T">T {count('T')}</span>
      </div>
      <div className="wb-road-box" ref={ref}>
        <div className="wb-road" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, fontSize: Math.max(16, Math.round(bead * 0.5)) }}
          aria-label={`Last ${last.length} coups: Player ${count('P')}, Banker ${count('B')}, Tie ${count('T')}`}>
          {last.map((c, i) => (
            <span key={i} className={`wb-bead ${c.w}`} title={`${c.w === 'P' ? 'Player' : c.w === 'B' ? 'Banker' : 'Tie'} ${c.n}`}>
              <span className="px-num">{c.n}</span>
              {c.pp && <i className="pp" />}
              {c.bp && <i className="bp" />}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => <span key={`e${i}`} className="wb-bead empty" />)}
        </div>
      </div>
    </section>
  );
}
