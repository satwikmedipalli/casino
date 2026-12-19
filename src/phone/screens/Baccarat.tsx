import { useMemo } from 'react';
import { fmt } from '../../../shared/types';
import type { BacRoadCell, BacSpot, ClientMsg, TableView } from '../../../shared/types';
import { CardView } from '../../ui/Card';
import { Panel, Inset } from '../../ui/Panel';
import { Button } from '../../ui/Button';
import { Chip, ChipTag } from '../../ui/Chip';
import { TapTip } from '../../ui/TapTip';
import { AvatarTile } from '../../ui/Avatar';
import { GameHeader } from '../../ui/GameHeader';
import { TurnBanner } from '../../ui/TurnBanner';
import { ResultsGrid } from '../../ui/ResultsGrid';
import { Swirl } from '../../ui/Swirl';
import { fmtNet } from '../../ui/format';
import { useReducedMotion } from '../../ui/motion';
import { BacFocusStage } from '../../common/BaccaratSqueeze';
import { ROAD_ROWS, bacBanner, bacEventText, bacSubtitle, sideGrid, spotBettors, spotInfo, useBaccarat, useBox } from '../../common/baccarat';
import { FeedBubble, ReactionLayer, TableTalk } from '../../TableTalk';
import type { Talk } from '../../TableTalk';
import { HostControls } from './HostControls';
import './baccarat.css';

// PhoneShell imports the sounds from here; they live in common/baccarat.ts (shared with web).
export { useBaccaratSounds } from '../../common/baccarat';

const ROAD_CELLS = 64;

/** The server's deadline for this state, as a local timestamp. */
function deadlineOf(s: TableView) {
  return s.turnMsLeft != null ? Date.now() + s.turnMsLeft : undefined;
}

/**
 * Phone Baccarat: header, turn banner, then the table (hands + every bet spot, always on screen),
 * then a scrolling area (this coup, play by play, road), and the action bar pinned at the bottom.
 * docked is accepted for PhoneShell's call and ignored (the phone always uses the Table talk sheet).
 */
