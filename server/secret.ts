import type { Card, GameId, SecretHit } from '../shared/types';
import { categoryOf as gameCategory } from '../shared/types';
import { total as bjTotal } from './blackjack';
import { FULL_HOUSE, categoryOf as handCategory } from './evaluate';
import type { PlayerFacts, RoundResultInput } from './session';
import { shooterStreak } from './session';

// ---------- the FINAL pool (PLAN-B): 15 bets across the 4 games ----------

export type SecretId =
  | 'p_72' | 'p_sflush' | 'p_quads' | 'p_aces_cracked' | 'p_bad_beat' | 'p_hat_trick' | 'p_high_card'
  | 'bj_suited_bj' | 'bj_charlie' | 'bj_777'
  | 'bac_tie' | 'bac_streak'
  | 'cr_hot' | 'cr_hard' | 'cr_yo_yo';

export interface SecretBet { id: SecretId; game: 'poker' | 'blackjack' | 'baccarat' | 'craps'; name: string; text: string }

export const SECRET_POOL: SecretBet[] = [
  { id: 'p_72', game: 'poker', name: 'Seven-Deuce', text: 'Won a pot holding a 7 and a 2' },
  { id: 'p_sflush', game: 'poker', name: 'Straight Flush', text: 'Showed a straight flush' },
  { id: 'p_quads', game: 'poker', name: 'Quads', text: 'Showed four of a kind' },
  { id: 'p_aces_cracked', game: 'poker', name: 'Aces Cracked', text: 'Took two aces to showdown and won nothing' },
  { id: 'p_bad_beat', game: 'poker', name: 'Bad Beat', text: 'Lost at showdown with a full house or better' },
  { id: 'p_hat_trick', game: 'poker', name: 'Hat Trick', text: 'Won 3 poker hands in a row' },
  { id: 'p_high_card', game: 'poker', name: 'Air Ball', text: 'Won a showdown with nothing but high card' },
  { id: 'bj_suited_bj', game: 'blackjack', name: 'Suited Blackjack', text: 'Dealt an ace and king of the same suit' },
  { id: 'bj_charlie', game: 'blackjack', name: 'Five-Card Charlie', text: 'Five or more cards and still 21 or under' },
  { id: 'bj_777', game: 'blackjack', name: 'Triple Seven', text: 'First three cards all 7s' },
  { id: 'bac_tie', game: 'baccarat', name: 'Tied Up', text: 'Had a chip on Tie and it tied' },
  { id: 'bac_streak', game: 'baccarat', name: 'Streak Breaker', text: 'Backed Player and broke a 5-Banker run' },
  { id: 'cr_hot', game: 'craps', name: 'Hot Shooter', text: 'Rolled 10 or more times in one round' },
  { id: 'cr_hard', game: 'craps', name: 'Hard Way Home', text: 'Made the point the hard way' },
  { id: 'cr_yo_yo', game: 'craps', name: 'Yo-Yo', text: 'Rolled 11 twice in a row' },
];
export const SECRET_IDS: SecretId[] = SECRET_POOL.map(b => b.id);
export const secretBet = (id: SecretId) => SECRET_POOL.find(b => b.id === id)!;

/** How many bets are live each week. */
export const LIVE_COUNT = 5;

// ---------- weekly draw: no storage, derived from the week ----------

/** Seeded PRNG (mulberry32). Same seed, same sequence. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;
/** Weeks since Monday 1970-01-05 00:00 UTC. A new week starts every Monday 00:00 UTC (ISO weeks). */
export function weekIndex(at: number = Date.now()): number {
  return Math.floor((Math.floor(at / DAY) - 4) / 7);
}

