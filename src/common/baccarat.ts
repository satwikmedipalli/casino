// Baccarat client helpers shared by the web and phone screens: spots, betting state, banner text, sounds.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BAC_SPOTS, BAC_VARIANTS, HOUSE_ID, HOUSE_NAME, fmt } from '../../shared/types';
import type { BacFocus, BacRules, BacSeatView, BacSpot, BacView, Card, ClientMsg, RoundEvent, TableView } from '../../shared/types';
import { chipSizes } from './chips';
import { useReducedMotion } from '../ui/motion';
import { SLOW_TURN_MS, TURN_MS } from '../ui/PeelCard';
import { sfx } from '../sound';

export const spotInfo = (id: BacSpot) => BAC_SPOTS.find(x => x.id === id)!;
export const MAIN_SPOTS: BacSpot[] = ['player', 'tie', 'banker'];
export const ROAD_ROWS = 6;

/** Spots open under these rules (Chemin de Fer: Player only; EZ adds Dragon 7 / Panda 8). */
export function openSpots(r: BacRules): BacSpot[] {
  return BAC_SPOTS.filter(x => {
    if (x.ez) return r.variant === 'ez';
    if (x.group) return r.sides[x.group];
    if (r.variant === 'chemmy') return x.id === 'player';
    return true;
  }).map(x => x.id);
}

/** Baccarat points of a hand, for the squeezer's own screen. */
export function points(cards: Card[]) {
  return cards.reduce((t, c) => t + (c[0] === 'A' ? 1 : 'TJQK'.includes(c[0]) ? 0 : Number(c[0])), 0) % 10;
}

const stakeOf = (y: BacSeatView) => Object.values(y.bets).reduce((t, v) => t + (v ?? 0), 0);
export { stakeOf as bacStake };

/** "Player · third card" for the card in the middle. */
export const focusName = (f: Pick<BacFocus, 'side' | 'i'>) => `${f.side === 'player' ? 'Player' : 'Banker'} · ${['first', 'second', 'third'][f.i]} card`;

/** A card someone else opens turns slowly from the second one on: those decide the hand. */
export const isSlowTurn = (f: BacFocus) => f.i > 0;

/** False while the card just opened is still turning over in the middle, so its hand and total don't give it away first. */
function useLanded(f: BacFocus | null, you: string, coup: number) {
  const reduced = useReducedMotion();
  const key = f?.open ? `${coup} ${f.side} ${f.i}` : '';
  const [landed, setLanded] = useState(key); // joined or reloaded with it already open: nothing to wait for
  useEffect(() => {
    if (!f || !key || key === landed) return;
    const t = setTimeout(() => setLanded(key), f.by !== you && isSlowTurn(f) ? SLOW_TURN_MS : TURN_MS);
    return () => clearTimeout(t);
  }, [key]);
  return !key || key === landed || reduced;
}

/** Card sounds as cards land, chips as they go down, and a chime when you win. */
export function useBaccaratSounds(bac: BacView | null, you: string) {
  const prev = useRef<BacView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bac;
    if (!bac || !before) return;
    const down = (v: BacView) => v.player.length + v.banker.length;
    const open = (v: BacView) => v.player.filter(Boolean).length + v.banker.filter(Boolean).length;
    if (down(bac) > down(before)) sfx.card();
    // A card you turned yourself already made its sound under your finger.
    if (open(bac) > open(before) && !before.myCard) sfx.flip(1);
    const staked = (v: BacView) => v.seats.reduce((t, y) => t + stakeOf(y), 0);
    if (bac.step === 'bet' && staked(bac) > staked(before)) sfx.chip(2);
    if (bac.step === 'done' && before.step !== 'done') {
      const mine = bac.bankerId === you ? bac.bankNet : bac.seats.find(y => y.id === you)?.net;
      if ((mine ?? 0) > 0) setTimeout(() => sfx.win(), 400);
    }
  }, [bac]);
}

