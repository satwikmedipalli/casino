import { randomInt } from 'node:crypto';
import type { BacRoadCell, BacRules, BacSeatView, BacSideGroup, BacSpot, BacStep, BacView, Card, RoundEvent } from '../shared/types';
import type { RoundFacts, RoundResultInput } from './session';
import { BAC_SPOTS, HOUSE_ID, fmt } from '../shared/types';
import { RANKS, SUITS } from './cards';
import { GameError } from './errors';

// ---------- rules ----------

/** Baccarat value of one card: A = 1, 2-9 face value, 10/J/Q/K = 0. */
export function bacValue(card: Card): number {
  const r = card[0];
  if (r === 'A') return 1;
  if ('TJQK'.includes(r)) return 0;
  return Number(r);
}

/** Only the last digit counts: 7 + 8 = 15 is a 5. */
export const points = (cards: Card[]) => cards.reduce((t, c) => t + bacValue(c), 0) % 10;

export function bacShoe(decks = 8): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) for (const r of RANKS) for (const s of SUITS) cards.push(r + s);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Player draws on 0-5 and stands on 6-7 (8-9 are naturals and end the coup). */
export const playerDraws = (player: Card[]) => points(player) <= 5;

/**
 * The banker's tableau. `third` is the Player's third card, or null when the Player stood.
 */
export function bankerDraws(banker: Card[], third: Card | null): boolean {
  const b = points(banker);
  if (third === null) return b <= 5;
  const v = bacValue(third);
  if (b <= 2) return true;
  if (b === 3) return v !== 8;
  if (b === 4) return v >= 2 && v <= 7;
  if (b === 5) return v >= 4 && v <= 7;
  if (b === 6) return v === 6 || v === 7;
  return false;
}

export interface Coup { player: Card[]; banker: Card[] }

/** How a spot does on a finished coup: profit (> 0), push (0) or lost stake (< 0). */
export function spotResult(spot: BacSpot, stake: number, c: Coup, variant: BacRules['variant']): number {
  const p = points(c.player);
  const b = points(c.banker);
  const winner = p > b ? 'player' : b > p ? 'banker' : 'tie';
  const natural = (c.player.length === 2 && p >= 8) || (c.banker.length === 2 && b >= 8);
  const cards = c.player.length + c.banker.length;
  const pairOf = (h: Card[]) => h[0][0] === h[1][0];
  const suitedPair = (h: Card[]) => h[0] === h[1];
  switch (spot) {
    case 'player':
      return winner === 'player' ? stake : winner === 'tie' ? 0 : -stake;
    case 'banker':
      if (winner === 'tie') return 0;
      if (winner === 'player') return -stake;
      if (variant === 'ez' && b === 7 && c.banker.length === 3) return 0; // EZ: a 3-card 7 pushes
      if (variant === 'super6' && b === 6) return Math.floor(stake / 2);
      return stake;
    case 'tie':
      return winner === 'tie' ? stake * 8 : -stake;
    case 'ppair':
      return pairOf(c.player) ? stake * 11 : -stake;
    case 'bpair':
      return pairOf(c.banker) ? stake * 11 : -stake;
    case 'perfect':
      return suitedPair(c.player) || suitedPair(c.banker) ? stake * 25 : -stake;
    case 'dragonP':
    case 'dragonB': {
      const side = spot === 'dragonP' ? 'player' : 'banker';
      const mine = side === 'player' ? c.player : c.banker;
      const myNatural = mine.length === 2 && points(mine) >= 8;
      if (winner === 'tie') return natural ? 0 : -stake;
      if (winner !== side) return -stake;
      if (myNatural) return stake;
      const margin = Math.abs(p - b);
      const mult = margin === 9 ? 30 : margin === 8 ? 10 : margin === 7 ? 6 : margin === 6 ? 4 : margin === 5 ? 2 : margin === 4 ? 1 : 0;
      return mult ? stake * mult : -stake;
    }
    case 'big':
      return cards >= 5 ? Math.floor((stake * 54) / 100) : -stake;
    case 'small':
      return cards === 4 ? Math.floor((stake * 3) / 2) : -stake;
    case 'dragon7':
      return winner === 'banker' && b === 7 && c.banker.length === 3 ? stake * 40 : -stake;
    case 'panda8':
      return winner === 'player' && p === 8 && c.player.length === 3 ? stake * 25 : -stake;
  }
}