function shuffled(cycle: number): SecretId[] {
  const rnd = mulberry32(cycle * 2654435761 + 1);
  const ids = SECRET_IDS.slice();
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

/**
 * The live 5 for a week. Weeks come in cycles of 3: each cycle shuffles all 15 with a seed from the
 * cycle number and gives out slices [0..4], [5..9], [10..14], so every bet appears once per cycle.
 * To keep back-to-back weeks apart across a cycle boundary too, any bet in the first slice that was
 * also in the previous cycle's last slice swaps with one from the middle slice. The last slice is
 * never touched by that swap, so each cycle only depends on the one before it.
 */
export function weeklySecrets(week: number): SecretId[] {
  const cycle = Math.floor(week / 3);
  const slot = week - cycle * 3;
  const ids = shuffled(cycle);
  const prevLast = new Set(shuffled(cycle - 1).slice(10, 15));
  for (let i = 0; i < 5; i++) {
    if (!prevLast.has(ids[i])) continue;
    const j = [5, 6, 7, 8, 9].find(k => !prevLast.has(ids[k]))!;
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(slot * 5, slot * 5 + 5);
}

// ---------- triggers ----------

const rank = (c: Card) => c[0];
const suit = (c: Card) => c[1];
// Poker hand categories from evaluate.ts scores: 0 high card … 6 full house, 7 quads, 8 straight flush.
const QUADS = 7, STRAIGHT_FLUSH = 8;

/** One player's hits this round (each bet at most once). `streak` is their poker win run after this hand. */
export function triggersFor(game: GameId, f: PlayerFacts, opts: { foldWin?: boolean; streak?: number } = {}): SecretId[] {
  const hits: SecretId[] = [];
  const cat = gameCategory(game);
  if (cat === 'poker') {
    const hole = f.holeCards ?? [];
    const cardCat = f.showdown && f.highScore !== undefined && f.highScore >= 0 ? handCategory(f.highScore) : null;
    if (f.won > 0 && hole.some(c => rank(c) === '7') && hole.some(c => rank(c) === '2')) hits.push('p_72');
    if (cardCat === STRAIGHT_FLUSH) hits.push('p_sflush');
    if (cardCat === QUADS) hits.push('p_quads');
    if (f.showdown && f.won === 0 && hole.filter(c => rank(c) === 'A').length >= 2) hits.push('p_aces_cracked');
    if (cardCat !== null && cardCat >= FULL_HOUSE && f.won === 0) hits.push('p_bad_beat');
    if (opts.streak !== undefined && opts.streak >= 3 && opts.streak % 3 === 0) hits.push('p_hat_trick');
    if (cardCat === 0 && (f.wonHigh ?? f.won) > 0 && !opts.foldWin) hits.push('p_high_card');
  } else if (cat === 'blackjack') {
    const hands = f.bjHands ?? [];
    // "Your first two cards": only the dealt hand counts, not a hand made by splitting.
    if (hands.length === 1 && hands[0].length >= 2) {
      const [a, b] = hands[0];
      const ranks = [rank(a), rank(b)].sort().join('');
      if (ranks === 'AK' && suit(a) === suit(b)) hits.push('bj_suited_bj');
    }
    if (hands.some(h => h.length >= 5 && bjTotal(h).total <= 21)) hits.push('bj_charlie');
    if (hands.some(h => h.length >= 3 && h.slice(0, 3).every(c => rank(c) === '7'))) hits.push('bj_777');
  } else if (cat === 'baccarat') {
    const bets = f.bacBets ?? {};
    if (f.bacWinner === 'tie' && (bets.tie ?? 0) > 0) hits.push('bac_tie');
    const road = f.roadBefore ?? [];
    if (f.bacWinner === 'player' && (bets.player ?? 0) > 0 && road.length >= 5 && road.slice(-5).every(c => c.w === 'B')) {
      hits.push('bac_streak');
    }
  } else if (cat === 'craps') {
    const rolls = f.shooterRolls ?? [];
    if (shooterStreak(rolls.length, !!f.sevenOut) >= 10) hits.push('cr_hot'); // same count as Hot dice
    if (rolls.some(r => r.point !== null && r.t === r.point && r.d[0] === r.d[1] && [4, 6, 8, 10].includes(r.t))) hits.push('cr_hard');
    if (rolls.some((r, i) => i > 0 && r.t === 11 && rolls[i - 1].t === 11)) hits.push('cr_yo_yo');
  }
  return hits;
}

// ---------- payout ----------

export interface Payer { id: string; chips: number }
export interface Transfer { from: string; amount: number }

/** Every other seated player pays the hitter min(amount, their chips). Nobody goes below zero. */
export function secretPayout(hitter: string, amount: number, players: Payer[]): Transfer[] {
  const out: Transfer[] = [];
  for (const p of players) {
    if (p.id === hitter) continue;
    const pay = Math.max(0, Math.min(amount, p.chips));
    if (pay > 0) out.push({ from: p.id, amount: pay });
  }
  return out;
}

// ---------- per-room state ----------

/** What the room hands to the checker. Structural so the Room class stays the owner of its fields. */
export interface SecretRoom {
  practice: boolean;
  players: { id: string; name: string; chips: number; leaving: boolean }[];
  secretBets?: { on: boolean; amount: number }; // the host's setting (Settings menu)
}

export interface SecretPaid { hit: SecretHit; transfers: Transfer[] }

/** One party's secret bets: the locked live set and everyone's poker win run. Never sent to clients. */
export class SecretState {
  private live: SecretId[] | null = null;
  private streaks = new Map<string, number>();

  /** Lock this week's 5 when the party starts. A party that runs past Monday keeps its set. */
  lock(at: number = Date.now()) {
    if (!this.live) this.live = weeklySecrets(weekIndex(at));
  }
  /** Tests: force a live set. */
  force(ids: SecretId[]) { this.live = ids.slice(); }
  liveSet(): readonly SecretId[] { return this.live ?? []; }
  /** A new night: poker runs start over. The live set stays locked. */
  resetStreaks() { this.streaks.clear(); }

  /**
   * Check a settled round. Poker win runs are tracked always (so turning the bets on mid-night is
   * fair); hits and payouts only happen in a party room with Secret bets on. Moves the chips on
   * `room.players` and returns what happened, in order.
   */
  check(room: SecretRoom, r: RoundResultInput): SecretPaid[] {
    const poker = gameCategory(r.game) === 'poker';
    const streakAfter = new Map<string, number>();
    if (poker) {
      for (const [id, f] of Object.entries(r.facts)) {
        const s = f.won > 0 ? (this.streaks.get(id) ?? 0) + 1 : 0;
        this.streaks.set(id, s);
        streakAfter.set(id, s);
      }
    }
    const cfg = room.secretBets;
    if (room.practice || !cfg?.on || !(cfg.amount > 0)) return [];
    this.lock();
    const live = new Set(this.live);
    const amount = Math.floor(cfg.amount);
    const out: SecretPaid[] = [];
    for (const [id, f] of Object.entries(r.facts)) {
      if (id === r.houseId) continue; // the house / bank can never hit
      const hitter = room.players.find(p => p.id === id && !p.leaving);
      if (!hitter) continue;
      for (const bet of triggersFor(r.game, f, { foldWin: r.foldWin, streak: streakAfter.get(id) })) {
        if (!live.has(bet)) continue;
        const payers = room.players.filter(p => !p.leaving);
        const transfers = secretPayout(id, amount, payers);
        for (const t of transfers) {
          room.players.find(p => p.id === t.from)!.chips -= t.amount;
          hitter.chips += t.amount;
        }
        const b = secretBet(bet);
        out.push({
          hit: { id: bet, name: b.name, text: b.text, hitter: id, hitterName: hitter.name, amount, payers: transfers.map(t => t.from), total: transfers.reduce((s, t) => s + t.amount, 0), paid: Object.fromEntries(transfers.map(t => [t.from, t.amount])),
            ...(transfers.length === 1 ? { payerName: room.players.find(p => p.id === transfers[0].from)!.name } : {}) },
          transfers,
        });
      }
    }
    return out;
  }
}
