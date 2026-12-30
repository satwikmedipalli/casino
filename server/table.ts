import { randomUUID } from 'node:crypto';
import { CHAT_MAX, EXTENSIONS_PER_NIGHT, GAMES, HOUSE_ID, HOUSE_NAME, REPORT_REASONS, ROOM_NAME_MAX, SPLITS, TURN_SECS, fmt, isAK47Wild, isReactKind } from '../shared/types';
import type { Action, BankChoice, BJAction, BJResult, BJStep, BJView, Card, ChatMsg, GameId, Pending, Phase, PokerGameId, SeatView, SplitKind, Street, TableView, Target, BJRules, BJSide, BJSideResult, BacRoadCell, BacRules, BacSide, BacSpot, CrapsKey, LastResult, ReactKind, ReportReason, RoundEvent, Confirm, HouseGameId, HouseLimits, LastPick, PokerDealing, RoomSettings, TurnSecs, SecretHit } from '../shared/types';
import { BaccaratRound, cleanBacRules } from './baccarat';
import type { Host, HousePlayer } from './baccarat';
import { CrapsRound } from './craps';
import { bankDraws, botMove, busterPay, cardValue, cleanRules, isBlackjack, perfectPairs, settleHand, shoe, total, twentyOnePlus3 } from './blackjack';
import { newDeck, rankValue } from './cards';
import { FULL_HOUSE, best5Wild, bestHand, bestUsing, bestWild, categoryOf, combinations, triple9Number, worstHand } from './evaluate';
import { SessionStats } from './session';
import { SecretState } from './secret';
import { isBlocked } from './safety';
import type { PlayerFacts, RoundFacts, RoundResultInput, RoundWinnerInput } from './session';
import type { HandScore } from './evaluate';
import type { NightSummary, TournamentResult, TournamentView } from '../shared/types';
import { TOURNAMENT_LEVEL_MINS } from '../shared/types';
import { NightStats, bestTonight, buildSummary } from './night';

const DEFAULT_TURN_SECS: TurnSecs = 30;
// Poker decisions with more to sort out get longer than the table's turn timer.
const PAIRING_TIME = 2;      // 6 Card Omaha: fixing your cards into pairs
const BIG_HAND_TIME = 1.5;   // dropping cards, and betting while you hold 4 or more
const AWAY_TURN_MS = 10_000;
const CONFIRM_MS = 10_000;  // the dealer's Keep/Change limits step
const EXTEND_MS = 30_000;   // one +30s chip
const RUNOUT_MS = 1_500;
const SHOWDOWN_MS = 8_000;
const FOLD_WIN_MS = 8_000; // long enough to decide whether to show your cards
// Poker pacing. Chosen only from public facts: the street, and whether the betting is over (all in).
const DEAL_GAP_MS = 900;       // one hole card to the next…
const DEAL_MAX_MS = 9_500;     // …squeezed so a full deal never runs longer than this
const SHOW_GAP_MS = 1_300;     // showdown: pause before the next player turns their hand over
const SHOW_LAST_MS = 2_300;    // …and before the last one
const SHOW_END_MS = 1_500;     // the last hand is up: a beat before the result (or the runout)
type BoardStreet = 'flop' | 'turn' | 'river';
/** Board cards: hold = face down on the felt, turn = how long it takes to turn over. */
const BOARD_PACE: Record<'betting' | 'allin', Record<BoardStreet, { hold: number; turn: number; slow: 0 | 1 | 2 | 3 }>> = {
  betting: { flop: { hold: 500, turn: 400, slow: 0 }, turn: { hold: 2_000, turn: 900, slow: 1 }, river: { hold: 2_500, turn: 1_300, slow: 2 } },
  allin: { flop: { hold: 1_000, turn: 600, slow: 1 }, turn: { hold: 3_000, turn: 1_300, slow: 2 }, river: { hold: 4_000, turn: 1_800, slow: 3 } },
};
const MAX_PLAYERS = 9;
const MAX_LIMIT = 100_000_000; // house games: the biggest max bet, 1,000,000.00
const CHAT_KEEP = 50;
const CHAT_GAP_MS = 500;
const REACT_MS = 1_200;     // bots react this long after a round
const REPORT_GAP_MS = 2_000; // one report per player every 2s
const REPORTS_MAX = 20; // and this many per player for the party
const REACT_GAP_MS = 2_000; // one reaction per player every 2s (text has its own 0.5s)
const BIG_WIN_X = 10;       // Big win: 10x the big blind (poker) or 10x the table min (house games)
const BJ_SIDE_IDS: BJSide[] = ['pp', 't213', 'buster'];
// Blackjack pacing. Every hold depends only on cards the whole table can already see.
const BJ_DEAL_MS = 900;       // before the first opening card, and for the hole card, which stays face down
// Opening cards land face down and turn by themselves: hold, turn, gap. `big` is the bank's up card, and a
// second card next to an Ace or a ten. Everything shrinks together as seats fill, so 8 players take 18 to 25s.
const BJ_OPEN = { hold: 500, turn: 700, gap: 200 };
const BJ_OPEN_BIG = { hold: 1_700, turn: 900, gap: 200 };
const BJ_OPEN_FULL_PACE = 3;    // up to this many players the pace above is untouched
const BJ_OPEN_SHRINK = 0.064;   // and this much quicker for each one more
const BJ_HOLD_MS = 1_000;     // an ordinary card waits face down this long (a bot, the bank's own pace, or someone away)
const BJ_BIG_HOLD_MS = 2_400; // a card that matters waits longer
const BJ_PEEL_MS = 5_000;     // a person at the table gets this long to peel their card before it turns by itself
const BJ_BIG_PEEL_MS = 7_000;
const BJ_TURN_MS = 900;       // the turn itself
const BJ_BIG_TURN_MS = 1_500;
const BJ_BEAT_MS = 900;       // a breath after a card lands, before play goes on
const BJ_PAUSE_MS = 1_300;    // everyone is done: a pause before the bank plays
const BJ_PEEK_MS = 2_400;     // the bank checks its hole card under an Ace or a ten
const BJ_LAND_MS = 1_300;     // results land one player at a time
const BJ_MATTERS_FROM = 12;   // from this total up, the next card matters
const BJ_DONE_MS = 7_000;

/** How each game differs from Hold'em. Drops happen as each street opens, before its betting. */
interface Rules {
  hole: number;
  drops?: Partial<Record<Street, number>>;
  pairs?: boolean;  // arrange into locked pairs before the flop; drops remove whole pairs
  use?: number;     // showdown uses exactly this many hole cards
  wild?: boolean;
  split?: SplitKind;
}
const RULES: Record<PokerGameId, Rules> = {
  holdem: { hole: 2 },
  irish: { hole: 3, drops: { preflop: 1 } },
  three_card: { hole: 3, use: 2 },
  ak47: { hole: 2, wild: true },
  omaha5: { hole: 5, drops: { preflop: 1, flop: 1, turn: 1 } },
  omaha6: { hole: 6, pairs: true, drops: { flop: 2, turn: 2 } },
  triple9: { hole: 5, split: 'triple9' },
  triple9_custom: { hole: 5, split: 'triple9' },
  double_board: { hole: 4, split: 'double' },
  high_low: { hole: 4, split: 'highlow' },
};

import { GameError } from './errors';
export { GameError };

const isHouseGame = (g: GameId): g is HouseGameId => g === 'blackjack' || g === 'baccarat' || g === 'craps';

interface Player {
  id: string;
  token: string;
  name: string;
  seat: number;
  chips: number;
  connected: boolean;
  leaving: boolean;
  bot: boolean;
  sittingOut: boolean; // joined mid-round: dealt in from the next round
  extUsed: number;     // +30s chips bought tonight
}

const BOT_NAMES = ['Maverick', 'Queenie', 'Lucky', 'Dutch', 'Rio', 'Sly', 'Ace'];
const PRACTICE_CHOOSE_MS = 10 * 60_000;

interface HandPlayer {
  id: string;
  hole: Card[];
  dealt: number;  // hole cards that have reached the player so far
  shown: boolean; // face up for the whole table (runout, showdown, or the player chose to show)
  folded: boolean;
  allIn: boolean;
  bet: number;   // this street
  total: number; // whole hand, used for side pots
  fee: number;   // +30s chips bought this hand: dead money in the main pot
  acted: boolean;
  ready: boolean; // done with the current drop / arrange step
  score?: number;
  scores?: number[]; // split games: one score per half
  names?: string[];
  liveKey?: string;
  liveName?: string;
  handName?: string;
  won: number;
  refund?: number; // chips nobody matched, handed back (not a win)
}

interface Hand {
  game: PokerGameId;
  deck: Card[];
  board: Card[];
  board2: Card[];
  target: Target | null;
  order: string[]; // participant ids in seat order
  hp: Map<string, HandPlayer>;
  street: Street;
  toAct: string | null;
  currentBet: number;
  minRaise: number;
  sbId: string;
  bbId: string;
  runout: boolean; // betting is over with cards to come: the board runs slower
  /** Cards are moving (hole cards, the board, or hands turning over): nobody can act. */
  dealing: PokerDealing | null;
  /** This street's board cards still to come, in order. Server only, never in a view. */
  coming: { board: 0 | 1; card: Card }[];
  pending: Pending | null;
  winners: { id: string; amount: number; handName?: string }[];
}

/** bet = the player's own chips on this hand; free = chips the bank put up (Free Bet doubles and splits). */
interface BJHand { cards: Card[]; bet: number; free: number; doubled: boolean; done: boolean; natural: boolean; splitAces: boolean; surrendered: boolean; result?: BJResult }
interface BJPlayer {
  id: string;
  bet: number | null; // null = hasn't bet yet; 0 = sitting out
  hands: BJHand[];
  insurance: number | null;
  sides: Partial<Record<BJSide, number>>;
  sideResults: BJSideResult[];
  staked: number; // everything this player has put in this round
  net?: number;
  short?: string; // the bank couldn't pay in full: said when this result lands
}
/**
 * One card lying face down on its way over. It is kept off the hand until it has turned, so no total,
 * log line or view can give it away. down -> turning (everyone sees the face) -> it joins the hand.
 */
interface BJTurn {
  n: number;           // counts up, so a late peel never turns the next card
  hand: BJHand | null; // null = the bank's own card
  hole: boolean;
  card: Card;
  by: string | null;   // who may peel it
  big: boolean;
  turning: boolean;
  turnMs: number;
  gapMs: number;       // the breath after it lands
  landed: () => void;  // it joined the hand: say what it made
  next: () => void;    // a beat later: carry on
}
interface BJRound {
  min: number;
  max: number;
  rules: BJRules;
  bankerId: string;
  step: BJStep;
  deck: Card[];
  dealer: Card[];
  holeShown: boolean;
  players: BJPlayer[]; // seat order from the bank's left
  active: { i: number; hand: number } | null;
  turn: BJTurn | null;
  turns: number;
  busy: boolean;       // a card is being dealt or turned: no moves until it has landed
  peeked: boolean;     // the bank checked its hole card: no Blackjack
  /** While results land one by one: who has landed, and everyone's chips from before the payout. */
  landed: Set<string>;
  before: Map<string, number> | null;
  bankNet?: number;
}

export class Room {
  players: Player[] = [];
  hostId = '';
  phase: Phase = 'lobby';
  dealerId: string | null = null;
  private dealerSeat = -1;
  hand: Hand | null = null;
  bj: BJRound | null = null;
  /** Baccarat (and later Craps): a house game run by its own class. */
  house: BaccaratRound | CrapsRound | null = null;
  private bacRoad: BacRoadCell[] = [];
  private hostApi: Host = {
    player: id => (id === HOUSE_ID ? this.bank(id) : this.player(id)),
    say: msg => this.say(msg),
    timed: (ms, fn) => this.timed(ms, fn),
    timeLeft: () => Math.max(0, (this.turnDeadline ?? Date.now()) - Date.now()),
    schedule: (ms, fn) => { this.turnDeadline = null; this.schedule(ms, fn); },
    bot: fn => this.botSchedule(fn),
    finish: ms => { this.phase = 'showdown'; this.turnDeadline = null; this.schedule(ms, () => this.nextHand()); },
    chipStep: 0,
    turnMs: DEFAULT_TURN_SECS * 1000,
    event: e => this.event(e),
    clearEvents: () => { this.events = []; },
    result: r => this.recordResult(r),
    shooterStreak: (id, rolls) => this.stats.shooterStreak(id, rolls),
  };
  handNo = 0;
  log: string[] = [];
  chat: ChatMsg[] = [];
  private chatSeq = 0;
  private lastChat = new Map<string, number>();
  private lastReact = new Map<string, number>();
  /** Who each player has blocked (id -> name, so someone who left stays listed), and the messages they reported. */
  private blocks = new Map<string, Map<string, string>>();
  private reports = new Map<string, { ids: Set<number>; at: number }>();
  /** "This round" feed: the current poker street or house-game phase. */
  events: RoundEvent[] = [];
  /** The previous round's result; survives into the next round. */
  lastResult: LastResult | null = null;
  /** Session stats for End of the night. */
  stats = new NightStats();
  /** index.ts fans reactions out to every socket in the room (bots react through this too). */
  onReaction: ((r: { from: string; kind: ReactKind; at: number }) => void) | null = null;
  /** Secret bets: the locked weekly set + poker win runs (never in view()), and the reveal fan-out. */
  secrets = new SecretState();
  onSecret: ((hit: SecretHit) => void) | null = null;
  private reactTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private turnDeadline: number | null = null;
  private turnTotal = DEFAULT_TURN_SECS * 1000;

  constructor(
    public code: string,
    public startingChips: number,
    public bb: number,
    private onChange: () => void,
  ) {}

  get sb() { return Math.max(1, Math.floor(this.bb / 2)); }

  // ---------- party room: name, host settings, dealer limits ----------

  roomName = 'Party';
  secretBets = { on: false, amount: 100 };
  /** Host setting: null = dealer's choice; otherwise every dealer deals this one game. */
  oneGame: GameId | null = null;
  private turnSecs: TurnSecs = DEFAULT_TURN_SECS;
  /** Every player decision lasts this long (the away timer stays 10s). */
  get turnMs() { return this.turnSecs * 1000; }
  /** The stored min/max (and rules) per house game; the first pick of a night sets them. */
  houseLimits: Partial<Record<HouseGameId, HouseLimits>> = {};
  lastPick: LastPick | null = null;
  /** The dealer's Keep/Change step, between picking a game and the deal. */
  confirm: (Confirm & { target?: number; farthest?: boolean }) | null = null;
  /** index.ts turns this on: before each deal the dealer gets the 10s Keep/Change limits step. */
  confirmLimits = false;

  /** "<Weekday> at <host>'s", from the host's own weekday. */
  nameRoom(weekday?: string) {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const day = days.find(d => d.toLowerCase() === String(weekday ?? '').trim().toLowerCase()) ?? days[new Date().getDay()];
    const host = this.player(this.hostId)?.name ?? 'the host';
    // Trim the host's name so the whole name fits in ROOM_NAME_MAX.
    const room = ROOM_NAME_MAX - `${day} at 's`.length;
    this.roomName = `${day} at ${host.slice(0, room).trim()}'s`;
  }