/** Which spots this table takes. */
export function openSpots(r: BacRules): BacSpot[] {
  return BAC_SPOTS.filter(x => {
    if (x.ez) return r.variant === 'ez';
    if (x.group) return r.sides[x.group];
    if (r.variant === 'chemmy') return x.id === 'player';
    return true;
  }).map(x => x.id);
}

export function cleanBacRules(r?: Partial<BacRules>): BacRules {
  const v = r?.variant;
  return {
    variant: v === 'ez' || v === 'super6' || v === 'chemmy' || v === 'squeeze' ? v : 'classic',
    sides: { pairs: !!r?.sides?.pairs, dragon: !!r?.sides?.dragon, bigsmall: !!r?.sides?.bigsmall },
    mini: !!r?.mini,
  };
}

// ---------- the round ----------

export interface HousePlayer { id: string; name: string; chips: number; bot: boolean; connected: boolean; leaving: boolean }

/** What a house game needs from the table it runs on. */
export interface Host {
  /** A seated player, or the table's own bottomless bank for HOUSE_ID. */
  player(id: string): HousePlayer | undefined;
  say(msg: string): void;
  /** A deadline everyone sees as a countdown (replaces any other table timer). */
  timed(ms: number, fn: () => void): void;
  /** A plain step timer with no countdown. */
  schedule(ms: number, fn: () => void): void;
  /** Let the bots think for a moment, then run fn. */
  bot(fn: () => void): void;
  /** The round is over: move on to the next game after ms. */
  finish(ms: number): void;
  chipStep: number;
  /** How long each player decision lasts (the host's turn timer setting). */
  turnMs: number;
  /** Add a line to the "This round" feed. */
  event(e: RoundEvent): void;
  /** Start a fresh feed (each phase change; Craps: after each roll). */
  clearEvents(): void;
  /** The round settled: sets lastResult, Big win, stats, the chat system line. */
  result(r: RoundResultInput): void;
  /** Craps: a shooter's turn ended after `rolls` rolls. */
  shooterStreak(id: string, rolls: number): void;
}


/** Coups dealt at each table, keyed by that table's road (so the Room needs no extra field). */
const coupsDealt = new WeakMap<BacRoadCell[], number>();

interface Seat { id: string; bets: Partial<Record<BacSpot, number>>; placed: boolean; staked: number; results?: { spot: BacSpot; win: number }[]; net?: number }

const MAX_TAPS_PER_SEC = 10;
const CARD_MS = 900;
const DONE_MS = 7_000;
const MINI_DONE_MS = 4_000;

export class BaccaratRound {
  readonly kind = 'baccarat';
  step: BacStep = 'bet';
  seats: Seat[];
  deck: Card[] = bacShoe();
  player: Card[] = [];
  banker: Card[] = [];
  open = { player: false, banker: false };
  squeezer: { player: string | null; banker: string | null } = { player: null, banker: null };
  decider: string | null = null;
  bankNet?: number;
  readonly coupNo: number;

  constructor(
    private host: Host,
    readonly bankerId: string,
    readonly min: number,
    readonly max: number,
    readonly rules: BacRules,
    order: string[],
    private road: BacRoadCell[],
  ) {
    this.seats = order.map(id => ({ id, bets: {}, placed: false, staked: 0 }));
    this.coupNo = (coupsDealt.get(road) ?? 0) + 1;
    const kind = { classic: 'Baccarat', ez: 'EZ Baccarat', super6: 'Super 6', chemmy: 'Chemin de Fer', squeeze: 'Squeeze Baccarat' }[rules.variant];
    host.say(`${kind}: ${bankerId === HOUSE_ID ? 'no dealer' : `${host.player(bankerId)!.name} is the house`} (bets ${fmt(min)} to ${fmt(max)})`);
    host.timed(host.turnMs, () => {
      if (this.step !== 'bet') return;
      for (const y of this.seats) if (!y.placed) y.placed = true;
      this.deal();
    });
    this.botsBet();
  }

