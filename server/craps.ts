import { randomInt } from 'node:crypto';
import type { CrapsKey, CrapsRoll, CrapsView, CrapsWin, RoundEvent } from '../shared/types';
import { CRAPS_POINTS, HOUSE_ID, crapsName, fmt } from '../shared/types';
import type { Host } from './baccarat';
import type { RoundFacts } from './session';
import { shooterStreak } from './session';
import { GameError } from './errors';

// ---------- payouts ----------

const isPoint = (t: number) => (CRAPS_POINTS as number[]).includes(t);

/** True odds on a pass / come odds bet: 4/10 2:1, 5/9 3:2, 6/8 6:5. */
export function trueOdds(n: number, stake: number) {
  if (n === 4 || n === 10) return stake * 2;
  if (n === 5 || n === 9) return Math.floor((stake * 3) / 2);
  return Math.floor((stake * 6) / 5);
}
/** Lay odds on a don't bet: 4/10 1:2, 5/9 2:3, 6/8 5:6. */
export function layOdds(n: number, stake: number) {
  if (n === 4 || n === 10) return Math.floor(stake / 2);
  if (n === 5 || n === 9) return Math.floor((stake * 2) / 3);
  return Math.floor((stake * 5) / 6);
}
/** Place bets: 4/10 9:5, 5/9 7:5, 6/8 7:6. */
export function placePay(n: number, stake: number) {
  if (n === 4 || n === 10) return Math.floor((stake * 9) / 5);
  if (n === 5 || n === 9) return Math.floor((stake * 7) / 5);
  return Math.floor((stake * 7) / 6);
}
/** Max odds behind a flat bet: 3x on 4/10, 4x on 5/9, 5x on 6/8 (don't side: 6x). */
export const oddsCap = (n: number, flat: number, dont: boolean) => flat * (dont ? 6 : n === 4 || n === 10 ? 3 : n === 5 || n === 9 ? 4 : 5);

/** What one bet does on a roll. `stays` = the bet is still on the table afterwards. */
export interface Outcome { win: number; back: boolean; stays: boolean; moveTo?: CrapsKey }

/**
 * Settle one bet. win > 0: profit paid; win < 0: stake lost; 0 with back: stake returned.
 * Place bets, hardways and come odds are off on the come-out (point === null).
 */
export function resolve(key: CrapsKey, stake: number, d: [number, number], point: number | null): Outcome {
  const t = d[0] + d[1];
  const hard = d[0] === d[1];
  const lose: Outcome = { win: -stake, back: false, stays: false };
  const stay: Outcome = { win: 0, back: false, stays: true };
  const pay = (win: number): Outcome => ({ win, back: true, stays: false });
  const num = Number(key.replace(/\D/g, ''));
  switch (key) {
    case 'pass':
      if (point === null) return t === 7 || t === 11 ? pay(stake) : t === 2 || t === 3 || t === 12 ? lose : stay;
      return t === point ? pay(stake) : t === 7 ? lose : stay;
    case 'dontpass':
      if (point === null) return t === 2 || t === 3 ? pay(stake) : t === 7 || t === 11 ? lose : stay;
      return t === 7 ? pay(stake) : t === point ? lose : stay;
    case 'passodds':
      if (point === null) return { win: 0, back: true, stays: false };
      return t === point ? pay(trueOdds(point, stake)) : t === 7 ? lose : stay;
    case 'dontodds':
      if (point === null) return { win: 0, back: true, stays: false };
      return t === 7 ? pay(layOdds(point, stake)) : t === point ? lose : stay;
    case 'come':
      if (t === 7 || t === 11) return pay(stake);
      if (t === 2 || t === 3 || t === 12) return lose;
      return { win: 0, back: false, stays: false, moveTo: `come${t}` };
    case 'dontcome':
      if (t === 2 || t === 3) return pay(stake);
      if (t === 7 || t === 11) return lose;
      if (t === 12) return stay;
      return { win: 0, back: false, stays: false, moveTo: `dc${t}` };
    case 'field':
      if (t === 2) return pay(stake * 2);
      if (t === 12) return pay(stake * 3);
      return [3, 4, 9, 10, 11].includes(t) ? pay(stake) : lose;
    case 'any7':
      return t === 7 ? pay(stake * 4) : lose;
    case 'anycraps':
      return t === 2 || t === 3 || t === 12 ? pay(stake * 7) : lose;
    case 'yo':
      return t === 11 ? pay(stake * 15) : lose;
    case 'horn':
      if (t === 2 || t === 12) return pay(Math.floor((stake * 27) / 4));
      if (t === 3 || t === 11) return pay(stake * 3);
      return lose;
  }
  if (key.startsWith('place')) {
    if (point === null) return stay;
    if (t === num) return { win: placePay(num, stake), back: false, stays: true };
    return t === 7 ? lose : stay;
  }
  if (key.startsWith('hard')) {
    if (point === null) return stay;
    if (t === num) return hard ? { win: stake * (num === 4 || num === 10 ? 7 : 9), back: false, stays: true } : lose;
    return t === 7 ? lose : stay;
  }
  if (key.startsWith('comeodds')) {
    // Come odds are off on the come-out: a 7 or the number just returns them.
    if (point === null) return t === num || t === 7 ? { win: 0, back: true, stays: false } : stay;
    return t === num ? pay(trueOdds(num, stake)) : t === 7 ? lose : stay;
  }
  if (key.startsWith('come')) return t === num ? pay(stake) : t === 7 ? lose : stay;
  if (key.startsWith('dcodds')) return t === 7 ? pay(layOdds(num, stake)) : t === num ? lose : stay;
  if (key.startsWith('dc')) return t === 7 ? pay(stake) : t === num ? lose : stay;
  return stay;
}