/** Everything both screens derive from the state: names, your seat, spots, squeeze sides, chips, betting actions. */
export function useBaccarat(s: TableView, send: (m: ClientMsg) => void) {
  const bac = s.bac!;
  const me = s.seats.find(x => x.id === s.you);
  const seatNo = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => (id === HOUSE_ID ? HOUSE_NAME : s.seats.find(x => x.id === id)?.name ?? '?');
  const youOr = (id: string) => (id === s.you ? 'You' : nameOf(id));
  const variant = BAC_VARIANTS.find(v => v.id === bac.rules.variant)!;
  const mySeat = bac.seats.find(y => y.id === s.you);
  const amHouse = bac.bankerId === s.you;
  const betting = bac.step === 'bet' && !!mySeat && !mySeat.placed;
  const open = openSpots(bac.rules);
  const mainSpots = MAIN_SPOTS.filter(x => open.includes(x));
  const sideSpots = open.filter(x => !MAIN_SPOTS.includes(x));
  const sizes = chipSizes(bac.min, bac.max, me?.chips ?? 0);
  const [chip, setChip] = useState(bac.min);
  const [taps, setTaps] = useState<BacSpot[]>([]);
  useEffect(() => { setTaps([]); }, [s.handNo]);
  const chipNow = sizes.includes(chip) ? chip : sizes[0] ?? 0;
  const myBets = mySeat?.bets ?? {};
  const myStake = mySeat ? stakeOf(mySeat) : 0;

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
  const done = () => send({ t: 'bac_done' });

  /** The card being squeezed right now, and whether that is you. */
  const peeling = bac.step === 'squeeze' ? bac.focus : null;
  const myPeel = !!peeling && peeling.by === s.you;
  const landed = useLanded(bac.focus, s.you, s.handNo);
  /** This slot's card is in the middle of the table, still face down or turning. */
  const inMiddle = (side: 'player' | 'banker', i: number) => bac.focus?.side === side && bac.focus.i === i && (!bac.focus.open || !landed);
  /** The hand's points, counting a card only once it has finished turning. */
  const totalOf = (side: 'player' | 'banker') => {
    const seen = bac[side].filter((c, i): c is Card => !!c && !inMiddle(side, i));
    return seen.length ? points(seen) : null;
  };
  const deciding = bac.step === 'draw' && bac.decider === s.you;

  /** Win / miss marking of a spot once the coup is settled. */
  const spotResult = (spot: BacSpot) => {
    if (bac.step !== 'done') return '';
    const r = mySeat?.results?.find(x => x.spot === spot);
    if (r) return r.win > 0 ? 'hit' : r.win < 0 ? 'miss' : '';
    if (spot === bac.winner) return 'hit';
    if (MAIN_SPOTS.includes(spot) && bac.winner && !(bac.winner === 'tie' && spot !== 'tie')) return 'miss';
    return '';
  };
  const onTable = bac.seats.reduce((t, y) => t + stakeOf(y), 0);

  return {
    bac, me, seatNo, nameOf, youOr, variant, mySeat, amHouse, betting, mainSpots, sideSpots, sizes, chipNow, setChip,
    myBets, myStake, add, undo, done, peeling, myPeel, inMiddle, landed, totalOf, deciding, spotResult, onTable,
    houseName: nameOf(bac.bankerId),
  };
}
export type Bac = ReturnType<typeof useBaccarat>;

/** "Classic · Priya is the house · no commission" (variant left out for Classic). */
export function bacSubtitle(b: Bac) {
  return `${b.variant.name === 'Classic' ? '' : `${b.variant.name} · `}${b.bac.bankerId === HOUSE_ID ? 'No dealer' : `${b.amHouse ? "You're" : `${b.houseName} is`} the house`} · no commission`;
}

/** What the turn banner says right now. kind 'result' = the coup is settled (coloured by the winner). */
export type BacBanner =
  | { kind: 'result'; winner: 'player' | 'banker' | 'tie'; sub: string; line: string }
  | { kind: 'turn'; mine: boolean; title: string; detail: string; timed: boolean; extend: boolean };

