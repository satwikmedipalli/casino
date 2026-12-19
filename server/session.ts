import type { BacRoadCell, BacSpot, Card, CrapsRoll, GameId, LastResultWinner } from '../shared/types';

// ---------- what a finished round reports to the room ----------

/** Per-player facts about a finished round. Secret bets and session stats read these. */
export interface PlayerFacts {
  won: number;              // poker: chips won from the pot; house games: round net (can be < 0)
  holeCards?: Card[];       // poker: hole cards at the end of the hand
  showdown?: boolean;       // poker: reached showdown with cards shown
  highScore?: number;       // poker: shown high 5-card hand (split games: the best high half)
  highName?: string;
  highCards?: Card[];
  bjHands?: Card[][];       // blackjack: every hand's cards, in order
  bacBets?: Partial<Record<BacSpot, number>>;
  bacWinner?: 'player' | 'banker' | 'tie';
  roadBefore?: BacRoadCell[]; // baccarat: the road before this coup
  shooterRolls?: CrapsRoll[]; // craps: every roll of this shooter's turn (shooter only)
  wonHigh?: number;           // poker showdown: chips won from the high half(s) only (split games)
  sevenOut?: boolean;         // craps: the shooter's turn ended on a seven-out
}
export type RoundFacts = Record<string, PlayerFacts>;

/**
 * A shooter's streak: rolls before the seven-out (the seven itself doesn't count; a turn that
 * ends any other way counts every roll). The one definition used by Hot dice (End of the night)
 * and the 10+ rolls secret bet.
 */
export const shooterStreak = (rolls: number, sevenOut: boolean): number => Math.max(0, rolls - (sevenOut ? 1 : 0));

export interface RoundWinnerInput extends LastResultWinner {
  /** Poker: chips that count toward Big win (Triple 9 leaves out the number half). Default: amount. */
  counted?: number;
  /** Poker: won with a full house or better on a high hand (Triple 9 number half excluded). */
  highHand?: boolean;
}

/** What every game passes to Room.recordResult() / Host.result() when a round settles. */
export interface RoundResultInput {
  game: GameId;
  winners: RoundWinnerInput[];
  nets: Record<string, number>; // every player in the round, the house included; sums to 0
  facts: RoundFacts;
  foldWin?: boolean;  // poker: won with everyone else folded
  houseId?: string;   // house games: the house / bank (HOUSE_ID with no dealer)
  min?: number;       // house games: table min (Big win = net >= 10x min)
  played?: string[];  // who counts as having played this round; default: every id in nets
  pots?: Record<string, { label: string; amount: number }[]>; // B5, poker: what each winner won from each pot
}

// ---------- session stats for End of the night ----------

export interface BestHand { score: number; name: string; cards: Card[]; handNo: number }
export interface PlayerStats {
  id: string;
  name: string;
  buyIn: number;      // starting chips + every rebuy (bots too)
  played: number;     // rounds played
  best: BestHand | null;
  streak: number;     // longest shooter turn: rolls before the seven-out
  vsHouse: number;    // won from (+) or lost to (-) the table's own bank in no-dealer rounds
  chipsAtLeave: number | null; // leavers stay in the ranking with the chips they left with
}

/** One party night. Leavers are kept. Ties keep whoever got there first. */
export class SessionStats {
  startedAt: number | null = null;
  hands = 0;
  players = new Map<string, PlayerStats>();
  /** A no-dealer round was played tonight, so the standings show The house. */
  houseBanked = false;

  start(now = Date.now()) { if (this.startedAt === null) this.startedAt = now; }

  /** A player sat down with `chips`. Re-seating the same id keeps their stats. */
  join(id: string, name: string, chips: number) {
    if (!this.players.has(id)) this.players.set(id, { id, name, buyIn: chips, played: 0, best: null, streak: 0, vsHouse: 0, chipsAtLeave: null });
  }
  rebuy(id: string, amount: number) { const s = this.players.get(id); if (s && amount > 0) s.buyIn += amount; }
  /** Chips moved between a player and the table's own bank (no dealer): + = the player won them. */
  houseMoved(id: string, amount: number) { const s = this.players.get(id); if (s) { s.vsHouse += amount; this.houseBanked = true; } }
  /** The table's own running result tonight, in cents. */
  houseNet(): number { return 0 - [...this.players.values()].reduce((t, s) => t + s.vsHouse, 0); }
  left(id: string, chips: number) { const s = this.players.get(id); if (s) s.chipsAtLeave = chips; }

  /** A round ended: one more hand for the night, one more played for each id. */
  roundPlayed(ids: string[]) {
    this.hands++;
    for (const id of new Set(ids)) { const s = this.players.get(id); if (s) s.played++; }
  }

  bestHand(id: string, hand: BestHand) {
    const s = this.players.get(id);
    if (s && (!s.best || hand.score > s.best.score)) s.best = hand;
  }

  shooterStreak(id: string, rolls: number) {
    const s = this.players.get(id);
    if (s && rolls > s.streak) s.streak = rolls;
  }

  /** Net for the night = chips now (or when they left) - (starting chips + rebuys). */
  net(id: string, chipsNow?: number): number {
    const s = this.players.get(id);
    if (!s) return 0;
    return (chipsNow ?? s.chipsAtLeave ?? 0) - s.buyIn;
  }

  /** Play again: wipe everything; the seated players start over with `chips` each. */
  reset(seated: { id: string; name: string }[], chips: number) {
    this.startedAt = null;
    this.hands = 0;
    this.houseBanked = false;
    this.players.clear();
    for (const p of seated) this.join(p.id, p.name, chips);
  }
}