  /** Whose move it is right now, or null while bets are open or nothing waits on one person. */
  turn(): string | null {
    if (this.step === 'squeeze') return (!this.open.player && this.squeezer.player) || (!this.open.banker && this.squeezer.banker) || null;
    if (this.step === 'draw') return this.decider;
    return null;
  }

  private get done() { return this.step === 'done'; }
  private seat(id: string) {
    const y = this.seats.find(z => z.id === id);
    if (!y) throw new GameError(id === this.bankerId ? "You're the house this round" : "You're not in this round");
    return y;
  }

  staked(id: string) { return this.done ? 0 : this.seats.find(y => y.id === id)?.staked ?? 0; }
  net(id: string) { return id === this.bankerId ? this.bankNet : this.seats.find(y => y.id === id)?.net; }
  /** In this coup: the house, anyone with chips down, and (while bets are open) anyone still to bet. */
  inRound(id: string) {
    return id === this.bankerId || this.seats.some(y => y.id === id && (y.staked > 0 || (this.step === 'bet' && !y.placed)));
  }
  waiting(id: string) {
    const y = this.seats.find(z => z.id === id);
    if (this.step === 'bet') return !!y && !y.placed;
    if (this.step === 'squeeze') return (this.squeezer.player === id && !this.open.player) || (this.squeezer.banker === id && !this.open.banker);
    if (this.step === 'draw') return this.decider === id;
    return false;
  }

  /** A seat that may still change its bets, or why not. */
  private openSeat(id: string) {
    if (this.step !== 'bet') throw new GameError('Betting is closed');
    const y = this.seat(id);
    if (y.placed) throw new GameError("You're locked in for this coup");
    return y;
  }

  /** Bots (and old clients): the whole bet in one go. Anything already placed live comes back first. */
  bet(id: string, bets: Partial<Record<BacSpot, number>>) {
    const y = this.openSeat(id);
    const p = this.host.player(id)!;
    const open = openSpots(this.rules);
    const clean: Partial<Record<BacSpot, number>> = {};
    let sum = 0;
    for (const [spot, v] of Object.entries(bets ?? {}) as [BacSpot, number][]) {
      const n = Math.floor(Number(v));
      if (!n) continue;
      if (!this.validSpot(spot)) throw new GameError("That bet isn't open at this table");
      if (!Number.isFinite(n) || n < this.min || n > this.max) throw new GameError(`Each bet from ${fmt(this.min)} to ${fmt(this.max)}`);
      clean[spot] = n;
      sum += n;
    }
    if (sum > p.chips + y.staked) throw new GameError('Not enough chips');
    p.chips += y.staked - sum;
    y.bets = clean;
    y.staked = sum;
    for (const [spot, n] of Object.entries(clean) as [BacSpot, number][]) this.host.event({ who: id, kind: 'bet', amount: n, note: spot });
    this.finishBetting(y);
  }

  /** Live taps per player in the last second (bac_add / bac_take), so nobody can flood the table. */
  private taps = new Map<string, number[]>();
  private limitTaps(id: string) {
    const now = Date.now();
    const recent = (this.taps.get(id) ?? []).filter(t => now - t < 1000);
    if (recent.length >= MAX_TAPS_PER_SEC) throw new GameError('Slow down a little');
    recent.push(now);
    this.taps.set(id, recent);
  }

  /** A spot from the client: must be one this table takes (never a prototype name like "__proto__"). */
  private validSpot(spot: unknown): spot is BacSpot {
    return typeof spot === 'string' && openSpots(this.rules).includes(spot as BacSpot);
  }

