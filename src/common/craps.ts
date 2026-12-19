// Craps client helpers shared by the web and phone screens: sounds, bet state, labels, results.
import { useEffect, useRef, useState } from 'react';
import { HOUSE_ID, HOUSE_NAME, fmt } from '../../shared/types';
import type { ClientMsg, CrapsKey, CrapsRoll, CrapsView, RoundEvent, SeatView, TableView } from '../../shared/types';
import { sfx } from '../sound';
import { useReducedMotion } from '../ui/motion';
import type { ResultRow } from '../ui/ResultsGrid';
import { chipSizes } from './chips';

/** Rattles while the dice tumble, a click as each one lands. */
export function useCrapsSounds(c: CrapsView | null, you: string) {
  const prev = useRef<CrapsView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = c;
    if (!c || !before) return;
    if (c.step === 'rolling' && before.step !== 'rolling') { sfx.chip(2); sfx.flip(4); }
    if (c.firstDie !== null && before.firstDie === null) sfx.chip(2);
    if (c.rollNo !== before.rollNo || (before.step === 'rolling' && c.step !== 'rolling')) {
      const mine = c.lastWins.filter(w => w.id === you).reduce((t, w) => t + w.win, 0);
      if (mine > 0) setTimeout(() => sfx.win(), 200);
    }
    if (c.step === 'bet' && c.shooterId === you && before.step !== 'bet') sfx.turn();
  }, [c]);
}

// ---------- labels ----------

export const PLACE_PAY: Record<number, string> = { 4: '9:5', 5: '7:5', 6: '7:6', 8: '7:6', 9: '7:5', 10: '9:5' };
export const ODDS_PAY: Record<number, string> = { 4: '2:1', 5: '3:2', 6: '6:5', 8: '6:5', 9: '3:2', 10: '2:1' };
export const LAY_PAY: Record<number, string> = { 4: '1:2', 5: '2:3', 6: '5:6', 8: '5:6', 9: '2:3', 10: '1:2' };
export const HARD_WAYS: [CrapsKey, string, string][] = [
  ['hard4', 'Hard 4', '7:1'], ['hard6', 'Hard 6', '9:1'], ['hard8', 'Hard 8', '9:1'], ['hard10', 'Hard 10', '7:1'],
];
export const ONE_ROLL: [CrapsKey, string, string][] = [
  ['any7', 'Any 7', '4:1'], ['anycraps', 'Any craps', '7:1'], ['yo', 'Yo 11', '15:1'], ['horn', 'Horn', '2 3 11 12'],
];
/** Hard ways + one-roll bets (phone "More bets" sheet). */
export const PROPS: [CrapsKey, string, string][] = [...HARD_WAYS, ...ONE_ROLL];

/** The outcome line for a roll. */
export function outcome(r: CrapsRoll): string {
  if (r.point === null) {
    if (r.t === 7 || r.t === 11) return `${r.t}! Pass line wins`;
    if (r.t === 2 || r.t === 3 || r.t === 12) return `Craps ${r.t}. Pass line loses`;
    return `The point is ${r.t}`;
  }
  if (r.t === r.point) return 'Point made! Pass line wins';
  if (r.t === 7) return "Seven out. Don't pass wins";
  return `${r.t}. The point is still ${r.point}`;
}

export interface Who { name: (id: string) => string; full: (id: string) => string; seat: (id: string) => number }

/** Names and seat colours: name() says "You" for you, full() always the real name. */
export function whoOf(s: TableView): Who {
  return {
    name: id => (id === s.you ? 'You' : id === HOUSE_ID ? HOUSE_NAME : s.seats.find(x => x.id === id)?.name ?? '?'),
    full: id => (id === HOUSE_ID ? HOUSE_NAME : s.seats.find(x => x.id === id)?.name ?? '?'),
    seat: id => Math.max(0, s.seats.findIndex(x => x.id === id)),
  };
}

/** "You're the house", "Priya is the house", or "No dealer" when the table itself is. */
export const houseLabel = (c: CrapsView, you: string, who: Who) =>
  c.bankerId === HOUSE_ID ? 'No dealer' : c.bankerId === you ? "You're the house" : `${who.full(c.bankerId)} is the house`;

/** One line of the "At the table" feed. */
export function feedLine(e: RoundEvent, who: Who): string {
  const n = who.name(e.who);
  if (e.kind === 'roll') return `${n} rolled ${e.note ?? ''}`;
  if (e.kind === 'takedown') return `${n} took down ${e.note ?? ''}${e.amount ? ` ${fmt(e.amount)}` : ''}`;
  if (e.kind === 'bet') return `${n} · ${e.note ?? 'bet'}${e.amount ? ` ${fmt(e.amount)}` : ''}`;
  return `${n} ${e.kind}`;
}

// ---------- dice ----------

const rnd = () => 1 + Math.floor(Math.random() * 6);

/**
 * Dice faces to draw. While the server says "rolling" each die tumbles through random faces
 * (unless reduced motion) until it lands: the first one, a wait, then the second. Idle shows 5 and 2.
 * `down` says which dice have landed.
 */