const ONE_ROLL = new Set(['field', 'any7', 'anycraps', 'yo', 'horn']);
export const CRAPS_KEYS: CrapsKey[] = [
  'pass', 'dontpass', 'passodds', 'dontodds', 'come', 'dontcome', ...ONE_ROLL,
  ...CRAPS_POINTS.map(n => `place${n}`), ...[4, 6, 8, 10].map(n => `hard${n}`),
  ...CRAPS_POINTS.flatMap(n => [`comeodds${n}`, `dcodds${n}`]),
];

/** Keys a player can bet on, and keys a bet can sit on (come / don't come bets travel to their number). */
const BET_KEYS = new Set<string>(CRAPS_KEYS);
const HELD_KEYS = new Set<string>([...CRAPS_KEYS, ...CRAPS_POINTS.flatMap(n => [`come${n}`, `dc${n}`])]);
/** Client-sent names are checked against these lists, never looked up on a plain object first. */
const isKey = (set: Set<string>, key: unknown): key is CrapsKey => typeof key === 'string' && set.has(key);
/** A seat's chips on a bet; own keys only, so "__proto__" / "toString" never read the prototype. */
const held = (bets: Record<CrapsKey, number>, key: CrapsKey) => (Object.hasOwn(bets, key) ? bets[key] : 0);

/** Bet / take-down messages per player: at most RATE_MAX in any RATE_MS window (bots are exempt). */
const RATE_MAX = 8;
const RATE_MS = 2_000;

// ---------- the round: one pass-line decision (come-out natural / craps, or point made / seven-out) ----------

interface Seat { id: string; bets: Record<CrapsKey, number>; net: number }

/** The dice land one at a time, so each screen sees the first before the second. */
const FIRST_DIE_MS = 1_800;
const SECOND_DIE_MS = 1_300;
/** With a point on, the whole round can hang on the second die: the longest wait. */
const SECOND_DIE_POINT_MS = 2_400;
const DONE_MS = 7_000;
const MAX_ROLLS = 60;

export class CrapsRound {
  readonly kind = 'craps';
  step: 'bet' | 'rolling' | 'done' = 'bet';
  seats: Seat[];
  point: number | null = null;
  dice: [number, number] | null = null;
  /** Mid-roll: the first die is down, the second is still tumbling. */
  firstLanded = false;
  rollNo = 0;
  history: CrapsRoll[] = [];
  lastWins: CrapsWin[] = [];
  bankNet = 0;
  ended: string | null = null;
  shooterId: string;
  /** Every roll of this shooter's turn (history only keeps the last 20). */
  rolls: CrapsRoll[] = [];
  /** Tests: the next rolls to use instead of random dice. */
  rig: [number, number][] = [];
  /** The feed still shows the last roll; the next bet, takedown or roll starts a fresh one. */
  private feedStale = false;
  /** Recent bet / take-down times per player, for the rate limit. */
  private recent = new Map<string, number[]>();

  /** The shooter while bets are open (they can roll early); otherwise nobody. */
  turn(): string | null { return this.step === 'bet' ? this.shooterId : null; }

  constructor(
    private host: Host,
    readonly bankerId: string,
    readonly min: number,
    readonly max: number,
    order: string[],
    /** No dealer: whoever picked the game may stop it, like the house would. */
    private pickerId: string | null = null,
  ) {
    this.seats = order.map(id => ({ id, bets: {}, net: 0 }));
    this.shooterId = order[0];
    host.say(`Craps: ${bankerId === HOUSE_ID ? 'no dealer' : `${host.player(bankerId)!.name} is the house`} (bets ${fmt(min)} to ${fmt(max)}), ${host.player(this.shooterId)!.name} shoots`);
    this.openBetting();
  }