  rename(by: string, name: string) {
    if (by !== this.hostId) throw new GameError('Only the host can rename the room');
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > ROOM_NAME_MAX) throw new GameError(`Room name: 1 to ${ROOM_NAME_MAX} characters`);
    if (isBlocked(clean)) throw new GameError('That name is not allowed');
    this.roomName = clean;
  }

  settings(by: string, s: { startingChips?: number; turnSecs?: number; bb?: number; secretBets?: { on: boolean; amount: number }; oneGame?: GameId | null }) {
    if (by !== this.hostId) throw new GameError('Only the host can change settings');
    // Check everything first so a bad field changes nothing.
    let chips: number | undefined;
    if (s.startingChips !== undefined) {
      chips = Number(s.startingChips);
      if (!Number.isInteger(chips) || chips < 100 || chips > 1_000_000) throw new GameError('Starting chips: 1.00 to 10000.00');
      // The settings sheet always sends the current value: only a real change is locked after the first hand.
      if (chips !== this.startingChips && (this.phase !== 'lobby' || this.handNo > 0)) throw new GameError('Starting chips can only change before the first hand');
    }
    let secs: TurnSecs | undefined;
    if (s.turnSecs !== undefined) {
      secs = TURN_SECS.find(t => t === Number(s.turnSecs));
      if (!secs) throw new GameError(`Turn timer: ${TURN_SECS.join(', ')} seconds`);
    }
    let bb: number | undefined;
    if (s.bb !== undefined) {
      bb = Number(s.bb);
      if (this.phase !== 'lobby') throw new GameError('The dealer sets the blinds at each deal');
      if (!Number.isInteger(bb) || bb < 2 || bb > (chips ?? this.startingChips)) throw new GameError('Big blind: 0.02 up to the starting chips');
    }
    let secret: { on: boolean; amount: number } | undefined;
    if (s.secretBets !== undefined) {
      const amount = Math.floor(Number(s.secretBets?.amount));
      secret = { on: !!s.secretBets?.on, amount: Math.max(1, Math.min(100_000, Number.isFinite(amount) ? amount : this.secretBets.amount)) };
    }
    let one: GameId | null | undefined;
    if (s.oneGame !== undefined) {
      if (s.oneGame === null) one = null;
      else {
        const g = GAMES.find(x => x.id === s.oneGame && x.ready);
        if (!g) throw new GameError('Pick a game for One game');
        if (this.tournament.on && isHouseGame(g.id)) throw new GameError('A tournament is poker only');
        one = g.id;
      }
    }
    if (chips !== undefined && chips !== this.startingChips) {
      this.startingChips = chips;
      for (const p of this.players) p.chips = chips;
      this.stats.reset(this.players, chips);
      this.say(`Starting chips are now ${fmt(chips)}`);
    }
    if (secs !== undefined) { this.turnSecs = secs; this.hostApi.turnMs = this.turnMs; }
    if (bb !== undefined) this.bb = bb;
    else if (this.bb > this.startingChips) this.bb = this.startingChips; // never a big blind above the stack
    if (secret) this.secretBets = secret;
    if (one !== undefined && one !== this.oneGame) {
      this.oneGame = one;
      this.say(one ? `Host set one game: ${GAMES.find(g => g.id === one)!.name}` : "Host set dealer's choice");
    }
  }

  /** The dealer answers the limits step: Keep deals with the stored limits, Change sets new ones and deals. */
  limits(by: string, keep: boolean, change?: { bb?: number; min?: number; max?: number } & BankChoice) {
    const c = this.confirm;
    if (!c || this.phase !== 'choosing') throw new GameError('Nothing to confirm right now');
    if (by !== this.chooserId) throw new GameError('Only the dealer sets the limits');
    if (keep) return this.dealConfirmed();
    if (c.game === 'blackjack' || c.game === 'baccarat' || c.game === 'craps') {
      const stored = this.houseLimits[c.game]!;
      const min = Number(change?.min ?? stored.min);
      const max = Number(change?.max ?? stored.max);
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) throw new GameError('Set a min bet, and a max bet at least as big');
      // The start checks the house has the max; store only once it deals.
      const asked = change?.noDealer !== undefined || change?.botHouse !== undefined;
      const { noDealer, botHouse } = asked ? change! : stored;
      this.deal(c.game, undefined, undefined, { min, max, rules: stored.rules, noDealer, botHouse });
      return;
    }
    const bb = Number(change?.bb);
    if (!Number.isInteger(bb) || bb < 2 || bb > this.startingChips) throw new GameError(`Big blind: 0.02 to ${fmt(this.startingChips)}`);
    this.bb = bb;
    this.dealConfirmed();
  }

  /** Why this game can't be dealt to everyone who would play right now, or null if it fits. */
  private tooMany(game: GameId): string | null {
    const info = GAMES.find(g => g.id === game)!;
    const playing = this.players.filter(p => p.chips > 0 && !p.leaving && !p.sittingOut).length;
    return playing > info.maxPlayers ? `${info.name} fits at most ${info.maxPlayers} players` : null;
  }

  /** Something the whole table should read: the log and a line in the chat. */
  private tell(msg: string) {
    this.say(msg);
    this.postChat(null, { text: msg, system: true });
  }

  /** Keep (or no answer in 10s): deal with the stored limits. A house that can no longer cover its max falls back to Hold'em. */
  private dealConfirmed(timedOut = false) {
    const c = this.confirm!;
    // People can sit down while the dealer is deciding: one deck only goes so far.
    const full = this.tooMany(c.game);
    if (full) {
      this.confirm = null;
      this.tell(`${full}: dealing Hold'em instead`);
      return this.deal('holdem');
    }
    try {
      this.deal(c.game, c.target, c.farthest);
    } catch (e) {
      if (!timedOut) throw e;
      this.confirm = null;
      this.say(`${GAMES.find(g => g.id === c.game)?.name} can't deal with those limits: Hold'em instead`);
      this.deal('holdem');
    }
  }

  /** Buy +30s on your own decision (Craps: the shooter's betting window): costs the small blind (into the pot) or the table min (to the house). */
  extend(id: string) {
    const p = this.player(id);
    const why = this.extendBlock(id);
    if (!p || why) throw new GameError(why ?? 'Not at this table');
    const cost = this.extendCost()!;
    p.chips -= cost;
    p.extUsed++;
    if (this.hand) this.hand.hp.get(id)!.fee += cost;
    else {
      const owner = this.houseOwner()!;
      if (owner === HOUSE_ID) this.stats.houseMoved(id, -cost);
      else this.player(owner)!.chips += cost;
      this.houseFees.set(id, (this.houseFees.get(id) ?? 0) + cost);
    }
    this.rearm(EXTEND_MS);
    this.say(`${p.name} buys 30 more seconds for ${fmt(cost)}`);
  }

  /** +30s fees paid to the bank/house this round; recordResult folds them into the round's nets. */
  private houseFees = new Map<string, number>();

  /** Why you can't buy +30s right now, or null if you can. */
  private extendBlock(id: string): string | null {
    const p = this.player(id);
    if (!p || p.bot) return 'Not at this table';
    if (this.phase !== 'playing' || !this.turnDeadline || !this.timerFn) return 'No clock to extend right now';
    if (!this.waitingOn(id)) return "You can only extend your own turn";
    if (p.extUsed >= EXTENSIONS_PER_NIGHT) return 'No extensions left tonight';
    if (p.chips <= this.extendCost()!) return 'Not enough chips';
    return null;
  }

  private extendCost(): number | null {
    if (this.hand) return this.sb;
    if (this.bj) return this.bj.min;
    if (this.house) return this.house.min;
    return null;
  }

  /** Who gets a house-game extension fee: the bank / house (HOUSE_ID with no dealer). */
  private houseOwner(): string | null {
    return this.bj?.bankerId ?? this.house?.bankerId ?? null;
  }

  /** Is the server waiting on this player's own decision right now? */
  private waitingOn(id: string): boolean {
    const h = this.hand;
    if (h) return h.toAct === id;
    const bj = this.bj;
    if (bj) {
      const y = bj.players.find(z => z.id === id);
      if (!y) return false;
      if (bj.step === 'bet') return y.bet === null;
      if (bj.step === 'insurance') return y.insurance === null;
      if (bj.step === 'play') return !bj.busy && !!bj.active && bj.players[bj.active.i] === y;
      return false;
    }
    return this.house?.waiting(id) ?? false;
  }

  /** Push the running step timer back: whatever was left, plus ms. */
  private rearm(ms: number) {
    const fn = this.timerFn!;
    const left = Math.max(0, (this.turnDeadline ?? Date.now()) - Date.now());
    const total = this.turnTotal;
    this.schedule(left + ms, fn);
    this.turnDeadline = Date.now() + left + ms;
    this.turnTotal = Math.max(total, left + ms);
  }

  /** Practice tables: bots fill the seats and the human picks every game. */
  practice = false;
  chooserId: string | null = null;
  /** B5: End of the night summary; set while phase is 'night_over'. */
  summary: NightSummary | null = null;
  private botTimer: NodeJS.Timeout | null = null;

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.reactTimer) clearTimeout(this.reactTimer);
    this.timer = null;
    this.botTimer = null;
    this.reactTimer = null;
    // The party is over: nothing said at this table is kept.
    this.chat = [];
    this.blocks.clear();
    this.reports.clear();
  }

  addBots(count: number) {
    for (const name of BOT_NAMES.slice(0, Math.max(1, Math.min(7, count)))) {
      const b = this.addPlayer(name);
      b.bot = true;
    }
  }

  // ---------- seating ----------

  addPlayer(name: string): Player {
    if (this.players.length >= MAX_PLAYERS) throw new GameError('Table is full');
    if (isBlocked(name)) throw new GameError('That name is not allowed');
    const used = new Set(this.players.map(p => p.seat));
    let seat = 0;
    while (used.has(seat)) seat++;
    const p: Player = {
      id: randomUUID(), token: randomUUID(), name: name.trim().slice(0, 14) || 'Player',
      seat, chips: this.startingChips, connected: true, leaving: false, bot: false,
      // Mid-round joiners watch until the round is over.
      sittingOut: this.phase === 'playing' || this.phase === 'showdown', extUsed: 0,
    };
    this.players.push(p);
    this.players.sort((a, b) => a.seat - b.seat);
    this.stats.join(p.id, p.name, p.chips);
    if (!this.hostId) this.hostId = p.id;
    this.say(`${p.name} sat down`);
    return p;
  }

  /** Anyone can join a party at any time (sitting out mid-round); practice tables only take back their own player. */
  checkJoin(token?: string) {
    if (this.practice && !(token && this.byToken(token))) throw new GameError("That's a practice table");
    if (this.tournamentRunning && !(token && this.byToken(token))) throw new GameError('A tournament is under way at this table: join the next night');
  }

  byToken(token: string) { return this.players.find(p => p.token === token); }
  player(id: string) { return this.players.find(p => p.id === id); }

  /** Someone is here. Bots are always "connected", so they do not count. */
  get occupied() { return this.players.some(p => p.connected && !p.bot); }

  setConnected(id: string, connected: boolean) {
    const p = this.player(id);
    if (!p) return;
    p.connected = connected;
    // Don't make everyone wait 40s on someone whose phone went to sleep.
    if (connected || this.phase !== 'playing') return;
    if (this.house?.kind === 'baccarat') this.house.away(id);
    if (this.hand?.toAct === id
      || (this.bj?.active && !this.bj.busy && this.bj.players[this.bj.active.i].id === id)) this.hurry(AWAY_TURN_MS);
  }

  /** Cut the running clock down to ms. It only ever gets shorter, so dropping out and back in never buys time. */
  private hurry(ms: number) {
    const fn = this.timerFn;
    if (!fn || !this.turnDeadline || this.turnDeadline - Date.now() <= ms) return;
    this.timed(ms, fn);
  }

  leave(id: string) {
    const p = this.player(id);
    if (!p) return;
    const house = this.house;
    if (house && (this.phase === 'playing' || this.phase === 'showdown') && house.inRound(id)) {
      // Stay seated until the round settles; anything still waiting on you goes ahead without you.
      p.leaving = true;
      if (this.phase === 'playing') house.leave(id);
      this.say(`${p.name} left`);
      if (this.hostId === id) this.hostId = this.players.find(q => !q.leaving)?.id ?? '';
      return;
    }
    const bj = this.bj;
    if (bj && (this.phase === 'playing' || this.phase === 'showdown') && (bj.bankerId === id || bj.players.some(y => y.id === id))) {
      // Stay seated until the round settles (the bank's chips still pay out); stand on anything left.
      p.leaving = true;
      const y = bj.players.find(z => z.id === id);
      if (y && bj.step === 'bet' && y.bet === null) this.bjBet(id, 0);
      else {
        for (const hand of y?.hands ?? []) hand.done = true;
        if (y && bj.step === 'insurance' && y.insurance === null) this.bjInsure(id, false);
        // Their card is face down on the table: turn it now and play on from there.
        else if (bj.turn?.by === id) this.bjFlip();
        else if (y && bj.step === 'play' && !bj.busy && bj.active && bj.players[bj.active.i] === y) this.bjNext();
      }
      this.say(`${p.name} left`);
      if (this.hostId === id) this.hostId = this.players.find(q => !q.leaving)?.id ?? '';
      return;
    }
    const h = this.hand;
    const x = h?.hp.get(id);
    if (h && x && (this.phase === 'playing' || this.phase === 'showdown')) {
      p.leaving = true;
      // Once the showdown has started the hand is decided: leaving can't fold it.
      if (this.phase === 'playing' && !x.folded && h.street !== 'showdown') {
        if (h.toAct === id) this.act(id, 'fold');
        else {
          x.folded = true;
          this.say(`${p.name} folds`);
          this.event({ who: id, kind: 'fold' });
          const live = this.live();
          if (live.length === 1) this.winByFold(live[0]);
          else if (h.pending && live.every(l => l.ready)) this.finishPending();
        }
      }
    } else {
      this.stats.left(id, p.chips);
      this.players = this.players.filter(q => q.id !== id);
      if (this.phase === 'choosing' && this.dealerId === id) this.nextHand();
    }
    this.say(`${p.name} left`);
    if (this.hostId === id) this.hostId = this.players.find(q => !q.leaving)?.id ?? '';
  }

  rebuy(id: string) {
    const p = this.player(id);
    if (!p) return;
    const x = this.hand?.hp.get(id);
    if (this.phase === 'playing' && x && !x.folded) throw new GameError('Finish this hand first');
    if (this.phase === 'playing' && this.bj && (this.bj.players.some(y => y.id === id && y.staked > 0) || this.bj.bankerId === id)) throw new GameError('Finish this hand first');
    if (this.phase === 'playing' && this.house && this.house.staked(id) > 0) throw new GameError('Finish this round first');
    if (this.phase === 'night_over') throw new GameError('The night is over');
    if (this.tournamentRunning) throw new GameError('No rebuys in a tournament');
    if (p.chips > 0) throw new GameError('You still have chips');
    p.chips = this.startingChips;
    this.stats.rebuy(id, this.startingChips);
    this.say(`${p.name} rebought for ${fmt(this.startingChips)}`);
  }

  // ---------- chat ----------

  sendChat(id: string, text?: string) {
    const p = this.player(id);
    if (!p) return;
    const now = Date.now();
    if (now - (this.lastChat.get(id) ?? -Infinity) < CHAT_GAP_MS) throw new GameError('Slow down');
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    if (!clean) return;
    // Blocked text is dropped here: never stored, logged or broadcast.
    this.lastChat.set(id, now); // set first so blocked retries are rate-limited too
    if (isBlocked(clean)) throw new GameError('Message not allowed');
    this.postChat(p, { text: clean });
  }

  /** A reaction: checked, limited to one per 2s, logged in chat. index.ts broadcasts the returned event. */
  react(id: string, kind: ReactKind): { from: string; kind: ReactKind; at: number } {
    const p = this.player(id);
    if (!p) throw new GameError('Not at this table');
    if (!isReactKind(kind)) throw new GameError('Unknown reaction');
    const now = Date.now();
    if (now - (this.lastReact.get(id) ?? -Infinity) < REACT_GAP_MS) throw new GameError('Slow down');
    this.lastReact.set(id, now);
    this.postChat(p, { reaction: kind });
    return { from: id, kind, at: now };
  }

  /** Report someone else's message. index.ts writes the returned facts to the server log; the table keeps only the id. */
  report(id: string, msgId: number, reason: ReportReason): { table: string; time: string; reason: ReportReason; reported: string; message: string } {
    if (!this.player(id)) throw new GameError('Not at this table');
    if (typeof reason !== 'string' || !Object.hasOwn(REPORT_REASONS, reason)) throw new GameError('Pick a reason');
    const m = this.chat.find(x => x.id === msgId);
    if (!m || !m.text || m.system) throw new GameError('That message is gone');
    if (m.from === id) throw new GameError('That message is yours');
    const r = this.reports.get(id) ?? { ids: new Set<number>(), at: -Infinity };
    if (r.ids.has(m.id)) throw new GameError('Already reported');
    const now = Date.now();
    if (now - r.at < REPORT_GAP_MS) throw new GameError('Slow down');
    if (r.ids.size >= REPORTS_MAX) throw new GameError('No more reports at this table');
    r.ids.add(m.id);
    r.at = now;
    this.reports.set(id, r);
    return { table: this.code, time: new Date(now).toISOString(), reason, reported: m.name, message: m.text };
  }

  /** Block (or unblock) a player for the rest of the party. Only the blocker's own view changes. */
  block(id: string, other: string, on: boolean) {
    if (!this.player(id)) throw new GameError('Not at this table');
    const mine = this.blocks.get(id) ?? new Map<string, string>();
    if (!on) { mine.delete(other); return; }
    if (other === id) throw new GameError("You can't block yourself");
    // Someone who has left can still have messages in the log.
    const name = this.player(other)?.name ?? this.chat.find(m => m.from && m.from === other)?.name;
    if (!name) throw new GameError('That player is gone');
    mine.set(other, name);
    this.blocks.set(id, mine);
  }

  /** Has `id` blocked `other`? index.ts asks before it fans out a reaction. */
  hasBlocked(id: string, other: string): boolean { return !!this.blocks.get(id)?.has(other); }

  private postChat(p: Player | null, body: { text?: string; reaction?: ReactKind; system?: boolean }) {
    this.chat.push({ id: ++this.chatSeq, from: p?.id ?? '', name: p?.name ?? '', ...body });
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
  }

  /** Practice bots sometimes gloat or sulk after a decent pot. */
  private botReact(byFold: boolean) {
    if (!this.practice || Math.random() < 0.5) return;
    const h = this.hand!;
    const big = this.bb * 4;
    const options: [string, ReactKind[]][] = [];
    for (const w of h.winners) {
      if (this.player(w.id)?.bot && w.amount >= big) options.push([w.id, byFold ? ['bluff', 'shipit'] : ['ggez', 'shipit', 'fish']]);
    }
    if (!byFold) for (const x of h.hp.values()) {
      if (!x.won && x.total >= big && this.player(x.id)?.bot) options.push([x.id, ['tilt', 'cry', 'lucky']]);
    }
    this.queueReact(options);
  }

  private queueReact(options: [string, ReactKind[]][]) {
    if (!options.length) return;
    const [id, kinds] = options[Math.floor(Math.random() * options.length)];
    if (this.reactTimer) clearTimeout(this.reactTimer);
    this.reactTimer = setTimeout(() => {
      this.reactTimer = null;
      const p = this.player(id);
      if (!p) return;
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const at = Date.now();
      this.lastReact.set(id, at);
      this.postChat(p, { reaction: kind });
      this.onReaction?.({ from: id, kind, at });
      this.onChange();
    }, REACT_MS);
    this.reactTimer.unref?.();
  }

  // ---------- round results, Big win, session stats ----------

  private event(e: RoundEvent) { this.events.push(e); }

  /**
   * Every game calls this once when a round settles: it sets lastResult (with the Big win ids),
   * updates the session stats, posts the chat system line and runs the secret-bet check.
   */
  recordResult(r: RoundResultInput) {
    if (r.houseId === HOUSE_ID) {
      // No dealer: book each player's result against the table, then keep it out of anything about players.
      // (+30s fees were booked when they were paid.)
      const { [HOUSE_ID]: _house, ...facts } = r.facts;
      const players = Object.entries(r.nets).filter(([id]) => id !== HOUSE_ID);
      for (const [id, n] of players) this.stats.houseMoved(id, n);
      r = { ...r, facts, winners: r.winners.filter(w => w.id !== HOUSE_ID), played: r.played ?? players.map(([id]) => id) };
    }
    if (r.houseId !== undefined && this.houseFees.size) {
      // +30s fees went from the payer to the bank/house during the round.
      const nets = { ...r.nets };
      for (const [id, fee] of this.houseFees) {
        nets[id] = (nets[id] ?? 0) - fee;
        nets[r.houseId] = (nets[r.houseId] ?? 0) + fee;
      }
      r = { ...r, nets };
    }
    this.houseFees.clear();
    const big = new Set<string>();
    if (r.houseId !== undefined) {
      const min = r.min ?? this.bb;
      for (const [id, n] of Object.entries(r.nets)) if (id !== HOUSE_ID && n >= BIG_WIN_X * min) big.add(id);
    } else {
      for (const w of r.winners) if ((w.counted ?? w.amount) >= BIG_WIN_X * this.bb || w.highHand) big.add(w.id);
    }
    this.lastResult = {
      handNo: this.handNo,
      game: r.game,
      winners: r.winners.map(({ counted: _c, highHand: _h, ...w }) => w),
      nets: { ...r.nets },
      big: [...big],
      ...(r.foldWin ? { foldWin: true } : {}),
      ...(r.pots ? { pots: r.pots } : {}),
    };
    this.stats.roundPlayed(r.played ?? Object.keys(r.nets));
    for (const [id, f] of Object.entries(r.facts)) {
      if (f.showdown && f.highScore !== undefined && f.highScore >= 0) {
        this.stats.bestHand(id, { score: f.highScore, name: f.highName ?? '', cards: f.highCards ?? [], handNo: this.handNo });
      }
    }
    const tonight = bestTonight(this.stats, this.handNo);
    if (tonight.length) this.lastResult.bestTonight = tonight;
    this.postChat(null, { text: this.resultLine(r), system: true });
    this.checkSecrets(r);
  }

  /** Secret bets: pays any live bet this round hit (reads r.facts) and announces it. */
  private checkSecrets(r: RoundResultInput) {
    for (const { hit } of this.secrets.check(this, r)) {
      const who = hit.payers.length >= 2 ? 'everyone' : hit.payers.length === 1 ? this.nameOf(hit.payers[0]) : 'nobody';
      this.postChat(null, { text: `SECRET BET · ${hit.name} · ${hit.hitterName} hit it · ${who} pays ${fmt(hit.amount)}`, system: true });
      this.onSecret?.(hit);
    }
  }

  private nameOf(id: string) { return this.player(id)?.name ?? this.stats.players.get(id)?.name ?? '?'; }

  /** "Hand 13 · Priya won 3.20 with Two Pair" or "Hand 14 · Blackjack · Rohan +1.20, Priya +1.00 / bank −2.20". */
  private resultLine(r: RoundResultInput): string {
    const head = `Hand ${this.handNo}`;
    const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `\u2212${fmt(-n)}` : 'even');
    if (r.houseId !== undefined) {
      const game = GAMES.find(g => g.id === r.game)?.name ?? r.game;
      const players = Object.entries(r.nets).filter(([id]) => id !== r.houseId).map(([id, n]) => `${this.nameOf(id)} ${signed(n)}`);
      const label = r.game === 'blackjack' ? 'bank' : 'house';
      return `${head} · ${game} · ${players.join(', ') || 'no bets'} / ${label} ${signed(r.nets[r.houseId] ?? 0)}`;
    }
    const parts = r.winners.map(w => `${this.nameOf(w.id)} won ${fmt(w.amount)}${w.handName && !r.foldWin ? ` with ${w.handName}` : ''}`);
    return `${head} · ${parts.join(' · ')}`;
  }

  /**
   * Play again: everyone back to the starting chips; stats, hand count, result, feed and chat wiped.
   * End of the night calls this; per-night extras (e.g. extension chips) reset here too.
   */
  resetNight() {
    this.players = this.players.filter(p => !p.leaving);
    for (const p of this.players) { p.chips = this.startingChips; p.extUsed = 0; }
    this.stats.reset(this.players, this.startingChips);
    this.handNo = 0;
    this.lastResult = null;
    this.events = [];
    this.chat = [];
    this.lastChat.clear();
    this.lastReact.clear();
    this.secrets.resetStreaks();
  }

  // ---------- End of the night (B5) ----------

  /** The host asked to end the night mid-round: it ends as soon as this round settles. */
  nightEnding = false;
  private nightTz = 0;

  /**
   * Host only, party tables only. Between rounds the table freezes at once; mid-round the
   * round finishes first (stakes are in play), then the table freezes instead of dealing on.
   */
  endNight(by: string, tz?: number) {
    if (by !== this.hostId) throw new GameError('Only the host can end the night');
    if (this.practice) throw new GameError('Practice tables have no end of the night');
    if (this.phase === 'night_over') throw new GameError('The night is already over');
    if (this.stats.startedAt === null) throw new GameError('Play a round first');
    this.nightTz = Number.isInteger(tz) && Math.abs(tz!) <= 14 * 60 ? tz! : 0;
    if (this.phase === 'playing') {
      if (this.nightEnding) throw new GameError('The night ends after this round');
      this.nightEnding = true;
      this.say('The night ends after this round');
      return;
    }
    this.freezeNight();
  }

  /** Stop everything and show the summary. Chips are all settled when this runs. */
  private freezeNight() {
    for (const p of this.players) if (p.leaving) this.stats.left(p.id, p.chips);
    this.players = this.players.filter(p => !p.leaving);
    if (!this.player(this.hostId)) this.hostId = this.players[0]?.id ?? '';
    if (this.timer) clearTimeout(this.timer);
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.reactTimer) clearTimeout(this.reactTimer);
    this.timer = null;
    this.timerFn = null;
    this.botTimer = null;
    this.reactTimer = null;
    this.turnDeadline = null;
    this.nightEnding = false;
    this.hand = null;
    this.bj = null;
    this.house = null;
    this.dealerId = null;
    this.chooserId = null;
    this.events = [];
    this.phase = 'night_over';
    this.summary = buildSummary({
      stats: this.stats,
      chipsNow: new Map(this.players.map(p => [p.id, p.chips])),
      hostName: this.player(this.hostId)?.name ?? 'the table',
      endedAt: Date.now(),
      tz: this.nightTz,
    });
    if (this.tStartedAt !== null) {
      // Ended by the host before one player was left: no winner, places by chips (then who went out last).
      this.summary.tournament = this.tResult ?? {
        winner: null,
        places: [
          ...[...this.players].sort((a, b) => b.chips - a.chips).filter(p => !this.tOut.includes(p.id)).map(p => p.id),
          ...[...this.tOut].reverse(),
        ].map((id, i) => ({ id, name: this.tNames.get(id) ?? 'Someone', place: i + 1 })),
      };
    }
    this.say("That's the night");
    this.onNightOver?.(this.summary);
  }

  /** The time zone the host ended the night in (for the league's month). */
  get endedTz() { return this.nightTz; }

  // ---------- Leagues ----------

  /** The league this table plays for, set by the host in the lobby. */
  league: { code: string; name: string } | null = null;
  /** Player id -> league member id, for everyone counted in tonight's league night. */
  leagueLinks = new Map<string, string>();
  /** How saving the finished night to the league went (index.ts sets it). */
  leagueSave: 'saving' | 'saved' | 'failed' | 'too_few' | null = null;
  /** index.ts saves the night to the league. Called once, when the night freezes. */
  onNightOver: ((sm: NightSummary) => void) | null = null;

  /** Host, in the lobby: play this table for a league (index.ts checked the host belongs to it), or for none. */
  setLeague(by: string, league: { code: string; name: string } | null) {
    if (by !== this.hostId) throw new GameError('Only the host picks the league');
    if (this.practice) throw new GameError('Practice tables are not league nights');
    if (this.phase !== 'lobby') throw new GameError('Pick the league before the first hand');
    if (league?.code !== this.league?.code) this.leagueLinks.clear();
    this.league = league;
    this.say(league ? `Tonight counts for ${league.name}` : 'Tonight is not a league night');
  }

  /** Count a player in tonight's league night (index.ts checked their league key). */
  linkLeague(playerId: string, code: string, memberId: string) {
    if (!this.player(playerId)) throw new GameError('Not at this table');
    if (!this.league || this.league.code !== code) throw new GameError('This table is not playing for that league');
    for (const [pid, mid] of this.leagueLinks) if (mid === memberId && pid !== playerId) throw new GameError('That league member is already at this table');
    this.leagueLinks.set(playerId, memberId);
  }

  /** The night's results for the league: members only, best first (net, or finishing place in a tournament). */
  leagueResults(sm: NightSummary): { memberId: string; net: number; place: number }[] {
    const order = sm.tournament ? sm.tournament.places.map(p => ({ id: p.id, net: 0 })) : sm.ranking.map(r => ({ id: r.id, net: r.net }));
    // A tournament the host ended early has no winner: places start at 2, so nobody gets the trophy.
    const first = sm.tournament && !sm.tournament.winner ? 2 : 1;
    const rows: { memberId: string; net: number; place: number }[] = [];
    for (const o of order) {
      const memberId = this.leagueLinks.get(o.id);
      if (memberId) rows.push({ memberId, net: o.net, place: rows.length + first });
    }
    return rows;
  }

  // ---------- Tournaments ----------

  /** Host setting: everyone starts even, poker only, no rebuys, blinds rise every levelMins. */
  tournament = { on: false, levelMins: 10 };
  private tStartedAt: number | null = null;
  private tBaseBb = 0;
  /** Player ids in the order they went out, and everyone's name (players who left are gone from this.players). */
  private tOut: string[] = [];
  private tNames = new Map<string, string>();
  private tResult: TournamentResult | null = null;

  get tournamentRunning() { return this.tournament.on && this.tStartedAt !== null && this.phase !== 'night_over'; }

  setTournament(by: string, on: boolean, levelMins?: number) {
    if (by !== this.hostId) throw new GameError('Only the host sets up a tournament');
    if (this.practice) throw new GameError('Practice tables have no tournaments');
    if (this.phase !== 'lobby' || this.handNo > 0) throw new GameError('Set up the tournament before the first hand');
    const mins = levelMins === undefined ? this.tournament.levelMins : TOURNAMENT_LEVEL_MINS.find(m => m === Number(levelMins));
    if (!mins) throw new GameError(`Blinds go up every ${TOURNAMENT_LEVEL_MINS.join(', ')} minutes`);
    this.tournament = { on: !!on, levelMins: mins };
    // A tournament is poker only: a house game set as "one game" goes back to dealer's choice.
    if (on && this.oneGame && isHouseGame(this.oneGame)) this.oneGame = null;
    this.say(on ? `Tournament on: blinds go up every ${mins} minutes, no rebuys` : 'Tournament off');
  }

  /** Blind level (0 = the starting blinds) and its big blind: 1.5x per level, never above the starting stack. */
  private tLevel(now = Date.now()) {
    if (this.tStartedAt === null) return 0;
    return Math.max(0, Math.floor((now - this.tStartedAt) / (this.tournament.levelMins * 60_000)));
  }
  private tBb(level: number) {
    return Math.min(this.startingChips, Math.max(2, Math.round(this.tBaseBb * 1.5 ** level)));
  }

  /** Mark everyone who just ran out of chips (or left with chips in play) as out, in seat order. */
  private tMarkOut() {
    for (const p of this.players) if ((p.chips <= 0 || p.leaving) && !this.tOut.includes(p.id)) this.tOut.push(p.id);
  }

  /** Last one with chips wins: freeze the night with the trophy. Returns true when it ended. */
  private tFinishIfDone(): boolean {
    const alive = this.players.filter(p => p.chips > 0 && !p.leaving && !this.tOut.includes(p.id));
    if (alive.length > 1) return false;
    const winner = alive[0] ?? this.player(this.tOut[this.tOut.length - 1] ?? '');
    const order = [...(winner ? [winner.id] : []), ...[...this.tOut].reverse().filter(id => id !== winner?.id)];
    this.tResult = {
      winner: winner ? { id: winner.id, name: winner.name } : null,
      places: order.map((id, i) => ({ id, name: this.tNames.get(id) ?? this.player(id)?.name ?? 'Someone', place: i + 1 })),
    };
    if (winner) this.tell(`${winner.name} wins the tournament!`);
    this.freezeNight();
    return true;
  }

  private tournamentView(): TournamentView | null {
    if (!this.tournament.on) return null;
    const now = Date.now();
    const level = this.tLevel(now);
    const running = this.tStartedAt !== null;
    return {
      levelMins: this.tournament.levelMins,
      running,
      level: level + 1,
      bb: running ? this.tBb(level) : this.bb,
      nextBb: running ? this.tBb(level + 1) : Math.min(this.startingChips, Math.round(this.bb * 1.5)),
      nextInMs: running ? this.tStartedAt! + (level + 1) * this.tournament.levelMins * 60_000 - now : null,
      out: [...this.tOut],
    };
  }

  /** Host only, after the night ends: same code and players, everyone back to the starting chips. */
  playAgain(by: string) {
    if (by !== this.hostId) throw new GameError('Only the host can start a new night');
    if (this.phase !== 'night_over') throw new GameError('End the night first');
    if (this.tStartedAt !== null) this.bb = this.tBaseBb;
    this.tStartedAt = null;
    this.tOut = [];
    this.tResult = null;
    this.leagueSave = null;
    this.resetNight();
    this.summary = null;
    this.nightEnding = false;
    this.bacRoad = [];
    this.houseLimits = {};
    this.lastPick = null;
    this.confirm = null;
    for (const p of this.players) p.sittingOut = false;
    this.dealerSeat = -1;
    this.dealerId = null;
    this.chooserId = null;
    this.turnDeadline = null;
    this.phase = 'lobby';
    this.say('New night: everyone is back to ' + fmt(this.startingChips));
  }

  // ---------- flow ----------

  start(by: string) {
    if (by !== this.hostId) throw new GameError('Only the host can start');
    if (this.phase !== 'lobby') throw new GameError('Already started');
    const eligible = this.players.filter(p => p.chips > 0 && !p.leaving);
    if (eligible.length < 2) throw new GameError('Need at least 2 players');
    if (this.tournament.on && this.tStartedAt === null) {
      // The clock starts with the first deal; a restart after everyone stepped away keeps it running.
      this.tStartedAt = Date.now();
      this.tBaseBb = this.bb;
      this.tOut = [];
      this.tResult = null;
      this.tNames = new Map(this.players.map(p => [p.id, p.name]));
      this.say(`Tournament: blinds ${fmt(this.sb)}/${fmt(this.bb)}, up every ${this.tournament.levelMins} minutes. Last one with chips wins`);
    }
    this.stats.start();
    this.secrets.lock();
    const first = eligible[Math.floor(Math.random() * eligible.length)];
    this.dealerSeat = first.seat;
    this.beginChoosing(first);
  }

  choose(by: string, game: GameId, target?: number, farthest?: boolean, limits?: { min: number; max: number; rules?: Partial<BJRules> } & BankChoice,
    bac?: { min: number; max: number; rules?: Partial<BacRules> } & BankChoice,
    craps?: { min: number; max: number } & BankChoice) {
    if (this.phase !== 'choosing') throw new GameError('Not choosing right now');
    if (by !== this.chooserId) throw new GameError('Only the dealer picks the game');
    if (this.confirm) throw new GameError('Keep or change the limits first');
    const info = GAMES.find(g => g.id === game);
    if (!info?.ready) throw new GameError('That game is coming soon');
    if (this.oneGame && game !== this.oneGame) throw new GameError(`Host set one game: ${GAMES.find(g => g.id === this.oneGame)!.name}`);
    if (this.tournamentRunning && isHouseGame(game)) throw new GameError('A tournament is poker only');
    const full = this.tooMany(game);
    if (full) throw new GameError(full);
    if (game === 'triple9_custom') {
      const value = Number(target);
      if (!Number.isInteger(value) || value < 0 || value > 999) throw new GameError('Pick a number from 0 to 999');
    }
    if (isHouseGame(game)) {
      const cfg = game === 'blackjack' ? limits : game === 'baccarat' ? bac : craps;
      // The setup sheet (first pick of the night, or a full re-setup): store it and deal now.
      if (cfg) return this.deal(game, undefined, undefined, cfg);
      if (!this.houseLimits[game]) throw new GameError(`Set up the ${info.name} table first`);
    }
    if (this.needsConfirm()) return this.askLimits(game, target, farthest);
    this.deal(game, target, farthest);
  }

  /** The 10s Keep/Change step: only for a human dealer (bots keep), and only where index.ts turned it on. */
  private needsConfirm() {
    if (!this.confirmLimits) return false;
    if (this.tournamentRunning) return false; // the blinds are on the clock
    if (this.player(this.chooserId ?? '')?.bot) return false;
    if (this.practice && this.player(this.dealerId ?? '')?.bot) return false;
    return true;
  }

  private askLimits(game: GameId, target?: number, farthest?: boolean) {
    const stored = isHouseGame(game) ? this.houseLimits[game] : undefined;
    const c: NonNullable<Room['confirm']> = {
      game, deadlineMs: Date.now() + CONFIRM_MS,
      ...(stored ? { min: stored.min, max: stored.max, noDealer: !!stored.noDealer, botHouse: !!stored.botHouse } : { bb: this.bb }),
      ...(game === 'triple9_custom' ? { target: Number(target), farthest: !!farthest } : {}),
    };
    this.confirm = c;
    this.turnDeadline = c.deadlineMs;
    this.turnTotal = CONFIRM_MS;
    this.schedule(CONFIRM_MS, () => { if (this.confirm === c && this.phase === 'choosing') this.dealConfirmed(true); });
  }

  /**
   * Deal the picked game. House games use cfg (from the setup sheet or a limits change) or the stored limits,
   * and store what dealt. Every deal is remembered for "Same again".
   */
  private deal(game: GameId, target?: number, farthest?: boolean, cfg?: HouseLimits) {
    const full = this.tooMany(game);
    if (full) throw new GameError(full);
    if (isHouseGame(game)) {
      const use = cfg ?? this.houseLimits[game];
      if (!use) throw new GameError('Set up the table first');
      const bank = this.cleanBank(use);
      let rules: unknown = {};
      if (game === 'blackjack') { this.startBlackjack(this.chooserId!, { ...use, rules: use.rules as Partial<BJRules> }); rules = this.bj!.rules; }
      else if (game === 'baccarat') { this.startBaccarat(this.chooserId!, { ...use, rules: use.rules as Partial<BacRules> }); rules = (this.house as BaccaratRound).rules; }
      else this.startCraps(this.chooserId!, use);
      const h = this.bj ?? this.house!;
      this.houseLimits[game] = { min: h.min, max: h.max, rules, ...bank };
      this.lastPick = { game };
    } else {
      let t: Target | null = null;
      if (game === 'triple9') t = { value: 999, farthest: false };
      if (game === 'triple9_custom') t = { value: Number(target), farthest: !!farthest };
      this.lastPick = game === 'triple9_custom' ? { game, target: t!.value, farthest: t!.farthest } : { game };
      this.confirm = null;
      this.startHand(game as PokerGameId, t);
    }
    this.confirm = null;
  }

  private beginChoosing(dealer: Player) {
    this.hand = null;
    this.bj = null;
    this.house = null;
    this.dealerId = dealer.id;
    this.dealerSeat = dealer.seat;
    this.phase = 'choosing';
    this.events = [];
    this.confirm = null;
    // The round is over: anyone who joined during it plays from here.
    for (const p of this.players) p.sittingOut = false;
    this.chooserId = this.practice ? this.players.find(p => !p.bot)?.id ?? dealer.id : dealer.id;
    const ms = this.practice ? PRACTICE_CHOOSE_MS : this.turnMs;
    this.turnDeadline = Date.now() + ms;
    this.turnTotal = ms;
    this.say(`${dealer.name} is dealing`);
    this.schedule(ms, () => { if (this.phase === 'choosing' && !this.confirm) this.dealOnTimeout(); });
  }

  /** Nobody picked in time: Hold'em, or the host's one game (stored limits, else the blinds as min/max). */
  private dealOnTimeout() {
    const g = this.oneGame;
    if (!g || g === 'holdem') return this.deal('holdem');
    try {
      if (g === 'triple9_custom') return this.deal(g, 999, false);
      if (isHouseGame(g) && !this.houseLimits[g as HouseGameId]) {
        const dealer = this.player(this.chooserId ?? '');
        const min = Math.max(1, this.bb);
        return this.deal(g, undefined, undefined, { min, max: Math.max(min, Math.min(min * 10, dealer?.chips ?? min)) });
      }
      this.deal(g);
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
      this.tell(`Couldn't deal ${GAMES.find(x => x.id === g)!.name} (${e.message}), dealing Hold'em`);
      this.deal('holdem');
    }
  }

  private nextHand() {
    if (this.tournamentRunning) this.tMarkOut();
    for (const p of this.players) if (p.leaving) this.stats.left(p.id, p.chips);
    this.players = this.players.filter(p => !p.leaving);
    if (!this.player(this.hostId)) this.hostId = this.players[0]?.id ?? '';
    if (this.tournamentRunning && this.tFinishIfDone()) return;
    if (this.nightEnding) { this.freezeNight(); return; }
    this.hand = null;
    this.bj = null;
    this.house = null;
    this.confirm = null;
    for (const b of this.players) {
      if (b.bot && b.chips === 0) { b.chips = this.startingChips; this.stats.rebuy(b.id, this.startingChips); this.say(`${b.name} rebought`); }
    }
    const eligible = this.players.filter(p => p.chips > 0);
    // Nobody's looking: stop dealing until someone comes back and the host restarts.
    if (eligible.length < 2 || !this.players.some(p => p.connected && !p.bot)) {
      this.phase = 'lobby';
      this.dealerId = null;
      this.turnDeadline = null;
      for (const p of this.players) p.sittingOut = false;
      this.say('Waiting for more players with chips');
      return;
    }
    const next = eligible.find(p => p.seat > this.dealerSeat) ?? eligible[0];
    this.beginChoosing(next);
  }

  private startHand(game: PokerGameId, target: Target | null = null) {
    const parts = this.players.filter(p => p.chips > 0 && !p.leaving && !p.sittingOut);
    if (parts.length < 2) { this.nextHand(); return; }
    if (!parts.some(p => p.id === this.dealerId)) this.dealerId = parts[0].id;
    const dealerId = this.dealerId!;
    if (this.tournamentRunning) {
      const bb = this.tBb(this.tLevel());
      if (bb !== this.bb) {
        this.bb = bb;
        this.tell(`Blinds up: ${fmt(this.sb)}/${fmt(this.bb)}`);
      }
    }
    this.handNo++;
    const order = parts.map(p => p.id);
    const hp = new Map<string, HandPlayer>(order.map(id => [id, {
      id, hole: [], dealt: 0, shown: false, folded: false, allIn: false, bet: 0, total: 0, fee: 0, acted: false, ready: true, won: 0,
    }]));
    const next = (id: string) => order[(order.indexOf(id) + 1) % order.length];
    const sbId = order.length === 2 ? dealerId : next(dealerId);
    const bbId = next(sbId);
    const deck = newDeck();
    this.hand = {
      game, deck, board: [], board2: [], target, order, hp, street: 'preflop', toAct: null,
      currentBet: this.bb, minRaise: this.bb, sbId, bbId, runout: false, dealing: null, coming: [], pending: null, winners: [],
    };
    this.phase = 'playing';
    this.events = [];
    this.post(sbId, this.sb);
    this.post(bbId, this.bb);
    this.event({ who: sbId, kind: 'post', amount: hp.get(sbId)!.bet });
    this.event({ who: bbId, kind: 'post', amount: hp.get(bbId)!.bet });
    for (let round = 0; round < RULES[game].hole; round++) {
      let id = next(dealerId);
      for (let i = 0; i < order.length; i++) { hp.get(id)!.hole.push(deck.pop()!); id = next(id); }
    }
    if (RULES[game].split) for (const x of hp.values()) this.defaultSplit(x);
    const name = GAMES.find(g => g.id === game)!.name;
    const goal = target ? ` (${target.farthest ? 'farthest from' : 'closest to'} ${target.value})` : '';
    this.say(`Hand #${this.handNo}: ${name}${goal}, blinds ${fmt(this.sb)}/${fmt(this.bb)}`);
    this.dealHole();
  }

  /** One card at a time around the table, starting left of the dealer. The view only ever holds the cards dealt so far. */
  private dealHole() {
    const h = this.hand!;
    const each = RULES[h.game].hole;
    h.dealing = { kind: 'hole', cards: each };
    this.turnDeadline = null;
    const start = h.order.indexOf(this.dealerId!) + 1;
    const seats = h.order.map((_, i) => h.hp.get(h.order[(start + i) % h.order.length])!);
    const gap = Math.min(DEAL_GAP_MS, Math.floor(DEAL_MAX_MS / (seats.length * each)));
    const next = () => {
      // Anyone who left mid-deal gets no more cards.
      const fewest = Math.min(...seats.filter(x => !x.folded).map(x => x.dealt));
      const x = seats.find(y => !y.folded && y.dealt === fewest)!;
      if (x.dealt >= each) { h.dealing = null; this.beginStreet(); return; }
      x.dealt++;
      this.schedule(gap, next);
    };
    this.schedule(gap, next);
  }

  /** Drop cards during a drop step. */
  discard(id: string, cards: Card[]) {
    const { h, x } = this.pendingFor(id);
    const p = h.pending!;
    if (p.kind === 'arrange') throw new GameError('Arrange your pairs first');
    const picked = [...new Set(cards)];
    if (picked.length !== p.count || !picked.every(c => x.hole.includes(c))) throw new GameError(`Pick ${p.count} of your cards`);
    if (p.kind === 'drop_pair') {
      const i = x.hole.indexOf(picked[0]);
      const pair = x.hole.slice(i - (i % 2), i - (i % 2) + 2);
      if (!pair.includes(picked[1])) throw new GameError('Pick one of your pairs');
    }
    x.hole = x.hole.filter(c => !picked.includes(c));
    this.markReady(x);
  }

  /**
   * Set the order of your cards. In 6 Card Omaha consecutive cards become locked pairs.
   * In split games the first cards are your first hand, and you can change it until showdown.
   */
  arrange(id: string, cards: Card[]) {
    const sh = this.hand;
    if (sh && RULES[sh.game].split) {
      const sx = sh.hp.get(id);
      if (this.phase !== 'playing' || !sx || sx.folded || sh.street === 'showdown') throw new GameError('Too late to change');
      if (sh.dealing?.kind === 'hole') throw new GameError('Cards are still being dealt');
      if (cards.length !== sx.hole.length || new Set(cards).size !== cards.length || !cards.every(c => sx.hole.includes(c))) {
        throw new GameError('Use each of your cards once');
      }
      sx.hole = [...cards];
      return;
    }
    const { h, x } = this.pendingFor(id);
    if (h.pending!.kind !== 'arrange') throw new GameError('Nothing to arrange right now');
    if (cards.length !== x.hole.length || [...new Set(cards)].length !== cards.length || !cards.every(c => x.hole.includes(c))) {
      throw new GameError('Use each of your cards once');
    }
    x.hole = [...cards];
    this.markReady(x);
  }

  private pendingFor(id: string) {
    const h = this.hand;
    const x = h?.hp.get(id);
    if (!h || !h.pending || this.phase !== 'playing' || !x || x.folded) throw new GameError('Nothing to do right now');
    if (x.ready) throw new GameError('Already done, waiting for others');
    return { h, x };
  }

  private markReady(x: HandPlayer) {
    x.ready = true;
    if (this.live().every(l => l.ready)) this.finishPending();
  }

  act(id: string, action: Action, amount?: number) {
    const h = this.hand;
    if (!h || this.phase !== 'playing' || h.toAct !== id) throw new GameError("It's not your turn");
    const x = h.hp.get(id)!;
    const p = this.player(id)!;
    const toCall = h.currentBet - x.bet;
    const maxTo = x.bet + p.chips;

    let ev: RoundEvent;
    switch (action) {
      case 'fold':
        x.folded = true;
        this.say(`${p.name} folds`);
        ev = { who: id, kind: 'fold' };
        break;
      case 'check':
        if (toCall > 0) throw new GameError('You need to call or fold');
        this.say(`${p.name} checks`);
        ev = { who: id, kind: 'check' };
        break;
      case 'call':
        if (toCall <= 0) { this.say(`${p.name} checks`); ev = { who: id, kind: 'check' }; break; }
        this.post(id, Math.min(toCall, p.chips));
        this.say(`${p.name} calls ${fmt(x.bet)}${x.allIn ? ' (all in)' : ''}`);
        ev = { who: id, kind: x.allIn ? 'allin' : 'call', amount: x.bet };
        break;
      case 'raise':
      case 'allin': {
        let to = action === 'allin' ? maxTo : Math.floor(Number(amount));
        if (!Number.isFinite(to)) throw new GameError('Bad amount');
        to = Math.min(to, maxTo);
        const minTo = h.currentBet + h.minRaise;
        if (to <= h.currentBet) {
          // All in for no more than a call.
          if (to < maxTo) throw new GameError(`Minimum is ${fmt(minTo)}`);
          this.post(id, p.chips);
          this.say(`${p.name} calls ${fmt(x.bet)} (all in)`);
          ev = { who: id, kind: 'allin', amount: x.bet };
          break;
        }
        if (to < minTo && to < maxTo) throw new GameError(`Minimum is ${fmt(minTo)}`);
        const wasBet = h.currentBet;
        const inc = to - h.currentBet;
        if (inc >= h.minRaise) h.minRaise = inc;
        h.currentBet = to;
        this.post(id, to - x.bet);
        for (const o of h.hp.values()) if (o.id !== id) o.acted = false;
        const verb = wasBet === 0 ? 'bets' : 'raises to';
        this.say(`${p.name} ${verb} ${fmt(to)}${x.allIn ? ' (all in)' : ''}`);
        ev = { who: id, kind: x.allIn ? 'allin' : wasBet === 0 ? 'bet' : 'raise', amount: to };
        break;
      }
      default:
        throw new GameError('Unknown action');
    }
    this.event(ev);
    x.acted = true;
    this.proceed(id);
  }

  // ---------- house games: who is the bank ----------

  /** The bank of a house game: a seated player, or the table itself (no dealer), which never runs dry. */
  private bank(id: string): HousePlayer {
    return id === HOUSE_ID ? { id, name: HOUSE_NAME, chips: Infinity, bot: false, connected: true, leaving: false } : this.player(id)!;
  }

  /** Who may be the bank comes from the client: both flags are true / false, and never both on. */
  private cleanBank(c?: BankChoice): BankChoice {
    for (const v of [c?.noDealer, c?.botHouse]) if (v !== undefined && typeof v !== 'boolean') throw new GameError('Pick who the bank is');
    if (c?.noDealer && c.botHouse) throw new GameError('Pick one bank');
    return c?.noDealer ? { noDealer: true } : this.practice && c?.botHouse ? { botHouse: true } : {};
  }

  /**
   * Check the limits and work out who is the bank and who plays against it, from the bank's left.
   * No dealer: the picker plays too, last in the order. Changes nothing if it throws.
   */
  private bankSetup(by: string, role: 'bank' | 'house', cfg?: { min: number; max: number } & BankChoice) {
    const min = Math.floor(Number(cfg?.min));
    const max = Math.floor(Number(cfg?.max));
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < min) {
      throw new GameError('Set a min bet, and a max bet at least as big');
    }
    if (max > MAX_LIMIT) throw new GameError(`The max bet can be at most ${fmt(MAX_LIMIT)}`);
    const choice = this.cleanBank(cfg);
    const picker = this.player(by)!;
    // Practice: you can sit as a player and let a bot be the bank.
    const bot = choice.botHouse ? this.players.find(p => p.bot && !p.leaving) : undefined;
    if (choice.botHouse && !bot) throw new GameError(`No bot to be the ${role}`);
    const seat = (bot ?? picker).seat;
    const left = [...this.players.filter(p => p.seat > seat), ...this.players.filter(p => p.seat < seat), ...(choice.noDealer ? [picker] : [])];
    const order = left.filter(p => !p.leaving && !p.sittingOut && p.chips >= min).map(p => p.id);
    const bank = this.bank(choice.noDealer ? HOUSE_ID : (bot ?? picker).id);
    if (!bot && max > bank.chips) throw new GameError(`As the ${role} you need at least the max bet (${fmt(max)})`);
    if (!order.length) throw new GameError(`Nobody${choice.noDealer ? '' : ' else'} has enough chips for the min bet`);
    if (bot && bot.chips < max) {
      const add = Math.max(this.startingChips, max * 10) - bot.chips;
      bot.chips += add;
      this.stats.rebuy(bot.id, add); // a bot bank tops up like a rebuy, so nets stay right
    }
    return { bank, min, max, order };
  }

  /** Baccarat and Craps: the bank, then a fresh round. */
  private houseSetup(by: string, cfg?: { min: number; max: number } & BankChoice) {
    const { bank: house, min, max, order } = this.bankSetup(by, 'house', cfg);
    this.hand = null;
    this.bj = null;
    this.handNo++;
    this.phase = 'playing';
    this.events = [];
    this.houseFees.clear();
    this.hostApi.chipStep = this.sb;
    return { house, min, max, order };
  }

  private startBaccarat(by: string, cfg?: { min: number; max: number; rules?: Partial<BacRules> } & BankChoice) {
    const { house, min, max, order } = this.houseSetup(by, cfg);
    this.house = new BaccaratRound(this.hostApi, house.id, min, max, cleanBacRules(cfg?.rules), order, this.bacRoad);
  }

  /** Craps: the shooter is the first player on the house's left; the next craps game passes the dice on. */
  private crapsShooter = 0;
  private startCraps(by: string, cfg?: { min: number; max: number } & BankChoice) {
    const { house, min, max, order } = this.houseSetup(by, cfg);
    const k = this.crapsShooter++ % order.length;
    this.house = new CrapsRound(this.hostApi, house.id, min, max, [...order.slice(k), ...order.slice(0, k)], by);
  }

  private bac() {
    if (!this.house || this.house.kind !== 'baccarat' || this.phase !== 'playing') throw new GameError('No baccarat round right now');
    return this.house;
  }
  private craps() {
    if (!this.house || this.house.kind !== 'craps' || this.phase !== 'playing') throw new GameError('No craps round right now');
    return this.house;
  }
  crapsBet(id: string, key: CrapsKey, amount: number) { this.craps().bet(id, String(key), amount); }
  crapsRemove(id: string, key: CrapsKey) { this.craps().remove(id, String(key)); }
  crapsRoll(id: string) { this.craps().roll(id); }
  crapsStop(id: string) { this.craps().stop(id); }
  bacBet(id: string, bets: Partial<Record<BacSpot, number>>) { this.bac().bet(id, bets); }
  bacAdd(id: string, spot: BacSpot, amount: number) { this.bac().add(id, spot, amount); }
  bacTake(id: string, spot: BacSpot) { this.bac().take(id, spot); }
  bacDone(id: string) { this.bac().lockIn(id); }
  bacOpen(id: string, side?: BacSide, i?: number) { this.bac().openHand(id, side === undefined ? undefined : { side, i: Number(i) }); }
  /** Live squeeze progress; null = nothing to pass on. */
  bacPeel(id: string, edge: unknown, amt: unknown) { return this.house?.kind === 'baccarat' && this.phase === 'playing' ? this.house.peel(id, edge, amt) : null; }
  bacDraw(id: string, draw: boolean) { this.bac().decide(id, !!draw); }

  /** Who the table is waiting on: house game turn, blackjack active seat, or the poker actor. */
  whoseTurn(): string | null {
    if (this.house) return this.house.turn();
    if (this.bj) return this.bj.active ? this.bj.players[this.bj.active.i].id : null;
    return this.hand?.toAct ?? null;
  }

  // ---------- blackjack: the player who picked it is the bank, or the table with no dealer ----------

  private startBlackjack(by: string, limits?: { min: number; max: number; rules?: Partial<BJRules> } & BankChoice) {
    const { bank: banker, min, max, order } = this.bankSetup(by, 'bank', limits);
    const bankerId = banker.id;

    this.hand = null;
    this.house = null;
    this.handNo++;
    this.phase = 'playing';
    this.events = [];
    this.houseFees.clear();
    const rules = cleanRules(limits?.rules);
    const bj: BJRound = {
      min, max, rules, bankerId, step: 'bet', deck: shoe(rules.decks), dealer: [], holeShown: false, active: null,
      turn: null, turns: 0, busy: false, peeked: false, landed: new Set(), before: null,
      players: order.map(id => ({ id, bet: null, hands: [], insurance: null, sides: {}, sideResults: [], staked: 0 })),
    };
    this.bj = bj;
    const kind = rules.variant === 'freebet' ? 'Free Bet Blackjack' : 'Blackjack';
    this.say(`Hand #${this.handNo}: ${kind}, ${bankerId === HOUSE_ID ? 'no dealer' : `${banker.name} is the bank`} (bets ${fmt(min)} to ${fmt(max)})`);
    this.timed(this.turnMs, () => {
      if (this.bj !== bj || bj.step !== 'bet') return;
      for (const y of bj.players) if (y.bet === null) y.bet = 0;
      this.bjDeal();
    });
    this.bjBots(() => {
      if (this.bj !== bj || bj.step !== 'bet') return;
      for (const y of bj.players) {
        const p = this.player(y.id)!;
        if (!p.bot || y.bet !== null) continue;
        const f = [0, 0, 0.25, 0.5, 1][Math.floor(Math.random() * 5)];
        const top = Math.min(bj.max, p.chips);
        const want = Math.max(bj.min, Math.min(top, bj.min + Math.round(((top - bj.min) * f) / this.sb) * this.sb));
        // Bots sometimes throw the minimum on a side bet the bank allows.
        const sides: Partial<Record<BJSide, number>> = {};
        let spare = p.chips - want;
        for (const k of ['pp', 't213', 'buster'] as BJSide[]) {
          if (bj.rules.sides[k] && Math.random() < 0.3 && spare >= bj.min && bj.min <= want) { sides[k] = bj.min; spare -= bj.min; }
        }
        this.bjBet(y.id, want, sides);
      }
    });
  }

  private bjSeat(id: string) {
    const bj = this.bj;
    const y = bj?.players.find(z => z.id === id);
    if (!bj || this.phase !== 'playing') throw new GameError('No blackjack round right now');
    if (!y) throw new GameError(bj.bankerId === id ? "You're the bank this round" : "You're not in this round");
    return { bj, y, p: this.player(id)! };
  }

  bjBet(id: string, amount: number, sides?: Partial<Record<BJSide, number>>) {
    const { bj, y, p } = this.bjSeat(id);
    if (bj.step !== 'bet') throw new GameError('Betting is closed');
    if (y.bet !== null) throw new GameError('You already bet');
    const a = Math.floor(Number(amount));
    if (a === 0) {
      y.bet = 0;
      this.say(`${p.name} sits this one out`);
    } else {
      if (!Number.isFinite(a) || a < bj.min || a > bj.max) throw new GameError(`Bet from ${fmt(bj.min)} to ${fmt(bj.max)}`);
      // Side bets: only the ones the bank switched on, from the min bet up to your main bet.
      const side: Partial<Record<BJSide, number>> = {};
      let sideTotal = 0;
      if (sides != null && (typeof sides !== 'object' || Array.isArray(sides))) throw new GameError('Unknown side bet');
      for (const [k, v] of Object.entries(sides ?? {}) as [string, number][]) {
        // Keys come from the client: only the three real side bets, never inherited names like "constructor".
        if (!BJ_SIDE_IDS.includes(k as BJSide)) throw new GameError('Unknown side bet');
        const n = Math.floor(Number(v));
        if (!n) continue;
        if (!Object.hasOwn(bj.rules.sides, k) || bj.rules.sides[k as BJSide] !== true) throw new GameError('That side bet is off at this table');
        if (!Number.isFinite(n) || n < bj.min || n > a) throw new GameError(`Side bets go from ${fmt(bj.min)} up to your bet`);
        side[k as BJSide] = n;
        sideTotal += n;
      }
      if (a + sideTotal > p.chips) throw new GameError('Not enough chips');
      p.chips -= a + sideTotal;
      y.bet = a;
      y.sides = side;
      y.staked = a + sideTotal;
      y.hands = [{ cards: [], bet: a, free: 0, doubled: false, done: false, natural: false, splitAces: false, surrendered: false }];
      this.say(`${p.name} bets ${fmt(a)}${sideTotal ? ` + ${fmt(sideTotal)} on side bets` : ''}`);
      this.event({ who: id, kind: 'bet', amount: a, ...(sideTotal ? { note: `+${fmt(sideTotal)} side` } : {}) });
    }
    if (bj.players.every(z => z.bet !== null)) this.bjDeal();
  }

  private bjDeal() {
    const bj = this.bj!;
    const playing = bj.players.filter(y => y.bet);
    if (!playing.length) {
      this.say('Nobody bet');
      bj.step = 'done';
      this.phase = 'showdown';
      this.turnDeadline = null;
      this.schedule(2_500, () => this.nextHand());
      return;
    }
    // Like at a real table: a card each, the bank's up card, a second card each, the bank's hole card face down.
    // Each face-up card lands face down first, then turns.
    const pace = 1 - BJ_OPEN_SHRINK * Math.max(0, playing.length - BJ_OPEN_FULL_PACE);
    const open = (hand: BJHand | null, landed: () => void) => {
      const big = !hand || (hand.cards.length === 1 && [1, 10].includes(cardValue(hand.cards[0])));
      const t = big ? BJ_OPEN_BIG : BJ_OPEN;
      this.bjShow(
        { hand, hole: false, card: bj.deck.pop()!, by: null, big, landed, next: one },
        { hold: t.hold * pace, turn: t.turn * pace, gap: t.gap * pace },
      );
    };
    const cards = [
      ...playing.map(y => () => open(y.hands[0], () => {})),
      () => open(null, () => {}),
      ...playing.map(y => () => open(y.hands[0], () => this.bjFirstTwo(y))),
      () => {
        bj.dealer.push(bj.deck.pop()!);
        this.schedule(BJ_DEAL_MS * pace, () => this.bjDealt());
      },
    ];
    bj.step = 'deal';
    this.turnDeadline = null;
    const one = () => {
      if (this.bj === bj && bj.step === 'deal') cards.shift()!();
    };
    this.schedule(BJ_DEAL_MS, one);
  }

  /** A player's second card landed: a Blackjack and the two side bets on those cards are decided now. */
  private bjFirstTwo(y: BJPlayer) {
    const bj = this.bj!;
    const hand = y.hands[0];
    hand.natural = isBlackjack(hand.cards);
    if (hand.natural) { hand.done = true; this.event({ who: y.id, kind: 'blackjack' }); }
    // Perfect Pairs and 21+3 are decided here; their chips move when the round settles.
    const [a, b] = hand.cards;
    if (y.sides.pp) { const r = perfectPairs(a, b); y.sideResults.push({ id: 'pp', stake: y.sides.pp, name: r?.name ?? null, win: r ? y.sides.pp * r.mult : -y.sides.pp }); }
    if (y.sides.t213) { const r = twentyOnePlus3(a, b, bj.dealer[0]); y.sideResults.push({ id: 't213', stake: y.sides.t213, name: r?.name ?? null, win: r ? y.sides.t213 * r.mult : -y.sides.t213 }); }
  }

  /** Every opening card is out: offer insurance under an Ace, then play. */
  private bjDealt() {
    const bj = this.bj;
    if (!bj || bj.step !== 'deal') return;
    if (bj.dealer[0][0] !== 'A') return this.bjAfterInsurance();

    bj.step = 'insurance';
    for (const y of bj.players) {
      const cost = Math.floor((y.bet ?? 0) / 2);
      const p = this.player(y.id)!;
      y.insurance = y.bet && cost > 0 && !p.leaving && p.chips >= cost ? null : 0;
    }
    if (bj.players.every(y => y.insurance !== null)) return this.bjAfterInsurance();
    this.timed(this.turnMs, () => {
      if (this.bj !== bj || bj.step !== 'insurance') return;
      for (const y of bj.players) if (y.insurance === null) y.insurance = 0;
      this.bjAfterInsurance();
    });
    this.bjBots(() => {
      if (this.bj !== bj || bj.step !== 'insurance') return;
      for (const y of bj.players) if (this.player(y.id)!.bot && y.insurance === null) this.bjInsure(y.id, false);
    });
  }

  bjInsure(id: string, take: boolean) {
    const { bj, y, p } = this.bjSeat(id);
    if (bj.step !== 'insurance' || y.insurance !== null) throw new GameError('No insurance to decide right now');
    const cost = Math.floor(y.bet! / 2);
    if (take) {
      if (p.chips < cost) throw new GameError('Not enough chips');
      p.chips -= cost;
      y.staked += cost;
      y.insurance = cost;
      this.say(`${p.name} takes insurance`);
      this.event({ who: id, kind: 'insure', amount: cost });
    } else y.insurance = 0;
    if (bj.players.every(z => z.insurance !== null)) this.bjAfterInsurance();
  }

  /** The bank peeks when it shows an Ace or a ten: a beat, then a blackjack ends the round on the spot. */
  private bjAfterInsurance() {
    const bj = this.bj!;
    this.turnDeadline = null;
    const up = cardValue(bj.dealer[0]);
    if (up !== 1 && up !== 10) return this.bjPlay();
    bj.step = 'peek';
    const name = bj.bankerId === HOUSE_ID ? 'The bank' : `${this.player(bj.bankerId)?.name ?? '?'}'s bank`;
    // The same wait whatever the hole card is.
    this.schedule(BJ_PEEK_MS, () => {
      if (this.bj !== bj || bj.step !== 'peek') return;
      if (!isBlackjack(bj.dealer)) {
        bj.peeked = true;
        this.say(`${name} checks: no Blackjack`);
        this.schedule(BJ_BEAT_MS, () => this.bjPlay());
        return;
      }
      this.bjShow({
        hand: null, hole: true, card: bj.dealer[1], by: null, big: true,
        landed: () => {
          this.say(`${name} has Blackjack`);
          this.event({ who: bj.bankerId, kind: 'blackjack' });
        },
        next: () => this.bjSettle(),
      });
      this.bjFlip();
    });
  }

  private bjPlay() {
    const bj = this.bj;
    if (!bj || (bj.step !== 'deal' && bj.step !== 'insurance' && bj.step !== 'peek')) return;
    bj.step = 'play';
    this.bjNext();
  }

  // ---------- one card at a time ----------

  /** The person at the table who may peel this seat's cards; nobody for a bot or someone who is away. */
  private bjPeeler(id: string): string | null {
    const p = this.player(id);
    return p && !p.bot && p.connected && !p.leaving ? id : null;
  }

  /** Put a card face down on the table. Its owner can turn it; after the hold it turns by itself. */
  private bjShow(c: Omit<BJTurn, 'n' | 'turning' | 'turnMs' | 'gapMs'>, pace?: { hold: number; turn: number; gap: number }) {
    const bj = this.bj!;
    const { hold, turn, gap } = pace ?? {
      hold: c.by ? (c.big ? BJ_BIG_PEEL_MS : BJ_PEEL_MS) : c.big ? BJ_BIG_HOLD_MS : BJ_HOLD_MS,
      turn: c.big ? BJ_BIG_TURN_MS : BJ_TURN_MS,
      gap: BJ_BEAT_MS,
    };
    bj.busy = true;
    bj.turn = { ...c, n: ++bj.turns, turning: false, turnMs: Math.round(turn), gapMs: Math.round(gap) };
    this.turnDeadline = null;
    this.schedule(Math.round(hold), () => this.bjFlip());
  }

  /** A card for a player's hand. `landed` runs once it has turned and counts. */
  private bjDraw(y: BJPlayer, hand: BJHand, landed: () => void, next: () => void) {
    this.bjShow({
      hand, hole: false, card: this.bj!.deck.pop()!, by: this.bjPeeler(y.id),
      big: hand.doubled || total(hand.cards).total >= BJ_MATTERS_FROM, landed, next,
    });
  }

  /** Over it goes: everyone sees the face turning, then it counts, then play goes on a beat later. */
  private bjFlip() {
    const bj = this.bj;
    const t = bj?.turn;
    if (!bj || !t || t.turning) return;
    t.turning = true;
    this.turnDeadline = null;
    this.schedule(t.turnMs, () => {
      if (this.bj !== bj || bj.turn !== t) return;
      if (t.hole) bj.holeShown = true;
      else (t.hand ? t.hand.cards : bj.dealer).push(t.card);
      bj.turn = null;
      t.landed();
      this.schedule(t.gapMs, () => {
        if (this.bj !== bj) return;
        bj.busy = false;
        t.next();
      });
    });
  }

  /** Whoever is peeling the card turns it over for the table. A press that comes after it turned does nothing. */
  bjTurnCard(id: string, n: number) {
    const bj = this.bj;
    if (!bj || this.phase !== 'playing') throw new GameError('No blackjack round right now');
    const t = bj.turn;
    if (!t || t.n !== n || t.turning) return;
    if (t.by !== id) throw new GameError("That's not your card");
    this.bjFlip();
  }

  /** Move to the first unfinished hand, or let the bank play once every hand is done. */
  private bjNext() {
    const bj = this.bj!;
    for (let i = 0; i < bj.players.length; i++) {
      const y = bj.players[i];
      for (let k = 0; k < y.hands.length; k++) {
        const hand = y.hands[k];
        if (!hand.done && total(hand.cards).total >= 21) hand.done = true;
        if (hand.done) continue;
        bj.active = { i, hand: k };
        return this.bjTurn();
      }
    }
    this.bjBank();
  }

  private bjTurn() {
    const bj = this.bj!;
    const a = bj.active!;
    const y = bj.players[a.i];
    const p = this.player(y.id);
    const ms = p?.connected && !p.leaving ? this.turnMs : AWAY_TURN_MS;
    this.timed(ms, () => { if (this.bj === bj && bj.active === a) this.bjAct(y.id, 'stand'); });
    if (p?.bot) {
      this.bjBots(() => {
        if (this.bj !== bj || bj.active !== a) return;
        const hand = y.hands[a.hand];
        const can = this.bjCan(y, hand);
        this.bjAct(y.id, botMove(hand.cards, bj.dealer[0], can.double, can.split, { freeDouble: can.freeDouble, freeSplit: can.freeSplit, surrender: can.surrender }));
      });
    }
  }

  private bjCan(y: BJPlayer, hand: BJHand) {
    const bj = this.bj!;
    const chips = this.player(y.id)!.chips;
    const stake = hand.bet + hand.free;
    const two = hand.cards.length === 2 && !hand.splitAces && !hand.done;
    const t = total(hand.cards);
    const freebet = bj.rules.variant === 'freebet';
    const afterSplit = y.hands.length > 1;
    const mayDouble = two && (!afterSplit || bj.rules.das);
    const pair = two && hand.cards[0][0] === hand.cards[1][0] && y.hands.length < 4;
    const freeDouble = freebet && mayDouble && !t.soft && t.total >= 9 && t.total <= 11;
    const freeSplit = freebet && pair && cardValue(hand.cards[0]) !== 10;
    return {
      double: freeDouble || (mayDouble && chips >= stake),
      split: freeSplit || (pair && chips >= stake),
      freeDouble,
      freeSplit,
      surrender: bj.rules.surrender && !afterSplit && hand.cards.length === 2 && !hand.done && !hand.natural,
    };
  }

  bjAct(id: string, action: BJAction) {
    const bj = this.bj;
    if (!bj || this.phase !== 'playing' || bj.step !== 'play' || !bj.active) throw new GameError("It's not your turn");
    const y = bj.players[bj.active.i];
    if (y.id !== id) throw new GameError("It's not your turn");
    if (bj.busy) throw new GameError('Wait for the card');
    const hand = y.hands[bj.active.hand];
    const p = this.player(id)!;
    const can = this.bjCan(y, hand);
    switch (action) {
      case 'hit':
        return this.bjDraw(y, hand, () => {
          this.say(`${p.name} hits: ${total(hand.cards).total}`);
          this.bjHitEvent(id, 'hit', hand.cards);
        }, () => this.bjNext());
      case 'stand':
        hand.done = true;
        this.say(`${p.name} stands on ${total(hand.cards).total}`);
        this.event({ who: id, kind: 'stand', note: String(total(hand.cards).total) });
        break;
      case 'double': {
        if (!can.double) throw new GameError("You can't double now");
        const stake = hand.bet + hand.free;
        if (can.freeDouble) hand.free += stake;
        else { p.chips -= stake; y.staked += stake; hand.bet += stake; }
        hand.doubled = true;
        hand.done = true;
        return this.bjDraw(y, hand, () => {
          this.say(`${p.name} ${can.freeDouble ? 'takes a free double' : 'doubles'}: ${total(hand.cards).total}`);
          this.bjHitEvent(id, 'double', hand.cards, stake, can.freeDouble);
        }, () => this.bjNext());
      }
      case 'surrender':
        if (!can.surrender) throw new GameError("You can't surrender now");
        hand.surrendered = true;
        hand.done = true;
        this.say(`${p.name} surrenders`);
        this.event({ who: id, kind: 'surrender' });
        break;
      case 'split': {
        if (!can.split) throw new GameError("You can't split now");
        const stake = hand.bet + hand.free;
        if (!can.freeSplit) { p.chips -= stake; y.staked += stake; }
        const aces = hand.cards[0][0] === 'A';
        const other: BJHand = {
          cards: [hand.cards.pop()!], bet: can.freeSplit ? 0 : stake, free: can.freeSplit ? stake : 0,
          doubled: false, done: false, natural: false, splitAces: aces, surrendered: false,
        };
        hand.splitAces = aces;
        // Split Aces get one card each.
        if (aces || p.leaving) hand.done = other.done = true;
        y.hands.splice(bj.active.hand + 1, 0, other);
        this.say(`${p.name} ${can.freeSplit ? 'takes a free split' : 'splits'}`);
        this.event({ who: id, kind: 'split', amount: stake, ...(can.freeSplit ? { note: 'free' } : {}) });
        // A card for each hand, the first one turned before the second is dealt.
        return this.bjDraw(y, hand, () => {}, () => this.bjDraw(y, other, () => {}, () => this.bjNext()));
      }
      default:
        throw new GameError('Unknown move');
    }
    this.bjNext();
  }

  /** Every hand is done: a pause, then the bank turns its hole card and draws to 17, one card at a time. */
  private bjBank() {
    const bj = this.bj!;
    bj.active = null;
    bj.step = 'bank';
    this.turnDeadline = null;
    this.schedule(BJ_PAUSE_MS, () => {
      if (this.bj !== bj || bj.step !== 'bank') return;
      this.bjShow({
        hand: null, hole: true, card: bj.dealer[1], by: this.bjPeeler(bj.bankerId), big: this.bjBankNeeded(),
        landed: () => this.event({ who: bj.bankerId, kind: 'reveal', note: String(total(bj.dealer).total) }),
        next: () => this.bjBankStep(),
      });
    });
  }

  /** Nothing left to beat if every hand busted, surrendered or was a blackjack, unless someone bet on the bank busting. */
  private bjBankNeeded() {
    return this.bj!.players.some(y => y.sides.buster || y.hands.some(hand => !hand.natural && !hand.surrendered && total(hand.cards).total <= 21));
  }

  private bjBankStep() {
    const bj = this.bj;
    if (!bj || bj.step !== 'bank') return;
    const needed = this.bjBankNeeded();
    const t = total(bj.dealer).total;
    if (needed && bankDraws(bj.dealer, bj.rules.h17)) {
      this.bjShow({
        hand: null, hole: false, card: bj.deck.pop()!, by: this.bjPeeler(bj.bankerId), big: t >= BJ_MATTERS_FROM,
        landed: () => this.bjHitEvent(bj.bankerId, 'hit', bj.dealer),
        next: () => this.bjBankStep(),
      });
    } else {
      if (needed && t <= 21) this.event({ who: bj.bankerId, kind: 'stand', note: String(t) });
      this.bjSettle();
    }
  }

  /**
   * Losing bets go to the bank first. Then winners are paid from the bank in seat order
   * from its left until it runs dry. The chips move here, all at once; the table sees them land
   * one player at a time (bjLand) and the round closes after the last one (bjFinish).
   */
  private bjSettle() {
    const bj = this.bj!;
    bj.holeShown = true;
    bj.active = null;
    bj.step = 'settle';
    bj.before = new Map(this.players.map(p => [p.id, p.chips]));
    this.turnDeadline = null;
    const banker = this.bank(bj.bankerId);
    const bankBJ = isBlackjack(bj.dealer);
    let bankIn = 0;
    const owed: { y: BJPlayer; profit: number }[] = [];
    const bankTotal = total(bj.dealer).total;
    for (const y of bj.players) {
      if (!y.bet) continue;
      let back = 0;
      let profit = 0;
      for (const hand of y.hands) {
        if (hand.surrendered) {
          // Half the bet comes back, the other half goes to the bank.
          const half = Math.floor(hand.bet / 2);
          hand.result = 'surrender';
          back += half;
          bankIn += hand.bet - half;
          continue;
        }
        const r = settleHand(hand.cards, hand.bet, hand.natural, bj.dealer, bj.rules.variant === 'freebet');
        hand.result = r.result;
        // Free chips are the bank's: they only ever pay out on a win, never come back as a stake.
        if (r.result === 'blackjack') { back += hand.bet; profit += r.back - hand.bet; }
        else if (r.result === 'win') { back += hand.bet; profit += hand.bet + hand.free; }
        else if (r.result === 'push') back += hand.bet;
        else bankIn += hand.bet;
      }
      if (y.sides.buster) {
        const stake = y.sides.buster;
        const bust = bankTotal > 21 && !bankBJ;
        const mult = bust ? busterPay(bj.dealer.length) : 0;
        y.sideResults.push({ id: 'buster', stake, name: bust ? `Bank busts with ${bj.dealer.length} cards` : null, win: bust ? stake * mult : -stake });
      }
      for (const r of y.sideResults) {
        if (r.win > 0) { back += r.stake; profit += r.win; } else bankIn += r.stake;
      }
      if (y.insurance) {
        if (bankBJ) { back += y.insurance; profit += y.insurance * 2; } else bankIn += y.insurance;
      }
      this.player(y.id)!.chips += back;
      y.net = back - y.staked;
      owed.push({ y, profit });
    }
    banker.chips += bankIn;
    let bankNet = bankIn;
    for (const { y, profit } of owed) {
      const pay = Math.min(profit, banker.chips);
      banker.chips -= pay;
      this.player(y.id)!.chips += pay;
      y.net! += pay;
      bankNet -= pay;
      if (pay < profit) y.short = `The bank ran dry: ${this.player(y.id)!.name} gets ${fmt(pay)} of ${fmt(profit)}`;
    }
    bj.bankNet = bankNet;
    this.schedule(BJ_LAND_MS, () => this.bjLand());
  }

  /** The next player's result lands; after the last one the round is over. */
  private bjLand() {
    const bj = this.bj;
    if (!bj || bj.step !== 'settle') return;
    const left = bj.players.filter(y => y.bet && !bj.landed.has(y.id));
    if (!left.length) return this.bjFinish();
    bj.landed.add(left[0].id);
    if (left[0].short) this.say(left[0].short);
    this.schedule(left.length > 1 ? BJ_LAND_MS : BJ_BEAT_MS, () => this.bjLand());
  }

  /** Has this player's result been shown yet? */
  private bjLanded(id: string) {
    const bj = this.bj!;
    return bj.step === 'done' || bj.landed.has(id);
  }

  private bjFinish() {
    const bj = this.bj!;
    bj.step = 'done';
    this.phase = 'showdown';
    this.turnDeadline = null;
    const banker = this.bank(bj.bankerId);
    const bankNet = bj.bankNet!;
    const owed = bj.players.filter(y => y.bet).map(y => ({ y }));
    const sign = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : 'even');
    this.say(`Bank ${total(bj.dealer).total > 21 ? 'busts' : `has ${total(bj.dealer).total}`}: ` +
      [...owed.map(o => `${this.player(o.y.id)!.name} ${sign(o.y.net!)}`), `${banker.name} ${sign(bankNet)}`].join(', '));
    const nets: Record<string, number> = { [bj.bankerId]: bankNet };
    const facts: RoundFacts = { [bj.bankerId]: { won: bankNet } };
    for (const { y } of owed) {
      nets[y.id] = y.net!;
      facts[y.id] = { won: y.net!, bjHands: y.hands.map(hand => [...hand.cards]) };
    }
    this.recordResult({
      game: 'blackjack', houseId: bj.bankerId, min: bj.min, nets, facts,
      // "Rohan blackjack +1.20" in the Last round strip: a natural is the only hand name blackjack has.
      winners: Object.entries(nets).filter(([, n]) => n > 0).map(([id, amount]) => {
        const natural = bj.players.find(y => y.id === id)?.hands.some(hand => hand.result === 'blackjack');
        return natural ? { id, amount, handName: 'Blackjack' } : { id, amount };
      }),
    });
    this.bjReact();
    this.schedule(BJ_DONE_MS, () => this.nextHand());
  }

  private bjReact() {
    const bj = this.bj!;
    if (!this.practice || Math.random() < 0.5) return;
    const big = this.bb * 4;
    const options: [string, ReactKind[]][] = [];
    for (const y of bj.players) {
      if (!this.player(y.id)?.bot || y.net === undefined) continue;
      if (y.net >= big) options.push([y.id, ['ggez', 'shipit', 'fish']]);
      if (y.net <= -big) options.push([y.id, ['tilt', 'cry', 'lucky']]);
    }
    this.queueReact(options);
  }

  /** Feed line for a card taken (hit or double), plus a bust line when it goes over 21. */
  private bjHitEvent(who: string, kind: 'hit' | 'double', cards: Card[], amount?: number, free?: boolean) {
    const t = total(cards).total;
    this.event({ who, kind, ...(amount ? { amount } : {}), note: free ? `free · ${t}` : String(t) });
    if (t > 21) this.event({ who, kind: 'bust', note: String(t) });
  }

  private bjBots(fn: () => void) {
    if (this.bj?.players.some(y => this.player(y.id)?.bot)) this.botSchedule(fn);
  }

  /** A deadline everyone can see as a countdown. */
  private timed(ms: number, fn: () => void) {
    this.turnDeadline = Date.now() + ms;
    this.turnTotal = ms;
    this.schedule(ms, fn);
  }

  private bjView(forId: string): BJView {
    const bj = this.bj!;
    const a = bj.active;
    const activeId = a ? bj.players[a.i].id : null;
    const mine = bj.players.find(y => y.id === forId);
    const can = a && !bj.busy && activeId === forId ? this.bjCan(mine!, mine!.hands[a.hand]) : { double: false, split: false, freeDouble: false, freeSplit: false, surrender: false };
    const shown = bj.holeShown ? bj.dealer : bj.dealer.slice(0, 1);
    const t = bj.turn;
    // The card in play: a back until it turns, then its face. Totals leave it out until it has landed.
    const face = t?.turning ? t.card : null;
    const dealer: (Card | null)[] = bj.dealer.map((c, i) => (i === 1 && !bj.holeShown ? (t?.hole ? face : null) : c));
    if (t && !t.hand && !t.hole) dealer.push(face);
    const owner = t?.hand ? bj.players.find(y => y.hands.includes(t.hand!))! : null;
    return {
      min: bj.min,
      max: bj.max,
      bankerId: bj.bankerId,
      step: bj.step,
      players: bj.players.map(y => ({
        id: y.id, bet: y.bet, insurance: y.insurance, net: this.bjLanded(y.id) ? y.net : undefined, sides: y.sides,
        // Side bet results show once the cards that decide them are out.
        sideResults: bj.step === 'bet' ? [] : y.sideResults.filter(r => r.id !== 'buster' || this.bjLanded(y.id)),
        hands: y.hands.map(hand => ({
          cards: t?.hand === hand ? [...hand.cards, face] : hand.cards, bet: hand.bet, free: hand.free, ...total(hand.cards),
          doubled: hand.doubled, done: hand.done, result: this.bjLanded(y.id) ? hand.result : undefined,
        })),
      })),
      dealer,
      turn: t && {
        n: t.n, id: owner?.id ?? bj.bankerId, hand: owner ? owner.hands.indexOf(t.hand!) : null, by: t.by, big: t.big,
        turning: t.turning, ms: t.turnMs,
        // Only the person peeling it ever gets the face early.
        ...(t.by === forId && !t.turning ? { card: t.card } : {}),
      },
      busy: bj.busy,
      peeked: bj.peeked,
      dealerTotal: shown.length ? total(shown).total : null,
      bankNet: bj.step === 'done' ? bj.bankNet : undefined,
      atStake: bj.players.reduce((t, y) => t + y.staked, 0),
      botBank: !!this.player(bj.bankerId)?.bot,
      active: a ? { id: activeId!, hand: a.hand } : null,
      canDouble: can.double,
      canSplit: can.split,
      canSurrender: can.surrender,
      freeDouble: can.freeDouble,
      freeSplit: can.freeSplit,
      insuranceCost: Math.floor((mine?.bet ?? 0) / 2),
      rules: bj.rules,
    };
  }

  // ---------- internals ----------

  private say(msg: string) {
    this.log.push(msg);
    if (this.log.length > 40) this.log.shift();
  }

  private timerFn: (() => void) | null = null;
  /** Tests: run the pending step timer right now instead of waiting for it. */
  runTimer() {
    const fn = this.timerFn;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerFn = null;
    fn?.();
  }

  private schedule(ms: number, fn: () => void) {
    if (this.timer) clearTimeout(this.timer);
    this.timerFn = fn;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.timerFn = null;
      try { fn(); } catch (e) { console.error(e); }
      this.onChange();
    }, ms);
    this.timer.unref(); // the HTTP server keeps the process alive, not table timers
  }

  private post(id: string, amount: number) {
    const x = this.hand!.hp.get(id)!;
    const p = this.player(id)!;
    const a = Math.min(amount, p.chips);
    p.chips -= a;
    x.bet += a;
    x.total += a;
    if (p.chips === 0) x.allIn = true;
  }

  private live() { return [...this.hand!.hp.values()].filter(x => !x.folded); }

  private roundDone(): boolean {
    const h = this.hand!;
    const actors = this.live().filter(x => !x.allIn);
    if (actors.length === 0) return true;
    if (actors.length === 1 && actors[0].bet >= h.currentBet) return true;
    return actors.every(x => x.acted && x.bet === h.currentBet);
  }

  private nextActor(fromId: string): string | null {
    const h = this.hand!;
    const i = h.order.indexOf(fromId);
    for (let k = 1; k <= h.order.length; k++) {
      const x = h.hp.get(h.order[(i + k) % h.order.length])!;
      if (!x.folded && !x.allIn && !(x.acted && x.bet === h.currentBet)) return x.id;
    }
    return null;
  }

  /** A street just opened: run its drop / arrange step if the game has one, then betting. */
  private beginStreet() {
    const h = this.hand!;
    const rules = RULES[h.game];
    let pending: Pending | null = null;
    if (rules.pairs && h.street === 'preflop') pending = { kind: 'arrange', count: 0 };
    const n = rules.drops?.[h.street];
    if (n) pending = { kind: rules.pairs ? 'drop_pair' : 'drop', count: n };
    if (!pending) return this.startBetting();

    h.pending = pending;
    h.toAct = null;
    for (const x of h.hp.values()) x.ready = x.folded;
    const ms = this.turnMs * (pending.kind === 'arrange' ? PAIRING_TIME : BIG_HAND_TIME);
    this.turnDeadline = Date.now() + ms;
    this.turnTotal = ms;
    const handNo = this.handNo;
    const street = h.street;
    this.schedule(ms, () => {
      if (this.handNo !== handNo || this.hand?.street !== street || !this.hand.pending) return;
      for (const x of this.live()) if (!x.ready) this.autoPending(x);
      this.finishPending();
    });
    if (this.live().some(x => this.player(x.id)?.bot)) {
      this.botSchedule(() => {
        if (this.handNo !== handNo || this.hand?.street !== street || !this.hand.pending) return;
        const bots = this.live().filter(x => !x.ready && this.player(x.id)?.bot);
        for (const x of bots) this.autoPending(x);
        if (this.live().every(l => l.ready)) this.finishPending();
      });
    }
  }

  /** Time ran out: drop the lowest cards (or lowest pair), keep the order for arranging. */
  private autoPending(x: HandPlayer) {
    const p = this.hand!.pending!;
    if (p.kind === 'drop') {
      const lowest = [...x.hole].sort((a, b) => rankValue(a) - rankValue(b)).slice(0, p.count);
      x.hole = x.hole.filter(c => !lowest.includes(c));
    } else if (p.kind === 'drop_pair') {
      let worst = 0;
      const sum = (i: number) => rankValue(x.hole[i]) + rankValue(x.hole[i + 1]);
      for (let i = 2; i < x.hole.length; i += 2) if (sum(i) < sum(worst)) worst = i;
      x.hole.splice(worst, 2);
    }
    x.ready = true;
  }

  private finishPending() {
    const h = this.hand!;
    const kind = h.pending?.kind;
    h.pending = null;
    this.turnDeadline = null;
    this.say(kind === 'arrange' ? 'Pairs locked' : 'Cards dropped');
    this.startBetting();
  }

  private startBetting() {
    const h = this.hand!;
    if (h.street === 'preflop') return this.proceed(h.bbId);
    if (this.live().filter(x => !x.allIn).length <= 1) {
      // Everyone's all in: nothing to bet, so the board runs out slowly.
      this.schedule(RUNOUT_MS, () => this.endStreet());
      return;
    }
    const first = this.nextActor(this.dealerId!);
    if (first) this.setTurn(first);
    else this.endStreet();
  }

  /** A sensible starting split; players can rearrange it any time before showdown. */
  private defaultSplit(x: HandPlayer) {
    const h = this.hand!;
    const kind = RULES[h.game].split!;
    if (kind === 'triple9') {
      let best = x.hole.slice(0, 3);
      let bestScore = -Infinity;
      for (const three of combinations(x.hole, 3)) {
        const s = triple9Number(three, h.target!.value, h.target!.farthest).score;
        if (s > bestScore) { bestScore = s; best = three; }
      }
      x.hole = [...best, ...x.hole.filter(c => !best.includes(c))];
    } else if (kind === 'highlow') {
      x.hole.sort((a, b) => rankValue(b) - rankValue(a)); // big cards to High, small to Low
    }
  }

  /** Split games: the two halves of a player's hand, each with a score and a short name. */
  private halves(x: HandPlayer): { score: number; name: string; cards?: Card[] }[] {
    const h = this.hand!;
    const kind = RULES[h.game].split!;
    const n = SPLITS[kind].sizes[0];
    const a = x.hole.slice(0, n);
    const b = x.hole.slice(n);
    // Cards land one at a time and two boards alternate, so wait until every board in play has its flop.
    const open = h.board.length >= 3 && (kind === 'triple9' || h.board2.length >= 3);
    const none = { score: 0, name: '' };
    if (kind === 'triple9') {
      const num = triple9Number(a, h.target!.value, h.target!.farthest);
      return [{ score: num.score, name: num.text }, open ? bestHand([...b, ...h.board]) : none];
    }
    if (!open) return [none, none];
    const low = kind === 'highlow';
    return [bestHand([...a, ...h.board]), low ? worstHand([...b, ...h.board2]) : bestHand([...b, ...h.board2])];
  }

  private liveName(x: HandPlayer): string {
    const kind = RULES[this.hand!.game].split;
    if (!kind) return this.evaluate(x).name;
    return this.halves(x).map((s, i) => (s.name ? `${SPLITS[kind].labels[i]}: ${s.name}` : '')).filter(Boolean).join(' · ');
  }

  private evaluate(x: HandPlayer): HandScore {
    const h = this.hand!;
    const rules = RULES[h.game];
    if (rules.wild) return bestWild([...x.hole, ...h.board], isAK47Wild);
    if (rules.use) return bestUsing(x.hole, h.board, rules.use);
    return bestHand([...x.hole, ...h.board]);
  }

  private proceed(fromId: string) {
    const live = this.live();
    if (live.length === 1) return this.winByFold(live[0]);
    if (this.roundDone()) return this.endStreet();
    const next = this.nextActor(fromId);
    if (next) this.setTurn(next);
    else this.endStreet();
  }

  private setTurn(id: string) {
    const h = this.hand!;
    h.toAct = id;
    const big = h.hp.get(id)!.hole.length >= 4;
    const ms = this.player(id)?.connected ? this.turnMs * (big ? BIG_HAND_TIME : 1) : AWAY_TURN_MS;
    this.turnDeadline = Date.now() + ms;
    this.turnTotal = ms;
    const handNo = this.handNo;
    this.schedule(ms, () => {
      if (this.handNo !== handNo || this.hand?.toAct !== id || this.phase !== 'playing') return;
      const x = this.hand.hp.get(id)!;
      this.act(id, x.bet >= this.hand.currentBet ? 'check' : 'fold');
    });
    if (this.player(id)?.bot) {
      this.botSchedule(() => {
        if (this.handNo !== handNo || this.hand?.toAct !== id || this.phase !== 'playing') return;
        const d = this.botDecide(id);
        try { this.act(id, d.action, d.amount); } catch { this.act(id, 'call'); }
      });
    }
  }

  // ---------- practice bots ----------

  private botSchedule(fn: () => void) {
    if (this.botTimer) clearTimeout(this.botTimer);
    // A short, slightly random pause so bots feel like people thinking.
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      try { fn(); } catch (e) { console.error(e); }
      this.onChange();
    }, 900 + Math.random() * 1100);
    this.botTimer.unref();
  }

  /** Rough 0..1 hand strength: good enough to make bots play sensibly, not well. */
  private botStrength(x: HandPlayer): number {
    const h = this.hand!;
    const catStrength = (score: number) => [0.2, 0.45, 0.62, 0.74, 0.8, 0.85, 0.92, 0.97, 1][Math.floor(score / 15 ** 5)] ?? 0.3;
    if (h.board.length === 0) {
      const vals = x.hole.map(rankValue).sort((a, b) => b - a);
      const pair = vals.some((v, i) => vals.indexOf(v) !== i);
      const top = (vals[0] + (vals[1] ?? 0)) / 28;
      return Math.min(1, (pair ? 0.55 : 0.15) + top * 0.4 + (h.game === 'ak47' ? 0.1 : 0));
    }
    const kind = RULES[h.game].split;
    if (!kind) return catStrength(this.evaluate(x).score);
    const halves = this.halves(x);
    if (kind === 'triple9') return (Math.min(1, 1 - Math.abs(halves[0].score) / 500) + catStrength(halves[1].score)) / 2;
    if (kind === 'highlow') return (catStrength(halves[0].score) + (halves[1].score > -(15 ** 5) ? 0.7 : 0.2)) / 2;
    return (catStrength(halves[0].score) + catStrength(halves[1].score)) / 2;
  }

  private botDecide(id: string): { action: Action; amount?: number } {
    const h = this.hand!;
    const x = h.hp.get(id)!;
    const p = this.player(id)!;
    const toCall = h.currentBet - x.bet;
    let pot = 0;
    for (const o of h.hp.values()) pot += o.total;
    const strength = this.botStrength(x) + (Math.random() - 0.5) * 0.15;
    const r = Math.random();
    const raiseTo = () => {
      const want = h.currentBet + Math.max(h.minRaise, Math.round((pot * (0.4 + r * 0.4)) / this.sb) * this.sb);
      return Math.min(want, x.bet + p.chips);
    };
    if (toCall <= 0) {
      if ((strength > 0.68 && r < 0.65) || r < 0.07) return { action: 'raise', amount: raiseTo() };
      return { action: 'check' };
    }
    const price = toCall / (pot + toCall);
    if (strength > 0.85 && r < 0.45) return { action: 'raise', amount: raiseTo() };
    if (strength > price + 0.12 || r < 0.08 || toCall <= this.bb) return { action: 'call' };
    return { action: 'fold' };
  }

  private endStreet() {
    const h = this.hand!;
    for (const x of h.hp.values()) { x.bet = 0; x.acted = false; }
    h.currentBet = 0;
    h.minRaise = this.bb;
    h.toAct = null;
    this.turnDeadline = null;
    if (h.street === 'river') return this.showdown();
    if (this.live().filter(x => !x.allIn).length <= 1) {
      h.runout = true;
      // No more betting: table the hands one at a time, unless someone still has a choice they could use them for.
      if (!this.choicesLeft() && this.live().some(x => !x.shown)) return this.turnHands(() => this.dealStreet());
    }
    this.dealStreet();
  }

  /** Cards still to drop on a later street, or a split hand that can be rearranged until showdown. */
  private choicesLeft(): boolean {
    const h = this.hand!;
    const { drops, split } = RULES[h.game];
    const later: BoardStreet[] = h.street === 'preflop' ? ['flop', 'turn', 'river'] : h.street === 'flop' ? ['turn', 'river'] : ['river'];
    return !!split || later.some(st => drops?.[st]);
  }

  /** Put the next street out one card at a time; two-board games alternate boards. */
  private dealStreet() {
    const h = this.hand!;
    const street: BoardStreet = h.street === 'preflop' ? 'flop' : h.street === 'flop' ? 'turn' : 'river';
    const two = RULES[h.game].split === 'double' || RULES[h.game].split === 'highlow';
    const take = () => {
      h.deck.pop(); // burn
      return Array.from({ length: street === 'flop' ? 3 : 1 }, () => h.deck.pop()!);
    };
    const first = take();
    const second = two ? take() : [];
    h.coming = first.flatMap((card, i) => [{ board: 0 as const, card }, ...(two ? [{ board: 1 as const, card: second[i] }] : [])]);
    h.street = street;
    this.events = [];
    const pace = BOARD_PACE[h.runout ? 'allin' : 'betting'][street];
    const place = () => {
      const c = h.coming[0];
      if (!c) { h.dealing = null; this.beginStreet(); return; }
      h.dealing = { kind: 'board', down: c.board, slow: pace.slow, turnMs: pace.turn };
      this.schedule(pace.hold, () => {
        h.coming.shift();
        (c.board ? h.board2 : h.board).push(c.card);
        h.dealing = { kind: 'board', down: null, slow: pace.slow, turnMs: pace.turn };
        this.schedule(pace.turn, place);
      });
    };
    place();
  }

  /** Turn the remaining hands face up one player at a time, from the dealer's left, then go on. */
  private turnHands(then: () => void) {
    const h = this.hand!;
    const left = this.orderFromDealer(this.live().filter(x => !x.shown).map(x => x.id));
    if (!left.length) {
      h.dealing = { kind: 'show', id: null };
      this.schedule(SHOW_END_MS, () => { h.dealing = null; then(); });
      return;
    }
    h.dealing = { kind: 'show', id: left[0] };
    this.schedule(left.length === 1 ? SHOW_LAST_MS : SHOW_GAP_MS, () => {
      const x = h.hp.get(left[0])!;
      if (!x.folded) x.shown = true;
      this.turnHands(then);
    });
  }

  /** After the round: turn your own cards face up for everyone. Nobody else can do it for you. */
  showCards(id: string) {
    if (!this.canShow(id)) throw new GameError('You can only show your cards right after a round');
    this.hand!.hp.get(id)!.shown = true;
  }

  private canShow(id: string): boolean {
    const x = this.hand?.hp.get(id);
    return this.phase === 'showdown' && !!x && !x.shown && x.hole.length > 0;
  }

  private orderFromDealer(ids: string[]): string[] {
    const h = this.hand!;
    const start = h.order.indexOf(this.dealerId!);
    const rank = (id: string) => (h.order.indexOf(id) - start - 1 + h.order.length) % h.order.length;
    return [...ids].sort((a, b) => rank(a) - rank(b));
  }

  private showdown() {
    const h = this.hand!;
    h.street = 'showdown';
    h.toAct = null;
    for (const x of this.live()) x.handName = this.liveName(x); // sent once that hand is turned over
    // Chips, stats and the result wait until the last hand is up. The phase stays 'playing' until then.
    this.turnHands(() => this.settleShowdown());
  }

  private settleShowdown() {
    const h = this.hand!;
    this.phase = 'showdown';
    const live = this.live();
    const kind = RULES[h.game].split;
    // The halves that are high poker hands (Big win, best hand): not Triple 9's number or High-Low's Low.
    const highParts = kind === 'triple9' ? [1] : kind === 'double' ? [0, 1] : kind === 'highlow' ? [0] : [0];
    const high = new Map<string, { score: number; name: string; cards: Card[] }[]>();
    for (const x of live) {
      if (kind) {
        const hs = this.halves(x);
        x.scores = hs.map(s => s.score);
        x.names = hs.map((s, i) => `${SPLITS[kind].labels[i]}: ${s.name}`);
        x.handName = x.names.join(' · ');
        high.set(x.id, hs.map(s => ({ score: s.score, name: s.name, cards: s.cards ?? [] })));
      } else {
        const best = this.evaluate(x);
        x.score = best.score;
        x.handName = best.name;
        // Wild hands come back with every card: report the 5 that make the hand.
        const cards = RULES[h.game].wild ? best5Wild([...x.hole, ...h.board], isAK47Wild, best.score) : best.cards;
        high.set(x.id, [{ ...best, cards }]);
      }
    }

    const all = [...h.hp.values()];
    const levels = [...new Set(all.map(x => x.total).filter(t => t > 0))].sort((a, b) => a - b);
    const winnings = new Map<string, number>();
    const byPart = new Map<string, number[]>(); // what each player won from each half
    const why = new Map<string, Set<string>>();
    const potsWon = new Map<string, { label: string; amount: number }[]>(); // B5: per winner, per pot
    let potNo = 0;
    let prev = 0;
    let dead = all.reduce((n, x) => n + x.fee, 0); // +30s fees: dead money in the main (first contested) pot
    for (const level of levels) {
      let amount = 0;
      for (const x of all) amount += Math.min(x.total, level) - Math.min(x.total, prev);
      prev = level;
      let eligible = live.filter(x => x.total >= level);
      if (eligible.length === 0) eligible = live;
      if (amount === 0) continue;
      // Only one player put chips in at this level: nobody matched them, so they just come back.
      const contributors = all.filter(x => x.total >= level);
      if (contributors.length === 1 && !contributors[0].folded) {
        const x = contributors[0];
        x.refund = (x.refund ?? 0) + amount;
        this.player(x.id)!.chips += amount;
        continue;
      }
      amount += dead;
      dead = 0;
      const potLabel = potNo === 0 ? 'Pot' : potNo === 1 ? 'Side pot' : `Side pot ${potNo}`;
      potNo++;
      // Split games pay half to each hand; the odd cent goes to the first half.
      const shares = kind ? [Math.ceil(amount / 2), Math.floor(amount / 2)] : [amount];
      shares.forEach((share, part) => {
        if (share === 0) return;
        const score = (x: HandPlayer) => (kind ? x.scores![part] : x.score!);
        const top = Math.max(...eligible.map(score));
        const winners = this.orderFromDealer(eligible.filter(x => score(x) === top).map(x => x.id));
        const each = Math.floor(share / winners.length);
        let rem = share - each * winners.length;
        for (const id of winners) {
          const add = each + (rem > 0 ? 1 : 0);
          if (rem > 0) rem--;
          winnings.set(id, (winnings.get(id) ?? 0) + add);
          if (!byPart.has(id)) byPart.set(id, [0, 0]);
          byPart.get(id)![part] += add;
          if (add > 0) {
            const mine = potsWon.get(id) ?? potsWon.set(id, []).get(id)!;
            const row = mine.find(p => p.label === potLabel);
            if (row) row.amount += add; else mine.push({ label: potLabel, amount: add });
          }
          const x = h.hp.get(id)!;
          if (!why.has(id)) why.set(id, new Set());
          why.get(id)!.add(kind ? x.names![part] : x.handName!);
        }
      });
    }
    if (dead) for (const x of all) if (x.fee) { x.refund = (x.refund ?? 0) + x.fee; this.player(x.id)!.chips += x.fee; }
    for (const [id, amount] of winnings) {
      this.player(id)!.chips += amount;
      const x = h.hp.get(id)!;
      x.won = amount;
      const reason = [...why.get(id)!].join(' + ');
      h.winners.push({ id, amount, handName: reason });
      this.say(`${this.player(id)!.name} wins ${fmt(amount)} with ${reason}`);
    }

    // Report the round: winners with their best high hand, nets, and facts for stats and secret bets.
    const pick = (hs: { score: number; name: string; cards: Card[] }[], parts: number[]) =>
      parts.map(i => hs[i]).filter(Boolean).reduce<{ score: number; name: string; cards: Card[] } | undefined>((a, b) => (!a || b.score > a.score ? b : a), undefined);
    const winners: RoundWinnerInput[] = h.winners.map(w => {
      const parts = byPart.get(w.id) ?? [w.amount, 0];
      const hs = high.get(w.id) ?? [];
      const wonParts = highParts.filter(i => parts[i] > 0);
      const cards = (pick(hs, wonParts) ?? pick(hs, highParts))?.cards;
      return {
        ...w,
        ...(cards?.length ? { cards: [...cards] } : {}),
        counted: w.amount, // both halves count toward the 10 BB test
        highHand: wonParts.some(i => hs[i] && categoryOf(hs[i].score) >= FULL_HOUSE),
      };
    });
    const facts: RoundFacts = {};
    const nets: Record<string, number> = {};
    for (const x of all) {
      const f: PlayerFacts = { won: x.won, holeCards: [...x.hole], showdown: !x.folded };
      const b = x.folded ? undefined : pick(high.get(x.id) ?? [], highParts);
      if (b) { f.highScore = b.score; f.highName = b.name; f.highCards = [...b.cards]; }
      const parts = byPart.get(x.id);
      f.wonHigh = parts ? highParts.reduce((n, i) => n + parts[i], 0) : x.won;
      facts[x.id] = f;
      nets[x.id] = x.won + (x.refund ?? 0) - x.total - x.fee;
    }
    this.recordResult({ game: h.game, winners, nets, facts, pots: Object.fromEntries(potsWon) });
    this.botReact(false);
    this.schedule(SHOWDOWN_MS, () => this.nextHand());
  }

  private winByFold(w: HandPlayer) {
    const h = this.hand!;
    // Won mid-deal (the others left): cards that never arrived stay in the deck.
    if (h.dealing?.kind === 'hole') for (const x of h.hp.values()) x.hole.length = Math.min(x.hole.length, x.dealt);
    h.dealing = null;
    h.coming = [];
    let total = 0;
    let matched = 0; // the most anyone else put in: the winner's chips above that were never called
    // +30s fees are dead money: always part of the pot, never refunded.
    for (const x of h.hp.values()) { total += x.total + x.fee; x.bet = 0; if (x !== w) matched = Math.max(matched, x.total); }
    const uncalled = Math.max(0, w.total - matched);
    w.refund = uncalled;
    total -= uncalled;
    this.player(w.id)!.chips += total + uncalled;
    w.won = total;
    h.winners = [{ id: w.id, amount: total }];
    h.street = 'showdown';
    h.toAct = null;
    this.turnDeadline = null;
    this.phase = 'showdown';
    this.say(`${this.player(w.id)!.name} wins ${fmt(total)}`);
    const facts: RoundFacts = {};
    const nets: Record<string, number> = {};
    for (const x of h.hp.values()) {
      facts[x.id] = { won: x.won, holeCards: [...x.hole], showdown: false };
      nets[x.id] = x.won + (x.refund ?? 0) - x.total - x.fee;
    }
    this.recordResult({ game: h.game, winners: [{ id: w.id, amount: total }], nets, facts, foldWin: true, pots: { [w.id]: [{ label: 'Pot', amount: total }] } });
    this.botReact(true);
    this.schedule(FOLD_WIN_MS, () => this.nextHand());
  }

  // ---------- what each player is allowed to see ----------

  view(forId: string): TableView {
    const h = this.hand;
    const me = h?.hp.get(forId);
    const myChips = this.player(forId)?.chips ?? 0;
    const bj = this.bj;
    const house = this.house;
    const seats: SeatView[] = this.players.map(p => {
      const x = h?.hp.get(p.id);
      if (house) {
        const net = house.net(p.id);
        return {
          id: p.id, name: p.name, chips: p.chips, connected: p.connected, bot: p.bot, sittingOut: p.sittingOut, extensionsLeft: EXTENSIONS_PER_NIGHT - p.extUsed,
          inHand: house.inRound(p.id), folded: false, allIn: false, bet: house.staked(p.id), cards: [],
          won: net && net > 0 ? net : undefined, waiting: house.waiting(p.id),
        };
      }
      const y = bj?.players.find(z => z.id === p.id);
      if (bj) {
        // While results land, a stack stays as it was until its own result is shown.
        const held = bj.step === 'settle' && !this.bjLanded(p.id) && (!!y?.bet || p.id === bj.bankerId);
        return {
          id: p.id, name: p.name, chips: held ? bj.before!.get(p.id) ?? p.chips : p.chips, connected: p.connected, bot: p.bot, sittingOut: p.sittingOut, extensionsLeft: EXTENSIONS_PER_NIGHT - p.extUsed,
          inHand: !!y?.bet || p.id === bj.bankerId, folded: false, allIn: false,
          bet: this.bjLanded(p.id) ? 0 : y?.staked ?? 0, cards: [],
          won: (this.bjLanded(p.id) && Math.max(0, (p.id === bj.bankerId ? bj.bankNet : y?.net) ?? 0)) || undefined,
          waiting: (bj.step === 'bet' && y?.bet === null) || (bj.step === 'insurance' && y?.insurance === null),
        };
      }
      let cards: (Card | null)[] = [];
      if (x && (!x.folded || x.shown || p.id === forId)) {
        const show = p.id === forId || x.shown;
        const here = h!.dealing?.kind === 'hole' ? x.hole.slice(0, x.dealt) : x.hole;
        cards = here.map(c => (show ? c : null));
      }
      return {
        id: p.id, name: p.name, chips: p.chips, connected: p.connected, bot: p.bot, sittingOut: p.sittingOut, extensionsLeft: EXTENSIONS_PER_NIGHT - p.extUsed,
        inHand: !!x, folded: !!x?.folded, allIn: !!x?.allIn, bet: x?.bet ?? 0, cards,
        handName: x?.shown && !x.folded ? x.handName : undefined,
        shown: x?.shown || undefined,
        won: x?.won || undefined,
        waiting: !!(h?.pending && x && !x.folded && !x.ready),
      };
    });
    let pot = 0;
    if (h) for (const x of h.hp.values()) pot += x.total - x.bet + x.fee;
    const currentBet = h?.currentBet ?? 0;
    const callAmount = me ? Math.min(Math.max(0, currentBet - me.bet), myChips) : 0;
    const maxRaiseTo = me ? me.bet + myChips : 0;
    let myHandName: string | null = null;
    // In drop games the name is only meaningful once you're down to the cards you'll play.
    const settled = !(RULES[h?.game ?? 'holdem'].drops) || (me?.hole.length ?? 0) <= 2;
    const split = h ? RULES[h.game].split : undefined;
    if (h && me && !me.folded && (h.board.length >= 3 || split === 'triple9') && settled) {
      const key = `${me.hole.join()}|${h.board.length}|${h.board2.length}`;
      // While cards are landing the name stays as it was, so it can't beat the card being turned over.
      if (me.liveKey !== key && (!h.dealing || h.dealing.kind === 'show')) { me.liveKey = key; me.liveName = this.liveName(me); }
      myHandName = me.handName ?? me.liveName ?? null;
    }

    return {
      code: this.code,
      you: forId,
      hostId: this.hostId,
      phase: this.phase,
      game: house ? house.kind : bj ? 'blackjack' : h?.game ?? null,
      handNo: this.handNo,
      street: h?.street ?? null,
      dealerId: this.dealerId,
      chooserId: this.chooserId,
      practice: this.practice,
      sbId: h?.sbId ?? null,
      bbId: h?.bbId ?? null,
      seats,
      board: h?.board ?? [],
      board2: h?.board2 ?? [],
      split: split ?? null,
      target: h?.target ?? null,
      pot,
      toAct: this.whoseTurn(),
      turnMsLeft: this.turnDeadline ? Math.max(0, this.turnDeadline - Date.now()) : null,
      turnMsTotal: this.turnTotal,
      currentBet,
      callAmount,
      minRaiseTo: Math.min(currentBet + (h?.minRaise ?? this.bb), maxRaiseTo),
      maxRaiseTo,
      myHandName,
      pending: h?.pending ?? null,
      dealing: h?.dealing ?? null,
      canShow: this.canShow(forId),
      myReady: !!me?.ready,
      pairs: !!(h && RULES[h.game].pairs),
      wild: !!(h && RULES[h.game].wild),
      blinds: { sb: this.sb, bb: this.bb },
      startingChips: this.startingChips,
      winners: h?.winners ?? [],
      log: this.log.slice(-12),
      chat: this.chat.filter(m => !this.hasBlocked(forId, m.from)),
      blocked: [...this.blocks.get(forId) ?? []].map(([id, name]) => ({ id, name })),
      reported: [...this.reports.get(forId)?.ids ?? []],
      events: this.events,
      lastResult: this.lastResult,
      roomName: this.roomName,
      settings: { startingChips: this.startingChips, turnSecs: this.turnSecs, secretBets: { ...this.secretBets }, oneGame: this.oneGame },
      limits: { bb: this.bb, house: { ...this.houseLimits } },
      lastPick: this.lastPick,
      confirm: this.confirm && { game: this.confirm.game, deadlineMs: this.confirm.deadlineMs, bb: this.confirm.bb, min: this.confirm.min, max: this.confirm.max, noDealer: this.confirm.noDealer, botHouse: this.confirm.botHouse },
      canExtend: !this.extendBlock(forId),
      bj: bj ? this.bjView(forId) : null,
      bac: house?.kind === 'baccarat' ? house.view(forId) : null,
      craps: house?.kind === 'craps' ? house.view() : null,
      summary: this.summary,
      league: this.league && {
        code: this.league.code,
        name: this.league.name,
        linked: this.leagueLinks.has(forId),
        members: [...this.leagueLinks.keys()].filter(id => this.player(id)).length,
        saved: this.leagueSave,
      },
      tournament: this.tournamentView(),
    };
  }
}