export function bacBanner(s: TableView, b: Bac): BacBanner {
  const { bac, nameOf, youOr, variant } = b;
  if (bac.step === 'done' && bac.winner) {
    const p = bac.playerTotal ?? 0;
    const k = bac.bankerTotal ?? 0;
    const pts = bac.winner === 'banker' ? k : p;
    const squeezed = [bac.squeeze.player, bac.squeeze.banker].filter(Boolean) as string[];
    const sub = squeezed.includes(s.you)
      ? `you squeezed the ${bac.squeeze.player === s.you && bac.squeeze.banker === s.you ? 'Player and Banker' : bac.squeeze.player === s.you ? 'Player' : 'Banker'} cards`
      : squeezed.length ? `${nameOf(squeezed[0])} squeezed` : variant.name;
    const line = bac.winner === 'tie' ? `Tie at ${p}` : `${bac.winner === 'player' ? 'Player' : 'Banker'} wins ${bac.natural ? `with a natural ${pts}` : `${pts} to ${bac.winner === 'player' ? k : p}`}`;
    return { kind: 'result', winner: bac.winner, sub: `Coup ${bac.coupNo} · ${sub}`, line };
  }
  if (bac.step === 'bet') {
    const waiting = bac.seats.filter(y => !y.placed).map(y => youOr(y.id));
    return b.betting
      ? { kind: 'turn', mine: true, title: `Coup ${bac.coupNo} · place your bets`, detail: `${fmt(bac.min)} to ${fmt(bac.max)} a spot · tap a spot, then Done`, timed: true, extend: true }
      : { kind: 'turn', mine: false, title: `Coup ${bac.coupNo} · bets open`, detail: waiting.length ? `Waiting for ${waiting.join(', ')}` : 'Dealing…', timed: true, extend: false };
  }
  const f = bac.focus;
  if (bac.step === 'squeeze' && f?.by) {
    return b.myPeel
      ? { kind: 'turn', mine: true, title: 'Your squeeze', detail: `${focusName(f)} · swipe to open`, timed: true, extend: true }
      : { kind: 'turn', mine: false, title: `${nameOf(f.by)} is squeezing`, detail: focusName(f), timed: true, extend: false };
  }
  if (bac.step === 'draw' && bac.decider) {
    return bac.decider === s.you
      ? { kind: 'turn', mine: true, title: 'Player has 5 · your call', detail: 'Draw a third card, or stand?', timed: true, extend: true }
      : { kind: 'turn', mine: false, title: `${nameOf(bac.decider)} is deciding…`, detail: 'Player has 5: draw or stand', timed: true, extend: false };
  }
  const has = (side: 'player' | 'banker') => `${side === 'player' ? 'Player' : 'Banker'} has ${b.totalOf(side)}`;
  const detail = !f ? 'Dealing…' : f.open && b.landed ? has(f.side) : `Turning ${focusName(f)}`;
  return { kind: 'turn', mine: false, title: `Coup ${bac.coupNo}`, detail, timed: false, extend: false };
}

/** One line of the Play by play feed. */
export function bacEventText(e: RoundEvent, who: string, house: boolean) {
  const spot = e.note && BAC_SPOTS.some(x => x.id === e.note) ? spotInfo(e.note as BacSpot).name : '';
  switch (e.kind) {
    case 'bet': return `${who} ${who === 'You' ? 'put' : 'puts'} ${fmt(e.amount ?? 0)} on ${spot}`;
    case 'takedown': return `${who} ${who === 'You' ? 'take' : 'takes'} ${fmt(e.amount ?? 0)} off ${spot}`;
    case 'done': return e.amount ? `${who} ${who === 'You' ? 'are' : 'is'} in for ${fmt(e.amount)}` : `${who} ${who === 'You' ? 'sit' : 'sits'} this one out`;
    case 'squeeze': return `${who} ${who === 'You' ? 'squeeze' : 'squeezes'} the ${e.note === 'banker' ? 'Banker' : 'Player'} cards`;
    case 'reveal': {
      const [side, third] = (e.note ?? 'player').split(' ');
      return `${who} ${who === 'You' ? 'turn' : 'turns'} the ${side === 'banker' ? 'Banker' : 'Player'} ${third ? 'third card' : 'cards'} over`;
    }
    case 'draw': return house || e.note === 'banker' ? 'Banker draws' : `${who} ${who === 'You' ? 'draw' : 'draws'} on 5`;
    case 'stand': return `${who} ${who === 'You' ? 'stand' : 'stands'} on 5`;
    default: return `${who} ${e.kind}`;
  }
}

/** Live content-box size of an element (for sizing cards / beads from the space they get). */
export function useBox<T extends HTMLElement>() {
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

/**
 * Side spots laid out in `rows` even rows that fill the width (7 spots in 2 rows = 4 + 3, each row full).
 * Returns the grid column count and each spot's column span.
 */
export function sideGrid(n: number, rows: number) {
  const first = Math.ceil(n / rows);
  const second = n - first * (rows - 1);
  const cols = rows === 1 || second === first ? first : first * second;
  return { cols, span: (i: number) => (i < first * (rows - 1) ? cols / first : cols / second) };
}

/** Who has chips on a spot, yours first: up to `max` shown as chip tags, the rest folded into "+N". */
export function spotBettors(bac: BacView, spot: BacSpot, you: string, max = 2) {
  const all = bac.seats.filter(y => y.bets[spot]).sort((a, c) => Number(c.id === you) - Number(a.id === you));
  return { shown: all.slice(0, max), rest: all.slice(max) };
}