  private seat(id: string) {
    const y = this.seats.find(z => z.id === id);
    if (!y) throw new GameError(id === this.bankerId ? "You're the house this round" : "You're not in this round");
    return y;
  }
  private name(id: string) { return this.host.player(id)?.name ?? '?'; }
  private stakeOf(y: Seat) { return Object.values(y.bets).reduce((t, v) => t + v, 0); }

  staked(id: string) { const y = this.seats.find(z => z.id === id); return this.step === 'done' || !y ? 0 : this.stakeOf(y); }
  net(id: string) { return id === this.bankerId ? this.bankNet : this.seats.find(y => y.id === id)?.net; }
  inRound(id: string) { return id === this.bankerId || this.seats.some(y => y.id === id); }
  waiting(id: string) { return this.step === 'bet' && id === this.shooterId; }

  private openBetting() {
    this.step = 'bet';
    const shooter = this.host.player(this.shooterId);
    // A bot shooter waits out the whole window too, so everyone gets the full turn to bet.
    const ms = shooter?.bot || (shooter?.connected && !shooter.leaving) ? this.host.turnMs : 8_000;
    this.host.timed(ms, () => { if (this.step === 'bet') this.roll(this.shooterId); });
    if (this.seats.some(y => this.host.player(y.id)?.bot)) this.host.bot(() => this.botsBet());
  }

  /** Add chips to a bet (or start one). */
  bet(id: string, key: CrapsKey, amount: number) {
    if (this.step !== 'bet') throw new GameError('Wait for the dice to land');
    if (!isKey(BET_KEYS, key)) throw new GameError('Unknown bet');
    const y = this.seat(id);
    const p = this.host.player(id)!;
    this.limit(id);
    const a = Math.floor(Number(amount));
    if (!Number.isFinite(a) || a <= 0) throw new GameError('Bet something');
    const now = held(y.bets, key);
    const total = now + a;
    if (key === 'pass' || key === 'dontpass') {
      if (this.point !== null && !now) throw new GameError('Line bets go down on the come-out roll');
      if (this.point !== null) throw new GameError("You can't add to a line bet once there's a point");
    }
    if ((key === 'come' || key === 'dontcome') && this.point === null) throw new GameError('Come bets open once there is a point (use the Pass line now)');
    // Odds: behind a flat bet, up to the cap.
    let cap = this.max;
    if (key === 'passodds' || key === 'dontodds') {
      const flat = y.bets[key === 'passodds' ? 'pass' : 'dontpass'];
      if (this.point === null || !flat) throw new GameError(`Odds need a ${key === 'passodds' ? 'Pass' : "Don't Pass"} bet and a point`);
      cap = oddsCap(this.point, flat, key === 'dontodds');
    } else if (key.startsWith('comeodds') || key.startsWith('dcodds')) {
      const n = Number(key.replace(/\D/g, ''));
      const flat = y.bets[`${key.startsWith('comeodds') ? 'come' : 'dc'}${n}`];
      if (!flat) throw new GameError('Odds need a come bet sitting on that number');
      cap = oddsCap(n, flat, key.startsWith('dc'));
    } else if (total < this.min) throw new GameError(`Bets from ${fmt(this.min)}`);
    if (total > cap) throw new GameError(`Max here is ${fmt(cap)}`);
    if (a > p.chips) throw new GameError('Not enough chips');
    p.chips -= a;
    y.bets[key] = total;
    this.feed({ who: id, kind: 'bet', amount: a, note: crapsName(key) });
  }

  /** Add a line to the "This round" feed. The feed holds the bets since the last roll, then the roll. */
  private feed(e: RoundEvent) {
    if (this.feedStale) { this.host.clearEvents(); this.feedStale = false; }
    this.host.event(e);
  }

  /** Too many bets or take-downs in a short time: refuse, so nobody floods the feed. */
  private limit(id: string) {
    if (this.host.player(id)?.bot) return;
    const now = Date.now();
    const times = (this.recent.get(id) ?? []).filter(t => now - t < RATE_MS);
    if (times.length >= RATE_MAX) throw new GameError('Easy, one chip at a time');
    times.push(now);
    this.recent.set(id, times);
  }