export function useDiceFaces(c: CrapsView): { faces: [number, number]; down: [boolean, boolean]; rolling: boolean; idle: boolean; reduced: boolean } {
  const reduced = useReducedMotion();
  const rolling = c.step === 'rolling';
  const [faces, setFaces] = useState<[number, number]>([rnd(), rnd()]);
  useEffect(() => {
    if (!rolling || reduced) return;
    const id = setInterval(() => setFaces([rnd(), rnd()]), 100);
    return () => clearInterval(id);
  }, [rolling, reduced]);
  if (rolling) return { faces: [c.firstDie ?? faces[0], faces[1]], down: [c.firstDie !== null, false], rolling, idle: false, reduced };
  if (!c.dice) return { faces: [5, 2], down: [true, true], rolling, idle: true, reduced };
  return { faces: c.dice, down: [true, true], rolling, idle: false, reduced };
}

// ---------- the table state both screens use ----------

/** Bets, chips, Take down, what's open, who's rolling and this roll's results. */
export function useCrapsTable(s: TableView, c: CrapsView, me: SeatView | undefined, send: (m: ClientMsg) => void) {
  const you = s.you;
  const who = whoOf(s);
  const y = c.seats.find(z => z.id === you);
  const amHouse = c.bankerId === you;
  const amShooter = c.shooterId === you;
  const chips = me?.chips ?? 0;
  const sizes = chipSizes(c.min, c.max, chips);
  const [chip, setChip] = useState(c.min);
  const [down, setDown] = useState(false);
  const sizeKey = sizes.join(',');
  useEffect(() => { if (sizes.length && !sizes.includes(chip)) setChip(sizes[0]); }, [sizeKey]);
  const betting = c.step === 'bet';
  const done = c.step === 'done';
  const canRoll = amShooter && betting;
  const bets = y?.bets ?? {};
  const point = c.point;

  const tap = (key: CrapsKey) => {
    if (!y || !betting) return;
    if (down) { if (bets[key]) send({ t: 'craps_remove', key }); return; }
    send({ t: 'craps_bet', key, amount: chip });
  };
  /** Is this spot open for you right now (in Take down mode: do you have chips on it)? */
  const open = (key: CrapsKey) => {
    if (!y || !betting) return false;
    if (down) return !!bets[key];
    if ((key === 'pass' || key === 'dontpass') && point !== null) return false;
    if ((key === 'come' || key === 'dontcome') && point === null) return false;
    if (key === 'passodds') return point !== null && !!bets.pass;
    if (key === 'dontodds') return point !== null && !!bets.dontpass;
    if (key.startsWith('comeodds')) return !!bets[`come${key.slice(8)}`];
    if (key.startsWith('dcodds')) return !!bets[`dc${key.slice(6)}`];
    return true;
  };

  const last: CrapsRoll | undefined = c.history[c.history.length - 1];
  const shooterName = who.name(c.shooterId);
  const rolledLine = c.step === 'rolling'
    ? c.firstDie !== null ? `${c.firstDie} and…` : `${shooterName} ${amShooter ? 'are' : 'is'} rolling…`
    : last && c.rollNo > 0 ? `${shooterName} rolled ${last.t}` : `${shooterName} ${amShooter ? 'have' : 'has'} the dice`;
  const outcomeLine = c.step !== 'rolling' && last && c.rollNo > 0 ? outcome(last) : null;
  const statusLine = done ? `${c.ended ?? 'Round over'} · next game soon`
    : amShooter ? (betting ? 'Your roll' : 'Rolling…')
    : `${shooterName} ${c.step === 'rolling' ? 'is rolling' : 'has the dice'}`;

  // "This roll": what each seat won or lost on the last roll, the house last. After the
  // round ends it shows the whole round instead.
  const rows: ResultRow[] = [];
  if (done || (c.rollNo > 0 && c.step !== 'rolling')) {
    for (const z of c.seats) {
      const hit = c.lastWins.filter(w => w.id === z.id);
      if (!done && !hit.length) continue;
      rows.push({ id: z.id, name: who.name(z.id), seat: who.seat(z.id), net: done ? z.net : hit.reduce((t, w) => t + w.win, 0) });
    }
    if (rows.length || done) {
      const houseNet = done ? c.bankNet : -rows.reduce((t, r) => t + r.net, 0);
      rows.push({ id: c.bankerId, name: who.name(c.bankerId), seat: who.seat(c.bankerId), net: houseNet, house: true });
    }
  }
  const roll = () => send({ t: 'craps_roll' });
  const canStop = betting && point === null && c.stopIds.includes(you);
  const stop = () => send({ t: 'craps_stop' });

  return {
    you, who, y, amHouse, amShooter, sizes, chip, setChip, down, setDown, betting, done, canRoll, bets, point,
    tap, open, last, shooterName, rolledLine, outcomeLine, statusLine, rows, roll, canStop, stop,
  };
}
