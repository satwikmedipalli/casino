import { useEffect, useRef, useState } from 'react';
import { BAC_SPOTS, BAC_VARIANTS, fmt } from '../../shared/types';
import type { BacRules, BacSpot, BacView, Card, ClientMsg, SeatView, TableView } from '../../shared/types';
import { CardView } from '../Card';
import { sfx } from '../sound';

const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : 'even');
const spotName = (id: BacSpot) => BAC_SPOTS.find(x => x.id === id)!.name;

function openSpots(r: BacRules): BacSpot[] {
  return BAC_SPOTS.filter(x => {
    if (x.ez) return r.variant === 'ez';
    if (x.group) return r.sides[x.group];
    if (r.variant === 'chemmy') return x.id === 'player';
    return true;
  }).map(x => x.id);
}

/** Card sounds as cards land, and a chime when you win. */
export function useBaccaratSounds(bac: BacView | null, you: string) {
  const prev = useRef<BacView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bac;
    if (!bac || !before) return;
    const n = (v: BacView) => v.player.filter(Boolean).length + v.banker.filter(Boolean).length;
    const added = n(bac) - n(before);
    if (added > 0) sfx.flip(Math.min(added, 4));
    if (bac.step === 'done' && before.step !== 'done') {
      const mine = bac.bankerId === you ? bac.bankNet : bac.seats.find(y => y.id === you)?.net;
      if ((mine ?? 0) > 0) setTimeout(() => sfx.win(), 400);
    }
  }, [bac]);
}

/** Player and Banker hands in the middle of the table, with the score road under them. */
export function BacCenter({ bac, houseName, width, x, y }: { bac: BacView; houseName: string; width: number; x: number; y: number }) {
  const hand = (label: string, cards: (Card | null)[], total: number | null, side: 'player' | 'banker') => {
    const won = bac.winner === side;
    return (
      <div className={`bac-hand ${side} ${won ? 'won' : ''} ${bac.winner === 'tie' ? 'tie' : ''}`}>
        <span className="bac-label">{label}</span>
        <div className="bac-cards">
          {cards.length === 0
            ? [0, 1].map(i => <div key={i} className="slot" style={{ width, height: width * 1.4 }} />)
            : cards.map((c, i) => (
              <CardView key={`${i}-${c ?? 'down'}`} card={c} width={width} className="flip-in" style={{ marginLeft: i ? -width * 0.3 : 0 }} />
            ))}
        </div>
        <span className="bac-total">{total ?? '–'}</span>
      </div>
    );
  };
  return (
    <div className="bac-center" style={{ left: x, top: y }}>
      <span className="board-label">{BAC_VARIANTS.find(v => v.id === bac.rules.variant)!.name.toUpperCase()} · HOUSE · {houseName.toUpperCase()}</span>
      <BacRoad bac={bac} />
      {bac.step !== 'bet' && (
        <div className="bac-hands">
          {hand('PLAYER', bac.player, bac.playerTotal, 'player')}
          {hand('BANKER', bac.banker, bac.bankerTotal, 'banker')}
        </div>
      )}
      {bac.winner && (
        <div className={`bac-verdict ${bac.winner}`}>
          {bac.winner === 'tie' ? 'Tie' : `${bac.winner === 'player' ? 'Player' : 'Banker'} wins`}{bac.natural ? ' · Natural' : ''}
        </div>
      )}
    </div>
  );
}

/** The bead road: one dot per coup, filled column by column, 6 rows high. Red Banker, blue Player, green Tie. */
function BacRoad({ bac }: { bac: BacView }) {
  if (!bac.road.length) return null;
  const cells = bac.road.slice(-14);
  return (
    <div className="bac-road" aria-label="Recent results">
      {cells.map((c, i) => (
        <span key={i} className={`bead ${c.w}`} title={`${c.w === 'P' ? 'Player' : c.w === 'B' ? 'Banker' : 'Tie'} ${c.n}`}>
          {c.n}
          {c.pp && <i className="pp" />}
          {c.bp && <i className="bp" />}
        </span>
      ))}
    </div>
  );
}

