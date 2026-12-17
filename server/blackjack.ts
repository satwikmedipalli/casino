import { randomInt } from 'node:crypto';
import type { BJAction, BJRules, Card } from '../shared/types';
import { RANKS, SUITS } from './cards';

/** Several 52-card decks shuffled together (2 by default), so splits never run the shoe dry. */
export function shoe(decks = 2): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) for (const r of RANKS) for (const s of SUITS) cards.push(r + s);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Blackjack value of one card: A counts 1 here (total() decides when it's 11), faces 10. */
export function cardValue(card: Card): number {
  const r = card[0];
  if (r === 'A') return 1;
  if ('TJQK'.includes(r)) return 10;
  return Number(r);
}

/** Best total; soft = an Ace is counting as 11. */
export function total(cards: Card[]): { total: number; soft: boolean } {
  let sum = 0;
  let aces = 0;
  for (const c of cards) { sum += cardValue(c); if (c[0] === 'A') aces++; }
  if (aces > 0 && sum + 10 <= 21) return { total: sum + 10, soft: true };
  return { total: sum, soft: false };
}

export const isBlackjack = (cards: Card[]) => cards.length === 2 && total(cards).total === 21;

/** The bank draws to 16 and stands on 17. With h17 it also hits a soft 17 (A-6). */
export function bankDraws(cards: Card[], h17 = false): boolean {
  const t = total(cards);
  return t.total < 17 || (h17 && t.total === 17 && t.soft);
}

/** What a hand gets back, stake included, against the bank's final cards. */
export function settleHand(
  cards: Card[], bet: number, natural: boolean, bank: Card[], push22 = false,
): { result: 'blackjack' | 'win' | 'push' | 'lose' | 'bust'; back: number } {
  const me = total(cards).total;
  const them = total(bank).total;
  const bankBJ = isBlackjack(bank);
  if (me > 21) return { result: 'bust', back: 0 };
  if (natural && !bankBJ) return { result: 'blackjack', back: bet + Math.floor((bet * 3) / 2) };
  if (bankBJ) return natural ? { result: 'push', back: bet } : { result: 'lose', back: 0 };
  // Free Bet Blackjack: a bank that busts with exactly 22 pushes every hand still standing.
  if (push22 && them === 22) return { result: 'push', back: bet };
  if (them > 21 || me > them) return { result: 'win', back: bet * 2 };
  if (me === them) return { result: 'push', back: bet };
  return { result: 'lose', back: 0 };
}

/** Textbook basic strategy, trimmed down. `up` is the bank's face-up card. */
export function botMove(
  cards: Card[], up: Card, canDouble: boolean, canSplit: boolean,
  extra: { freeDouble?: boolean; freeSplit?: boolean; surrender?: boolean } = {},
): BJAction {
  const u = cardValue(up) === 1 ? 11 : cardValue(up);
  // Free Bet: a free split or free double costs nothing, so take it (except splitting 5s).
  if (extra.freeSplit && cardValue(cards[0]) !== 5) return 'split';
  if (extra.freeDouble) return 'double';
  if (extra.surrender) {
    const t = total(cards);
    if (!t.soft && ((t.total === 16 && u >= 9) || (t.total === 15 && u === 10))) return 'surrender';
  }
  if (canSplit) {
    const v = cardValue(cards[0]);
    if (v === 1 || v === 8) return 'split';
    if (v === 9 && u !== 7 && u <= 9) return 'split';
    if ((v === 2 || v === 3 || v === 7) && u <= 7) return 'split';
    if (v === 6 && u <= 6) return 'split';
  }
  const { total: t, soft } = total(cards);
  if (canDouble) {
    if (!soft && t === 11) return 'double';
    if (!soft && t === 10 && u <= 9) return 'double';
    if (!soft && t === 9 && u >= 3 && u <= 6) return 'double';
    if (soft && t >= 15 && t <= 18 && u >= 4 && u <= 6) return 'double';
  }
  if (soft) return t >= 19 || (t === 18 && u <= 8) ? 'stand' : 'hit';
  if (t >= 17) return 'stand';
  if (t >= 13) return u <= 6 ? 'stand' : 'hit';
  if (t === 12) return u >= 4 && u <= 6 ? 'stand' : 'hit';
  return 'hit';
}

// ---------- side bets ----------

const RANK_ORDER = '23456789TJQKA';
const red = (c: Card) => c[1] === 'h' || c[1] === 'd';

/** Perfect Pairs: your first two cards. Perfect (same suit) 25:1, coloured 12:1, mixed 6:1. */
export function perfectPairs(a: Card, b: Card): { name: string; mult: number } | null {
  if (a[0] !== b[0]) return null;
  if (a[1] === b[1]) return { name: 'Perfect pair', mult: 25 };
  if (red(a) === red(b)) return { name: 'Coloured pair', mult: 12 };
  return { name: 'Mixed pair', mult: 6 };
}

/** 21+3: your two cards plus the bank's up card, read as a 3-card poker hand. */
export function twentyOnePlus3(a: Card, b: Card, up: Card): { name: string; mult: number } | null {
  const cards = [a, b, up];
  const flush = cards.every(c => c[1] === a[1]);
  const trips = cards.every(c => c[0] === a[0]);
  const v = cards.map(c => RANK_ORDER.indexOf(c[0])).sort((x, y) => x - y);
  const straight = new Set(v).size === 3 && (v[2] - v[0] === 2 || (v[0] === 0 && v[1] === 1 && v[2] === 12)); // A-2-3 counts
  if (trips && flush) return { name: 'Suited trips', mult: 100 };
  if (straight && flush) return { name: 'Straight flush', mult: 40 };
  if (trips) return { name: 'Three of a kind', mult: 30 };
  if (straight) return { name: 'Straight', mult: 10 };
  if (flush) return { name: 'Flush', mult: 5 };
  return null;
}

/** Buster: the bank busts. Pays more the more cards it took. */
export function busterPay(bankCards: number): number {
  if (bankCards <= 3) return 1;
  if (bankCards === 4) return 2;
  if (bankCards === 5) return 9;
  if (bankCards === 6) return 50;
  if (bankCards === 7) return 100;
  return 250;
}

export const DEFAULT_BJ_RULES: BJRules = {
  variant: 'classic', decks: 2, h17: false, das: true, surrender: false, sides: { pp: false, t213: false, buster: false },
};

/** Whatever the bank sent, as valid rules. */
export function cleanRules(r?: Partial<BJRules>): BJRules {
  const d = DEFAULT_BJ_RULES;
  const freebet = r?.variant === 'freebet';
  return {
    variant: freebet ? 'freebet' : 'classic',
    decks: [2, 4, 6, 8].includes(Number(r?.decks)) ? Number(r?.decks) : d.decks,
    h17: !!r?.h17,
    das: r?.das === undefined ? d.das : !!r.das,
    surrender: !freebet && !!r?.surrender,
    sides: { pp: !!r?.sides?.pp, t213: !!r?.sides?.t213, buster: !!r?.sides?.buster },
  };
}