  /** Live betting: one chip onto a spot. It leaves your stack straight away and everyone sees it. */
  add(id: string, spot: BacSpot, amount: number) {
    const y = this.openSeat(id);
    const p = this.host.player(id)!;
    if (!this.validSpot(spot)) throw new GameError("That bet isn't open at this table");
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1) throw new GameError('Pick a chip');
    const now = y.bets[spot] ?? 0;
    if (now + n > this.max) throw new GameError(`Max ${fmt(this.max)} on one spot`);
    if (now + n < this.min) throw new GameError(`Min ${fmt(this.min)} on one spot`);
    if (n > p.chips) throw new GameError('Not enough chips');
    this.limitTaps(id);
    p.chips -= n;
    y.bets[spot] = now + n;
    y.staked += n;
    this.host.event({ who: id, kind: 'bet', amount: n, note: spot });
  }

  /** Live betting: take all your chips back off one spot (only until Done). */
  take(id: string, spot: BacSpot) {
    const y = this.openSeat(id);
    if (!this.validSpot(spot) || !Object.hasOwn(y.bets, spot)) throw new GameError('None of your chips are on that spot');
    const n = y.bets[spot] ?? 0;
    if (!n) throw new GameError('None of your chips are on that spot');
    this.limitTaps(id);
    this.host.player(id)!.chips += n;
    delete y.bets[spot];
    y.staked -= n;
    this.host.event({ who: id, kind: 'takedown', amount: n, note: spot });
  }

  /** Live betting: lock in what you have down. Nothing down means sitting this coup out. */
  lockIn(id: string) {
    this.finishBetting(this.openSeat(id));
  }

  private finishBetting(y: Seat) {
    const p = this.host.player(y.id)!;
    y.placed = true;
    this.host.event({ who: y.id, kind: 'done', amount: y.staked });
    this.host.say(y.staked ? `${p.name} bets ${fmt(y.staked)}` : `${p.name} sits this one out`);
    if (this.seats.every(z => z.placed)) this.deal();
  }

  private botsBet() {
    if (!this.seats.some(y => this.host.player(y.id)?.bot)) return;
    this.host.bot(() => {
      if (this.step !== 'bet') return;
      const open = openSpots(this.rules);
      for (const y of this.seats) {
        const p = this.host.player(y.id)!;
        if (!p.bot || y.placed) continue;
        const room = Math.min(this.max, p.chips);
        if (room < this.min) { this.bet(y.id, {}); continue; }
        const r = Math.random();
        const main: BacSpot = this.rules.variant === 'chemmy' ? 'player' : r < 0.46 ? 'banker' : r < 0.92 ? 'player' : 'tie';
        const steps = Math.floor((room - this.min) / this.host.chipStep);
        const amount = this.min + Math.floor(Math.random() * Math.min(steps + 1, 6)) * this.host.chipStep;
        const bets: Partial<Record<BacSpot, number>> = { [main]: amount };
        let left = p.chips - amount;
        for (const s of open) {
          if (s === 'player' || s === 'banker' || s === 'tie' || left < this.min || Math.random() > 0.2) continue;
          if ((s === 'dragonP' && main === 'banker') || (s === 'dragonB' && main === 'player') || (s === 'big' && bets.small) || (s === 'small' && bets.big)) continue;
          bets[s] = this.min;
          left -= this.min;
        }
        this.bet(y.id, bets);
      }
    });
  }

  /** Biggest bet on a spot, for squeezing and the Chemin de Fer draw. */
  private biggest(spot: BacSpot): string | null {
    let best: Seat | null = null;
    for (const y of this.seats) if ((y.bets[spot] ?? 0) > (best?.bets[spot] ?? 0)) best = y;
    return best?.id ?? null;
  }

  private deal() {
    if (this.step !== 'bet') return;
    if (!this.seats.some(y => y.staked > 0)) {
      this.host.say('Nobody bet');
      this.step = 'done';
      this.bankNet = 0;
      this.host.finish(2_500);
      return;
    }
    this.host.clearEvents();
    for (let i = 0; i < 2; i++) { this.player.push(this.deck.pop()!); this.banker.push(this.deck.pop()!); }
    if (this.rules.variant === 'squeeze') {
      this.squeezer = { player: this.biggest('player'), banker: this.biggest('banker') };
      this.open = { player: !this.squeezer.player, banker: !this.squeezer.banker };
      if (!this.open.player || !this.open.banker) {
        this.step = 'squeeze';
        if (this.squeezer.player) this.host.event({ who: this.squeezer.player, kind: 'squeeze', note: 'player' });
        if (this.squeezer.banker) this.host.event({ who: this.squeezer.banker, kind: 'squeeze', note: 'banker' });
        this.host.timed(this.host.turnMs, () => { if (this.step === 'squeeze') { this.open = { player: true, banker: true }; this.afterDeal(); } });
        const bots = [this.squeezer.player, this.squeezer.banker].filter(id => id && this.host.player(id)?.bot);
        if (bots.length) this.host.bot(() => { for (const id of bots) if (this.step === 'squeeze') this.openHand(id!); });
        return;
      }
    }
    this.open = { player: true, banker: true };
    this.afterDeal();
  }

  /** Squeeze: the squeezer turns their hand face up for the table. */
  openHand(id: string) {
    if (this.step !== 'squeeze') throw new GameError('Nothing to open right now');
    let ok = false;
    if (this.squeezer.player === id && !this.open.player) { this.open.player = true; ok = true; }
    if (this.squeezer.banker === id && !this.open.banker) { this.open.banker = true; ok = true; }
    if (!ok) throw new GameError("You're not squeezing a hand");
    this.host.event({ who: id, kind: 'reveal' });
    this.host.say(`${this.host.player(id)!.name} turns the cards`);
    if (this.open.player && this.open.banker) this.afterDeal();
  }

  /** Naturals end it; otherwise the Player hand draws first, then the Banker by the tableau. */
  private afterDeal() {
    this.step = 'deal';
    const p = points(this.player);
    const b = points(this.banker);
    if (p >= 8 || b >= 8) {
      this.host.say(`Natural ${p >= 8 ? `${p} for Player` : ''}${p >= 8 && b >= 8 ? ' and ' : ''}${b >= 8 ? `${b} for Banker` : ''}`);
      this.host.schedule(CARD_MS, () => this.settle());
      return;
    }
    if (this.rules.variant === 'chemmy' && p === 5) {
      this.decider = this.biggest('player');
      if (this.decider) {
        this.step = 'draw';
        this.host.timed(this.host.turnMs, () => { if (this.step === 'draw') this.decide(this.decider!, true); });
        if (this.host.player(this.decider)?.bot) this.host.bot(() => { if (this.step === 'draw') this.decide(this.decider!, Math.random() < 0.5); });
        return;
      }
    }
    this.host.schedule(CARD_MS, () => this.playerThird(playerDraws(this.player)));
  }

  /** Chemin de Fer: the biggest Player bettor draws or stands on 5. */
  decide(id: string, draw: boolean) {
    if (this.step !== 'draw' || this.decider !== id) throw new GameError("It's not your call");
    this.host.event({ who: id, kind: draw ? 'draw' : 'stand', note: 'on 5' });
    this.host.say(`${this.host.player(id)!.name} ${draw ? 'draws' : 'stands'} on 5`);
    this.decider = null;
    this.step = 'deal';
    this.playerThird(draw);
  }

  private playerThird(draw: boolean) {
    let third: Card | null = null;
    if (draw) { third = this.deck.pop()!; this.player.push(third); }
    this.host.schedule(CARD_MS, () => {
      if (bankerDraws(this.banker, third)) {
        this.banker.push(this.deck.pop()!);
        this.host.event({ who: this.bankerId, kind: 'draw', note: 'banker' });
        this.host.schedule(CARD_MS, () => this.settle());
      } else this.settle();
    });
  }

  /** Losing stakes go to the house first, then winners are paid from it in seat order until it runs dry. */
  private settle() {
    const coup: Coup = { player: this.player, banker: this.banker };
    const house = this.host.player(this.bankerId)!;
    let bankIn = 0;
    const owed: { y: Seat; profit: number }[] = [];
    for (const y of this.seats) {
      if (!y.staked) continue;
      let back = 0;
      let profit = 0;
      y.results = [];
      for (const [spot, stake] of Object.entries(y.bets) as [BacSpot, number][]) {
        const r = spotResult(spot, stake, coup, this.rules.variant);
        y.results.push({ spot, win: r });
        if (r < 0) bankIn += stake;
        else { back += stake; profit += r; }
      }
      this.host.player(y.id)!.chips += back;
      y.net = back - y.staked;
      owed.push({ y, profit });
    }
    house.chips += bankIn;
    let bankNet = bankIn;
    for (const { y, profit } of owed) {
      const pay = Math.min(profit, house.chips);
      house.chips -= pay;
      this.host.player(y.id)!.chips += pay;
      y.net! += pay;
      bankNet -= pay;
      if (pay < profit) this.host.say(`The house ran dry: ${this.host.player(y.id)!.name} gets ${fmt(pay)} of ${fmt(profit)}`);
    }
    this.bankNet = bankNet;
    this.step = 'done';
    const p = points(this.player);
    const b = points(this.banker);
    const w = p > b ? 'P' : b > p ? 'B' : 'T';
    const roadBefore = this.road.slice();
    this.road.push({ w, pp: this.player[0][0] === this.player[1][0], bp: this.banker[0][0] === this.banker[1][0], n: w === 'B' ? b : p });
    if (this.road.length > 72) this.road.splice(0, this.road.length - 72);
    coupsDealt.set(this.road, this.coupNo);
    const sign = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : 'even');
    const name = (id: string) => this.host.player(id)!.name;
    this.host.say(`${w === 'P' ? `Player wins ${p} to ${b}` : w === 'B' ? `Banker wins ${b} to ${p}` : `Tie at ${p}`}: ` +
      [...owed.map(o => `${name(o.y.id)} ${sign(o.y.net!)}`), `${house.name} ${sign(bankNet)}`].join(', '));
    const bacWinner = w === 'P' ? 'player' : w === 'B' ? 'banker' : 'tie';
    const nets: Record<string, number> = { [this.bankerId]: bankNet };
    const facts: RoundFacts = { [this.bankerId]: { won: bankNet } };
    for (const { y } of owed) {
      nets[y.id] = y.net!;
      facts[y.id] = { won: y.net!, bacBets: { ...y.bets }, bacWinner, roadBefore };
    }
    this.host.result({
      game: 'baccarat', houseId: this.bankerId, min: this.min, nets, facts,
      winners: Object.entries(nets).filter(([, n]) => n > 0).map(([id, amount]) => ({ id, amount })),
    });
    this.host.finish(this.rules.mini ? MINI_DONE_MS : DONE_MS);
  }

  /** Someone left or dropped: sit them out of anything still waiting on them. */
  leave(id: string) {
    const y = this.seats.find(z => z.id === id);
    if (y && this.step === 'bet' && !y.placed) this.lockIn(id);
    if (this.step === 'squeeze' && (this.squeezer.player === id || this.squeezer.banker === id)) {
      if (this.squeezer.player === id) this.open.player = true;
      if (this.squeezer.banker === id) this.open.banker = true;
      if (this.open.player && this.open.banker) this.afterDeal();
    }
    if (this.step === 'draw' && this.decider === id) this.decide(id, true);
  }

  view(forId: string): BacView {
    const shown = (hand: Card[], open: boolean) => hand.map(c => (open ? c : null));
    const pOpen = this.step !== 'bet' && this.open.player;
    const bOpen = this.step !== 'bet' && this.open.banker;
    const seats: BacSeatView[] = this.seats.map(y => ({ id: y.id, bets: y.bets, placed: y.placed, results: y.results, net: y.net }));
    const done = this.step === 'done';
    const p = points(this.player);
    const b = points(this.banker);
    return {
      min: this.min,
      max: this.max,
      bankerId: this.bankerId,
      rules: this.rules,
      step: this.step,
      player: shown(this.player, pOpen),
      banker: shown(this.banker, bOpen),
      playerTotal: pOpen && this.player.length ? p : null,
      bankerTotal: bOpen && this.banker.length ? b : null,
      winner: done && this.player.length ? (p > b ? 'player' : b > p ? 'banker' : 'tie') : null,
      natural: done && this.player.length === 2 && this.banker.length === 2 && (p >= 8 || b >= 8),
      seats,
      squeeze: { player: this.squeezer.player, banker: this.squeezer.banker, playerOpen: this.open.player, bankerOpen: this.open.banker },
      decider: this.decider,
      myCards: {
        player: this.step === 'squeeze' && this.squeezer.player === forId && !this.open.player ? this.player : [],
        banker: this.step === 'squeeze' && this.squeezer.banker === forId && !this.open.banker ? this.banker : [],
      },
      road: this.road,
      bankNet: this.bankNet,
      coupNo: this.coupNo,
    };
  }
}

export const BAC_SIDE_GROUP_IDS: BacSideGroup[] = ['pairs', 'dragon', 'bigsmall'];