/** Drag the cover up to peel your cards open, then turn them for the table. */
function Squeeze({ cards, label, send }: { cards: Card[]; label: string; send: (m: ClientMsg) => void }) {
  const [peel, setPeel] = useState(0);
  const start = useRef<number | null>(null);
  const w = Math.min(110, Math.floor((Math.min(window.innerWidth, 520) - 60) / 2));
  const move = (clientY: number) => {
    if (start.current === null) return;
    setPeel(Math.max(0, Math.min(1, (start.current - clientY) / (w * 1.2))));
  };
  return (
    <div className="bac-squeeze">
      <div className="my-hand-name">You're squeezing the {label} hand: drag up to peel</div>
      <div className="bac-squeeze-cards"
        onPointerDown={e => { start.current = e.clientY + peel * w * 1.2; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
        onPointerMove={e => move(e.clientY)}
        onPointerUp={() => { start.current = null; }}>
        {cards.map((c, i) => (
          <div key={i} className="peel" style={{ width: w, height: w * 1.4 }}>
            <CardView card={c} width={w} />
            <div className="peel-cover" style={{ height: `${(1 - peel) * 100}%` }}><CardView card={null} width={w} /></div>
          </div>
        ))}
      </div>
      <button className="btn primary" onClick={() => send({ t: 'bac_open' })}>{peel > 0.9 ? 'Show the table' : 'Flip them over'}</button>
    </div>
  );
}

/** Your bets and results under the table, or what the house made. */
export function BacMine({ bac, you, send }: { bac: BacView; you: string; send: (m: ClientMsg) => void }) {
  if (bac.myCards.player.length) return <Squeeze cards={bac.myCards.player} label="Player" send={send} />;
  if (bac.myCards.banker.length) return <Squeeze cards={bac.myCards.banker} label="Banker" send={send} />;
  if (bac.bankerId === you) {
    return (
      <div className="bj-mine">
        <div className="my-hand-name">You're the house this round</div>
        {bac.bankNet !== undefined && <div className={`bj-net-big ${bac.bankNet >= 0 ? 'up' : 'down'}`}>{signed(bac.bankNet)}</div>}
      </div>
    );
  }
  const y = bac.seats.find(z => z.id === you);
  if (!y) return <div className="bj-mine"><div className="my-hand-name">Not enough chips for this round</div></div>;
  const spots = Object.entries(y.bets) as [BacSpot, number][];
  if (y.placed && !spots.length) return <div className="bj-mine"><div className="my-hand-name">Sitting this one out</div></div>;
  if (!y.placed) return <div className="bj-mine"><div className="my-hand-name">Place your bets</div></div>;
  return (
    <div className="bj-mine">
      <div className="bj-sides">
        {spots.map(([spot, amt]) => {
          const r = y.results?.find(z => z.spot === spot);
          return (
            <span key={spot} className={`bj-side ${r ? (r.win > 0 ? 'up' : r.win < 0 ? 'down' : '') : ''}`}>
              {spotName(spot)} {fmt(amt)}{r ? `: ${r.win > 0 ? `+${fmt(r.win)}` : r.win < 0 ? 'lost' : 'push'}` : ''}
            </span>
          );
        })}
      </div>
      {y.net !== undefined && <div className={`bj-net-big ${y.net >= 0 ? 'up' : 'down'}`}>{signed(y.net)}</div>}
    </div>
  );
}

export function BacBanner({ bac, seats, you }: { bac: BacView; seats: SeatView[]; you: string }) {
  const name = (id: string) => (id === you ? 'You' : seats.find(x => x.id === id)?.name ?? '?');
  const rows = bac.seats.filter(y => y.net !== undefined && Object.keys(y.bets).length).map(y => [y.id, y.net!] as const);
  return (
    <div className="table-banner win bj-banner">
      {[...rows, [bac.bankerId, bac.bankNet ?? 0] as const].map(([id, net]) => (
        <span key={id} className={net > 0 ? 'up' : net < 0 ? 'down' : ''}>
          {name(id)}{id === bac.bankerId ? ' (house)' : ''} {signed(net)}
        </span>
      ))}
    </div>
  );
}

/** The betting layout: pick a chip size, tap spots to stack chips, then confirm. */
export function BacActions({ s, bac, me, send }: { s: TableView; bac: BacView; me?: SeatView; send: (m: ClientMsg) => void }) {
  const y = bac.seats.find(z => z.id === s.you);
  const chips = me?.chips ?? 0;
  const [chip, setChip] = useState(bac.min);
  const [bets, setBets] = useState<Partial<Record<BacSpot, number>>>({});
  useEffect(() => { setBets({}); setChip(bac.min); }, [s.handNo, bac.min]);
  const status = (text: string) => <div className="actions"><div className="status">{text}</div></div>;
  const nameOf = (id: string) => s.seats.find(x => x.id === id)?.name ?? '?';

  if (me && chips === 0 && !(y && y.placed && bac.step !== 'done')) {
    return <div className="actions"><button className="btn primary" onClick={() => send({ t: 'rebuy' })}>Rebuy {fmt(s.startingChips)}</button></div>;
  }

  if (bac.step === 'bet' && y && !y.placed) {
    const open = openSpots(bac.rules);
    const total = Object.values(bets).reduce((t, v) => t + (v ?? 0), 0);
    const sizes = [...new Set([bac.min, bac.min * 2, bac.min * 5, bac.min * 10, bac.max].filter(v => v <= bac.max))];
    const add = (spot: BacSpot) => setBets(b => {
      const next = Math.min(bac.max, (b[spot] ?? 0) + chip);
      if (total - (b[spot] ?? 0) + next > chips) return b;
      return { ...b, [spot]: next };
    });
    const main = open.filter(x => x === 'player' || x === 'tie' || x === 'banker');
    const sides = open.filter(x => !(main as BacSpot[]).includes(x));
    const spotBtn = (id: BacSpot, big: boolean) => {
      const info = BAC_SPOTS.find(x => x.id === id)!;
      return (
        <button key={id} className={`bac-spot ${id} ${big ? 'big' : ''} ${bets[id] ? 'on' : ''}`} onClick={() => add(id)}>
          <strong>{info.name}</strong>
          <small>{info.pays}</small>
          {bets[id] ? <span className="bac-chip">{fmt(bets[id]!)}</span> : null}
        </button>
      );
    };
    return (
      <div className="actions raise-panel bac-board">
        <div className="row quick">
          {sizes.map(v => <button key={v} className={`chip-btn ${chip === v ? 'on' : ''}`} onClick={() => setChip(v)}>{fmt(v)}</button>)}
        </div>
        <div className="bac-main">{main.map(id => spotBtn(id, true))}</div>
        {sides.length > 0 && <div className="bac-sides">{sides.map(id => spotBtn(id, false))}</div>}
        <div className="row">
          <button className="btn" onClick={() => (total ? setBets({}) : send({ t: 'bac_bet', bets: {} }))}>{total ? 'Clear' : 'Sit out'}</button>
          <button className="btn primary" style={{ flex: 2 }} disabled={!total} onClick={() => send({ t: 'bac_bet', bets })}>
            {total ? `Bet ${fmt(total)}` : 'Tap a spot to bet'}
          </button>
        </div>
      </div>
    );
  }

  if (bac.step === 'draw' && bac.decider === s.you) {
    return (
      <div className="actions">
        <div className="status">Player has 5. Your call: draw a third card or stand?</div>
        <div className="row">
          <button className="btn call" onClick={() => send({ t: 'bac_draw', draw: true })}>Draw</button>
          <button className="btn fold" onClick={() => send({ t: 'bac_draw', draw: false })}>Stand</button>
        </div>
      </div>
    );
  }

  if (bac.step === 'bet') {
    const waiting = bac.seats.filter(z => !z.placed).map(z => nameOf(z.id));
    return status(waiting.length ? `Waiting for bets: ${waiting.join(', ')}…` : 'Dealing…');
  }
  if (bac.step === 'squeeze') {
    const who = [bac.squeeze.player && !bac.squeeze.playerOpen && nameOf(bac.squeeze.player), bac.squeeze.banker && !bac.squeeze.bankerOpen && nameOf(bac.squeeze.banker)].filter(Boolean);
    return status(who.length ? `${[...new Set(who)].join(' and ')} squeezing…` : 'Turning the cards…');
  }
  if (bac.step === 'draw') return status(`${nameOf(bac.decider ?? '')} is deciding on 5…`);
  if (bac.step === 'deal') return status('Drawing…');
  return status(s.log[s.log.length - 1] ?? '');
}