  /** Take a bet back down where the rules allow it. */
  remove(id: string, key: CrapsKey) {
    if (this.step !== 'bet') throw new GameError('Wait for the dice to land');
    if (!isKey(HELD_KEYS, key)) throw new GameError('Unknown bet');
    const y = this.seat(id);
    const amt = held(y.bets, key);
    if (!amt) throw new GameError("You don't have that bet");
    this.limit(id);
    const contract = (key === 'pass' && this.point !== null) || /^come\d/.test(key);
    if (contract) throw new GameError('That bet has to stay up until it wins or loses');
    // Taking down a flat bet takes its odds with it.
    const odds = key === 'pass' ? 'passodds' : key === 'dontpass' ? 'dontodds' : key.startsWith('dc') && !key.startsWith('dcodds') ? `dcodds${key.slice(2)}` : null;
    let back = amt;
    delete y.bets[key];
    if (odds && held(y.bets, odds)) { back += y.bets[odds]; delete y.bets[odds]; }
    this.host.player(id)!.chips += back;
    this.feed({ who: id, kind: 'takedown', amount: back, note: crapsName(key) });
  }

  roll(id: string) {
    if (this.step !== 'bet') throw new GameError('The dice are already rolling');
    if (id !== this.shooterId) throw new GameError("You're not the shooter");
    const d: [number, number] = this.rig.shift() ?? [randomInt(1, 7), randomInt(1, 7)];
    this.dice = d;
    this.rollNo++;
    this.step = 'rolling';
    this.firstLanded = false;
    this.host.schedule(FIRST_DIE_MS, () => {
      this.firstLanded = true;
      this.host.schedule(this.point === null ? SECOND_DIE_MS : SECOND_DIE_POINT_MS, () => this.land(d));
    });
  }

  private stopIds() { return [...new Set([this.bankerId === HOUSE_ID ? this.pickerId : this.bankerId, this.shooterId])].filter((x): x is string => !!x); }

  /** The house (no dealer: whoever picked the game) or the shooter calls it a night for craps: only before a point is set,
   *  or the shooter could take a Pass bet back whenever the odds turn against it. Bets come back
   *  and the deal moves on to the next dealer, who picks the next game. */
  stop(id: string) {
    if (this.step !== 'bet') throw new GameError('Wait for the dice to land');
    if (!this.stopIds().includes(id)) throw new GameError(`Only ${this.bankerId === HOUSE_ID ? 'whoever picked the game' : 'the house'} or the shooter can stop craps`);
    if (this.point !== null) throw new GameError('A point is set: this round plays out');
    this.end(`${this.name(id)} stopped craps`);
  }

  /** The dice land: settle every bet on the table against them. */
  private land(d: [number, number]) {
    const t = d[0] + d[1];
    // Fed when the dice land, so the feed never gives the roll away while they tumble. No amount: amounts are chips.
    this.feed({ who: this.shooterId, kind: 'roll', note: `${d[0]}-${d[1]} · ${t}` });
    this.feedStale = true;
    const point = this.point;
    const house = this.host.player(this.bankerId)!;
    const wins: CrapsWin[] = [];
    const owed: { y: Seat; key: CrapsKey; profit: number }[] = [];
    for (const y of this.seats) {
      const p = this.host.player(y.id)!;
      for (const [key, stake] of Object.entries(y.bets)) {
        const o = resolve(key, stake, d, point);
        if (o.moveTo) {
          delete y.bets[key];
          y.bets[o.moveTo] = (y.bets[o.moveTo] ?? 0) + stake;
          continue;
        }
        if (o.win < 0) {
          house.chips += stake;
          this.bankNet += stake;
          y.net -= stake;
          delete y.bets[key];
          wins.push({ id: y.id, key, win: -stake });
          continue;
        }
        if (!o.stays) {
          delete y.bets[key];
          if (o.back) p.chips += stake;
        }
        if (o.win > 0) owed.push({ y, key, profit: o.win });
        else if (o.back) wins.push({ id: y.id, key, win: 0 });
      }
    }
    // Winners are paid from the house in seat order until it runs dry.
    for (const { y, key, profit } of owed) {
      const pay = Math.min(profit, house.chips);
      house.chips -= pay;
      this.bankNet -= pay;
      this.host.player(y.id)!.chips += pay;
      y.net += pay;
      wins.push({ id: y.id, key, win: pay });
      if (pay < profit) this.host.say(`The house ran dry: ${this.name(y.id)} gets ${fmt(pay)} of ${fmt(profit)}`);
    }
    this.lastWins = wins;

    let note = `${t}`;
    let sevenOut = false;
    /** The pass line was decided on this roll: that is the end of the round. */
    let decided = false;
    if (point === null) {
      if (t === 7 || t === 11) { note = `${t}: front line winner`; decided = true; }
      else if (t === 2 || t === 3 || t === 12) { note = `${t}: craps`; decided = true; }
      else { this.point = t; note = `Point is ${t}`; }
    } else if (t === point) { this.point = null; note = `${t}: point made!`; decided = true; }
    else if (t === 7) { this.point = null; note = 'Seven out'; sevenOut = true; decided = true; }
    this.history.push({ d, t, point, note });
    this.rolls.push({ d, t, point, note });
    if (this.history.length > 20) this.history.shift();
    this.host.say(`${this.name(this.shooterId)} rolls ${d[0]}-${d[1]}: ${note}`);

    if (sevenOut) return this.end(`${this.name(this.shooterId)} sevens out`, true);
    if (house.chips <= 0) return this.end('The house is out of chips');
    if (decided) return this.end(`${note}, round over`);
    if (this.rollNo >= MAX_ROLLS) return this.end('That was a long roll, time to pass the dice');
    const shooter = this.host.player(this.shooterId);
    if (!shooter || shooter.leaving) return this.end(`${shooter?.name ?? 'The shooter'} left`);
    this.openBetting();
  }