export function BaccaratScreen({ s, send, talk, onSettings }: { s: TableView; send: (m: ClientMsg) => void; talk: Talk; onSettings?: () => void; docked?: boolean }) {
  const b = useBaccarat(s, send);
  const { bac, me, mySeat, myBets, myStake } = b;
  const reduced = useReducedMotion();
  const deadline = useMemo(() => deadlineOf(s), [s]);
  const [layoutRef, layoutBox] = useBox<HTMLDivElement>();
  /** Short phones (375x667): smaller hands, no banner detail while betting, so spots + actions share the screen. */
  const short = layoutBox.h > 0 && layoutBox.h < 740;
  const total = s.turnMsTotal || 30_000;

  const live = bac.step !== 'bet'; // bets are locked: the card being opened takes the middle
  // Short phones while cards open: one line of bets instead of the spots, so nothing is cut off.
  const tight = short && live && bac.step !== 'done';
  const tiny = tight && layoutBox.h < 640; // 320x568: the banner and hands shrink too

  // ---------- status banner ----------
  const info = bacBanner(s, b);
  const banner = info.kind === 'result'
    ? (
      <div className={`bac-status ${info.winner}`} role="status">
        <div className="bac-status-sub">{info.sub}</div>
        <div className="bac-status-main">{info.line}</div>
      </div>
    )
    : <TurnBanner mine={info.mine} title={info.title} detail={short && b.betting ? undefined : tiny ? info.detail.replace(' · swipe to open', '') : info.detail}
        deadline={info.timed ? deadline : undefined} total={info.timed ? total : undefined}
        onExtend={info.extend && s.canExtend ? () => send({ t: 'extend' }) : undefined} extensionsLeft={me?.extensionsLeft ?? 0} />;

  // ---------- hands ----------
  const cardW = short ? 44 : 56;
  const hand = (side: 'player' | 'banker') => {
    const cards = bac[side];
    const tot = b.totalOf(side);
    const won = bac.winner === side;
    const lost = !!bac.winner && bac.winner !== 'tie' && !won;
    const squeezer = bac.squeeze[side];
    return (
      <div className={`bac-hand ${side} ${won ? 'won' : ''} ${lost ? 'lost' : ''}`}>
        <div className="bac-hand-head">
          <span className={`bac-side-tag ${side}`}>{side === 'player' ? 'Player' : 'Banker'}</span>
          <span className="bac-points px-num" aria-label={`${side} points`}>{tot ?? '–'}</span>
        </div>
        <div className={`bac-hand-cards ${cards.length > 2 ? 'three' : ''}`}>
          {cards.length === 0
            ? short ? null : [0, 1].map(i => <div key={i} className="bac-slot" style={{ width: cardW, height: Math.round(cardW * 1.4) }} />)
            : cards.map((c, i) => {
              const tuck = cards.length > 2 && i > 0 ? { marginLeft: -cardW * 0.2 } : undefined;
              return b.inMiddle(side, i)
                ? <div key={`${s.handNo}-${side}-${i}-up`} className="bac-slot" style={{ width: cardW, height: Math.round(cardW * 1.4), ...tuck }} />
                : <CardView key={`${s.handNo}-${side}-${i}-${c ?? 'x'}`} card={c} width={cardW} seed={`${s.handNo}${side}${i}`}
                    className={reduced ? '' : 'bac-deal'} style={tuck} />;
            })}
        </div>
        {live && squeezer && <div className="bac-hand-note">{squeezer === s.you ? 'You squeeze' : `${b.nameOf(squeezer)} squeezes`}</div>}
      </div>
    );
  };

  // ---------- bet spots ----------
  const tagsOn = (spot: BacSpot) => {
    const { shown, rest } = spotBettors(bac, spot, s.you, 1);
    return (
      <>
        {shown.map(y => <ChipTag key={y.id} name={b.youOr(y.id)} seat={b.seatNo(y.id)} amount={y.bets[spot]!} className={y.id === s.you ? 'mine' : ''} />)}
        {rest.length > 0 && (
          <TapTip className="px-chiptag bac-more" tip={rest.map(y => `${b.youOr(y.id)} ${fmt(y.bets[spot]!)}`).join(', ')}>
            <span className="px-num">+{rest.length}</span>
          </TapTip>
        )}
      </>
    );
  };
  const canBet = b.betting && !!b.chipNow;
  // Once bets are locked only the side bets you made stay up, so the card gets the room.
  const sideSpots = live ? b.sideSpots.filter(id => myBets[id]) : b.sideSpots;
  const sides = sideGrid(sideSpots.length, sideSpots.length <= 4 ? 1 : 2);
  const spots = (
    <Panel className={`bac-felt ${live ? 'live' : ''}`}>
      <div className={`bac-spots n${b.mainSpots.length}`}>
        {b.mainSpots.map(id => (
          <button key={id} type="button" className={`bac-spot ${id} ${b.spotResult(id)} ${bac.winner === id ? 'winner' : ''}`}
            onClick={() => b.add(id)} disabled={!canBet}
            aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}${myBets[id] ? `, your bet ${fmt(myBets[id]!)}` : ''}`}>
            <span className="bac-spot-name">{spotInfo(id).name}</span>
            <span className="bac-spot-pays px-num">{spotInfo(id).pays}</span>
            <span className="bac-spot-tags">{tagsOn(id)}</span>
          </button>
        ))}
      </div>
      {sideSpots.length > 0 && (
        <div className="bac-sides" style={{ gridTemplateColumns: `repeat(${sides.cols}, minmax(0, 1fr))` }}>
          {sideSpots.map((id, i) => (
            <button key={id} type="button" style={{ gridColumn: `span ${sides.span(i)}` }} className={`bac-side ${b.spotResult(id)} ${myBets[id] ? 'on' : ''}`} onClick={() => b.add(id)}
              disabled={!canBet} aria-label={`${spotInfo(id).name}, pays ${spotInfo(id).pays}${myBets[id] ? `, your bet ${fmt(myBets[id]!)}` : ''}`}>
              <span className="bac-side-name">{spotInfo(id).name}</span>
              <span className="bac-side-pays px-num">{myBets[id] ? fmt(myBets[id]!) : spotInfo(id).pays}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );

  const mine = [...b.mainSpots, ...b.sideSpots].filter(id => myBets[id]).map(id => `${spotInfo(id).name} ${fmt(myBets[id]!)}`);
  const betLine = mine.length > 2 ? `You: ${fmt(myStake)} on ${mine.length} spots` : mine.length ? `You: ${mine.join(' · ')}` : `${fmt(b.onTable)} on the table`;

  // ---------- the card being opened: the height left by everything else, from the whole screen so it never changes size mid-coup ----------
  const spotsH = 84 + (sideSpots.length ? (sideSpots.length > 4 ? 106 : 54) : 0);
  const focusW = Math.max(tiny ? 88 : 96, Math.min(220, Math.floor(Math.min(layoutBox.w * 0.55, (layoutBox.h - (short ? 490 : 560) - spotsH) / 1.4))));

  // ---------- action bar ----------
  let actions: JSX.Element | null = null;
  if (b.myPeel) {
    actions = <Button color="panel" block onClick={() => send({ t: 'bac_open', side: b.peeling!.side, i: b.peeling!.i })}>Turn it over</Button>;
  } else if (b.deciding) {
    actions = (
      <div className="bac-mine-row">
        <Button color="blue" block onClick={() => send({ t: 'bac_draw', draw: true })}>Draw</Button>
        <Button color="red" block onClick={() => send({ t: 'bac_draw', draw: false })}>Stand</Button>
      </div>
    );
  } else if (b.betting) {
    actions = (
      <>
        <div className="bac-chips" role="radiogroup" aria-label="Chip size">
          {b.sizes.map(v => (
            <button key={v} type="button" role="radio" aria-checked={b.chipNow === v} className={`bac-chip-btn ${b.chipNow === v ? 'on' : ''}`}
              onClick={() => b.setChip(v)} aria-label={`Chip ${fmt(v)}`}>
              <Chip cents={v} size={28} />
              <span className="px-num">{fmt(v)}</span>
            </button>
          ))}
        </div>
        <div className="bac-mine-row">
          <Button color="panel" size="sm" onClick={b.undo} disabled={!myStake}>Undo</Button>
          <Button color="yellow" block onClick={b.done}>
            {myStake ? `Done · ${fmt(myStake)}` : 'Sit this one out'}
          </Button>
        </div>
      </>
    );
  } else if (b.amHouse) {
    actions = (
      <Inset className="bac-note">
        {bac.step === 'done' && bac.bankNet !== undefined
          ? <>You're the house · <span className={fmtNet(bac.bankNet).cls}>{fmtNet(bac.bankNet).text}</span> this coup</>
          : <>You're the house · {fmt(b.onTable)} on the table</>}
      </Inset>
    );
  } else if (me && me.chips === 0 && !(mySeat && myStake && bac.step !== 'done')) {
    actions = <Button color="yellow" block onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</Button>;
  } else if (!mySeat) {
    actions = <Inset className="bac-note">You're sitting out this coup. You're in from the next one.</Inset>;
  } else if (bac.step === 'bet') {
    actions = <Inset className="bac-note">{myStake ? `You're in for ${fmt(myStake)}. Waiting for the others…` : 'Sitting this one out.'}</Inset>;
  } else if (bac.step === 'done' && mySeat.net !== undefined && myStake) {
    const n = fmtNet(mySeat.net);
    actions = <Inset className="bac-note">This coup: <span className={n.cls}>{n.text}</span></Inset>;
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
              <AvatarTile name={b.nameOf(e.who)} seat={b.seatNo(e.who)} size={24} house={e.who === bac.bankerId} />
              <span>{bacEventText(e, b.youOr(e.who), e.who === bac.bankerId)}</span>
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
        ...bac.seats.filter(y => y.net !== undefined && Object.keys(y.bets).length).map(y => ({ id: y.id, name: b.youOr(y.id), seat: b.seatNo(y.id), net: y.net! })),
        { id: bac.bankerId, name: b.youOr(bac.bankerId), seat: b.seatNo(bac.bankerId), net: bac.bankNet ?? 0, house: true },
      ]} />
    </Panel>
  );

  const header = (
    <GameHeader title="Baccarat" subtitle={bacSubtitle(b)}
      onBack={() => { if (confirm('Leave the table?')) send({ t: 'leave' }); }}
      onChat={talk.toggle} unread={talk.unread} onReact={() => talk.setOpen(true)}>
      <HostControls s={s} send={send} onSettings={onSettings} />
    </GameHeader>
  );
  return (
    <Swirl game="bac" className="bac-screen">
      <div className={`bac-layout ${short ? 'short' : ''} ${tiny ? 'tiny' : ''} ${live ? 'live' : ''}`} ref={layoutRef}>
        <div className="bac-head">{header}</div>
        <div className="bac-banner">{banner}</div>
        <main className="bac-main">
          <Panel className="bac-hands">{hand('player')}{hand('banker')}</Panel>
          {live && bac.step !== 'done' && <Panel className="bac-stage"><BacFocusStage b={b} handNo={s.handNo} width={focusW} send={send} /></Panel>}
          {results}
          {tight ? <div className="bac-betline">{betLine}</div> : spots}
          {feed}
          <Road cells={bac.road} />
        </main>
        {actions && <div className="bac-actions">{actions}</div>}
      </div>
      <TableTalk talk={talk} as="sheet" />
      <ReactionLayer talk={talk} />
    </Swirl>
  );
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