  /** The round is over. Anything still on the table comes back. */
  private end(why: string, sevenOut = false) {
    for (const y of this.seats) {
      const left = this.stakeOf(y);
      if (left) this.host.player(y.id)!.chips += left;
      y.bets = {};
    }
    this.ended = why;
    this.step = 'done';
    const sign = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : 'even');
    this.host.say(`${why}: ` + [...this.seats.filter(y => y.net).map(y => `${this.name(y.id)} ${sign(y.net)}`), `${this.name(this.bankerId)} ${sign(this.bankNet)}`].join(', '));
    this.host.shooterStreak(this.shooterId, shooterStreak(this.rolls.length, sevenOut));
    const nets: Record<string, number> = { [this.bankerId]: this.bankNet };
    const facts: RoundFacts = { [this.bankerId]: { won: this.bankNet } };
    for (const y of this.seats) { nets[y.id] = y.net; facts[y.id] = { won: y.net }; }
    const shooter = facts[this.shooterId];
    if (shooter) { shooter.shooterRolls = this.rolls.slice(); shooter.sevenOut = sevenOut; }
    this.host.result({
      game: 'craps', houseId: this.bankerId, min: this.min, nets, facts,
      winners: Object.entries(nets).filter(([, n]) => n > 0).map(([id, amount]) => ({ id, amount })),
    });
    this.host.finish(DONE_MS);
  }

  private botsBet() {
    if (this.step !== 'bet') return;
    for (const y of this.seats) {
      const p = this.host.player(y.id)!;
      if (!p.bot) continue;
      const tryBet = (key: CrapsKey, amount: number) => { try { if (amount > 0 && p.chips >= amount) this.bet(y.id, key, amount); } catch { /* not allowed now */ } };
      if (this.point === null) {
        if (!y.bets.pass && !y.bets.dontpass) tryBet(Math.random() < 0.8 ? 'pass' : 'dontpass', this.min);
        if (Math.random() < 0.15) tryBet('field', this.min);
      } else {
        if (y.bets.pass && !y.bets.passodds && Math.random() < 0.6) tryBet('passodds', y.bets.pass);
        if (Math.random() < 0.3 && !y.bets.place6) tryBet('place6', Math.ceil(this.min / 6) * 6);
        if (Math.random() < 0.3 && !y.bets.place8) tryBet('place8', Math.ceil(this.min / 6) * 6);
        if (Math.random() < 0.15) tryBet('come', this.min);
        if (Math.random() < 0.08) tryBet('hard8', this.min);
        if (Math.random() < 0.06) tryBet('yo', this.min);
      }
    }
  }

  /** Someone left: the round goes on; a leaving shooter's next roll is auto-rolled and ends the round. */
  leave(id: string) {
    if (id === this.shooterId && this.step === 'bet') this.host.timed(3_000, () => { if (this.step === 'bet') this.roll(this.shooterId); });
  }

  view(): CrapsView {
    return {
      min: this.min,
      max: this.max,
      bankerId: this.bankerId,
      shooterId: this.shooterId,
      point: this.point,
      step: this.step,
      dice: this.step === 'rolling' ? null : this.dice,
      firstDie: this.step === 'rolling' && this.firstLanded ? this.dice![0] : null,
      rollNo: this.rollNo,
      history: this.history,
      seats: this.seats.map(y => ({ id: y.id, bets: y.bets, net: y.net })),
      lastWins: this.step === 'rolling' ? [] : this.lastWins,
      bankNet: this.bankNet,
      ended: this.ended,
      stopIds: this.stopIds(),
    };
  }
}
