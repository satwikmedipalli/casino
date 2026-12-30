// Amounts everywhere are integer cents (1000 = 10.00) so blinds like 0.10 stay exact.
export type Card = string; // rank + suit, e.g. "As", "Td", "7c"

export type PokerGameId =
  | 'holdem' | 'irish' | 'three_card' | 'ak47' | 'triple9' | 'triple9_custom'
  | 'omaha5' | 'omaha6' | 'double_board' | 'high_low';
export type GameId = PokerGameId | 'blackjack' | 'baccarat' | 'craps';

/** maxPlayers: how many players one 52-card deck can deal this game to. */
export interface GameInfo { id: GameId; name: string; blurb: string; ready: boolean; maxPlayers: number }

export const GAMES: GameInfo[] = [
  { id: 'holdem', name: "Texas Hold'em", blurb: '2 cards, best 5 with the board', ready: true, maxPlayers: 9 },
  { id: 'irish', name: 'Irish', blurb: '3 cards, drop 1 before betting starts', ready: true, maxPlayers: 9 },
  { id: 'three_card', name: '3 Card', blurb: 'Keep 3, play your best 2', ready: true, maxPlayers: 9 },
  { id: 'ak47', name: 'AK47', blurb: 'Every A, K, 4 and 7 is wild', ready: true, maxPlayers: 9 },
  { id: 'triple9', name: 'Triple 9', blurb: '5 cards: 3 for 999, 2 for poker', ready: true, maxPlayers: 8 },
  { id: 'triple9_custom', name: 'Triple 9 Custom', blurb: 'Dealer picks the target number', ready: true, maxPlayers: 8 },
  { id: 'omaha5', name: '5 Card Omaha', blurb: '5 cards, drop 1 before each board', ready: true, maxPlayers: 8 },
  { id: 'omaha6', name: '6 Card Omaha', blurb: 'Lock 3 pairs, drop a pair each street', ready: true, maxPlayers: 7 },
  { id: 'double_board', name: 'Double Board', blurb: '4 cards, two boards, split pot', ready: true, maxPlayers: 9 },
  { id: 'high_low', name: 'High-Low', blurb: 'Best hand on High, worst on Low', ready: true, maxPlayers: 9 },
  { id: 'blackjack', name: 'Blackjack', blurb: 'Closest to 21 beats the bank', ready: true, maxPlayers: 9 },
  { id: 'baccarat', name: 'Baccarat', blurb: 'Bet Player, Banker or Tie', ready: true, maxPlayers: 9 },
  { id: 'craps', name: 'Craps', blurb: 'Everyone bets the dice: you are the house', ready: true, maxPlayers: 9 },
];

/** The four tiles of the game picker. Poker opens its own list of ways to play. */
export type GameCategory = 'poker' | 'blackjack' | 'baccarat' | 'craps';
export const CATEGORIES: { id: GameCategory; name: string; blurb: string }[] = [
  { id: 'poker', name: 'Poker', blurb: "Everyone plays each other. 10 ways to play, from Hold'em to Triple 9" },
  { id: 'blackjack', name: 'Blackjack', blurb: 'Get closer to 21 than the bank, without going over' },
  { id: 'baccarat', name: 'Baccarat', blurb: 'Bet Player, Banker or Tie. Closest to 9 wins' },
  { id: 'craps', name: 'Craps', blurb: 'Everyone bets on the dice. Take turns to roll' },
];
/**
 * No dealer: the table itself is the bank. It stands in for a player id wherever the bank is named
 * (bankerId, houseId, nets, feed lines) and is never a seat.
 */
export const HOUSE_ID = 'house';
export const HOUSE_NAME = 'The house';
/** Blackjack, Baccarat and Craps: one player (or the table, with no dealer) is the bank/house and everyone plays against it. */
export const isHouseGame = (g: GameId | null | undefined): boolean => g === 'blackjack' || g === 'baccarat' || g === 'craps';
export const categoryOf = (g: GameId): GameCategory => (g === 'blackjack' || g === 'baccarat' || g === 'craps' ? g : 'poker');

export type Phase = 'lobby' | 'choosing' | 'playing' | 'showdown' | 'night_over';
export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type Action = 'fold' | 'check' | 'call' | 'raise' | 'allin';

/** A step where everyone acts at once instead of in turn. */
export type PendingKind = 'drop' | 'arrange' | 'drop_pair';
export interface Pending { kind: PendingKind; count: number }

/** Games where you split your hole cards into two hands, each playing for half the pot. */
export type SplitKind = 'triple9' | 'double' | 'highlow';
export const SPLITS: Record<SplitKind, { sizes: [number, number]; labels: [string, string] }> = {
  triple9: { sizes: [3, 2], labels: ['Number', 'Poker'] },
  double: { sizes: [2, 2], labels: ['Board 1', 'Board 2'] },
  highlow: { sizes: [2, 2], labels: ['High', 'Low'] },
};
export interface Target { value: number; farthest: boolean }

export const isAK47Wild = (card: Card) => 'AK47'.includes(card[0]);

export interface SeatView {
  id: string;
  name: string;
  chips: number;
  connected: boolean;
  bot: boolean;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  bet: number;
  cards: (Card | null)[]; // null = face down
  handName?: string;
  shown?: boolean; // poker: these cards are face up for the whole table
  won?: number;
  waiting: boolean; // still has to drop / arrange cards
  sittingOut: boolean;    // joined mid-round: plays from the next round
  extensionsLeft: number; // +30s chips left tonight (5 - used)
}

// ---------- Blackjack: the player who picks it is the bank ----------
export type BJAction = 'hit' | 'stand' | 'double' | 'split' | 'surrender';
/** deal: the opening cards, one at a time · peek: the bank checks for Blackjack · settle: results land one player at a time. */
export type BJStep = 'bet' | 'deal' | 'insurance' | 'peek' | 'play' | 'bank' | 'settle' | 'done';
export type BJResult = 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'surrender';
export type BJVariant = 'classic' | 'freebet';
export type BJSide = 'pp' | 't213' | 'buster';
/** House rules the bank picks when it deals Blackjack. */
export interface BJRules {
  variant: BJVariant;
  decks: number;      // 2, 4, 6 or 8
  h17: boolean;       // bank hits soft 17
  das: boolean;       // double after split
  surrender: boolean; // late surrender (Classic only)
  sides: Record<BJSide, boolean>;
}
export const BJ_VARIANTS: { id: BJVariant; name: string; blurb: string }[] = [
  { id: 'classic', name: 'Classic', blurb: 'Blackjack pays 3 to 2. Double, split and insurance.' },
  { id: 'freebet', name: 'Free Bet', blurb: 'Free doubles on hard 9, 10, 11 and free splits on every pair but 10s. The catch: if the bank finishes on 22, every hand still in pushes.' },
];
export const BJ_SIDES: { id: BJSide; name: string; blurb: string; pays: string }[] = [
  { id: 'pp', name: 'Perfect Pairs', blurb: 'Your first two cards are a pair', pays: 'Mixed 6:1 · Coloured 12:1 · Perfect 25:1' },
  { id: 't213', name: '21+3', blurb: 'Your two cards + the bank\'s up card make a poker hand', pays: 'Flush 5:1 · Straight 10:1 · Trips 30:1 · Straight flush 40:1 · Suited trips 100:1' },
  { id: 'buster', name: 'Buster', blurb: 'The bank busts: more cards, bigger pay', pays: '3 cards 1:1 · 4 2:1 · 5 9:1 · 6 50:1 · 7 100:1 · 8+ 250:1' },
];
/** A card lying face down (a null at the end of its hand), or turning over (`turning`, the face is in the hand). */
export interface BJTurnView {
  n: number;           // send it back with bj_turn
  id: string;          // whose card: a player, or the bank
  hand: number | null; // which of the player's hands; null = the bank's
  by: string | null;   // who may peel it
  big: boolean;        // it matters: longer hold, slower turn
  turning: boolean;
  ms: number;          // how long the turn takes
  card?: Card;         // only ever sent to the person peeling it
}
/** `total` counts turned cards only. */
export interface BJHandView { cards: (Card | null)[]; bet: number; free: number; total: number; soft: boolean; doubled: boolean; done: boolean; result?: BJResult }
export interface BJSideResult { id: BJSide; stake: number; name: string | null; win: number } // win: profit, or −stake when it lost
export interface BJSeatView {
  id: string;
  bet: number | null; // null = hasn't bet yet; 0 = sitting out
  hands: BJHandView[];
  insurance: number | null; // null = hasn't decided
  sides: Partial<Record<BJSide, number>>;
  sideResults: BJSideResult[];
  net?: number; // after settling: what this player won (+) or lost (-)
}
export interface BJView {
  min: number;
  max: number;
  bankerId: string; // HOUSE_ID with no dealer
  step: BJStep;
  players: BJSeatView[]; // seat order from the bank's left
  dealer: (Card | null)[];
  dealerTotal: number | null;
  turn: BJTurnView | null;
  busy: boolean;   // a card is on its way: no moves yet
  peeked: boolean; // the bank checked: no Blackjack
  bankNet?: number;
  /** Everything the players have put in against the bank this round (bets, doubles, splits, sides, insurance). */
  atStake: number;
  /** Practice: a bot is the bank. */
  botBank: boolean;
  active: { id: string; hand: number } | null;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
  freeDouble: boolean; // Free Bet: this double is on the house
  freeSplit: boolean;
  insuranceCost: number;
  rules: BJRules;
}

// ---------- Baccarat: the player who picks it is the house. No commission anywhere. ----------
export type BacVariant = 'classic' | 'ez' | 'super6' | 'chemmy' | 'squeeze';
export const BAC_VARIANTS: { id: BacVariant; name: string; blurb: string }[] = [
  { id: 'classic', name: 'Classic', blurb: 'Bet on Player, Banker or Tie. Closest to 9 wins. Player and Banker pay 1:1, Tie pays 8:1.' },
  { id: 'ez', name: 'EZ Baccarat', blurb: 'Like Classic, but when Banker wins with three cards totalling 7, Banker bets push. Adds Dragon 7 (40:1) and Panda 8 (25:1).' },
  { id: 'super6', name: 'Super 6', blurb: 'Like Classic, but a Banker win on a total of 6 pays half.' },
  { id: 'chemmy', name: 'Chemin de Fer', blurb: 'Everyone bets on the Player hand against the house. The biggest bettor decides whether to draw on a 5.' },
  { id: 'squeeze', name: 'Squeeze', blurb: 'Classic rules, but players open every card. If nobody backs a side, the biggest bettor squeezes that hand too, with the full turn timer for each card.' },
];
export type BacSpot = 'player' | 'banker' | 'tie' | 'ppair' | 'bpair' | 'perfect' | 'dragonP' | 'dragonB' | 'big' | 'small' | 'dragon7' | 'panda8';
export type BacSideGroup = 'pairs' | 'dragon' | 'bigsmall';
export const BAC_SPOTS: { id: BacSpot; name: string; pays: string; group?: BacSideGroup; ez?: boolean }[] = [
  { id: 'player', name: 'Player', pays: '1:1' },
  { id: 'tie', name: 'Tie', pays: '8:1' },
  { id: 'banker', name: 'Banker', pays: '1:1' },
  { id: 'ppair', name: 'Player Pair', pays: '11:1', group: 'pairs' },
  { id: 'bpair', name: 'Banker Pair', pays: '11:1', group: 'pairs' },
  { id: 'perfect', name: 'Perfect Pair', pays: '25:1', group: 'pairs' },
  { id: 'dragonP', name: 'Dragon Player', pays: 'up to 30:1', group: 'dragon' },
  { id: 'dragonB', name: 'Dragon Banker', pays: 'up to 30:1', group: 'dragon' },
  { id: 'big', name: 'Big', pays: '0.54:1', group: 'bigsmall' },
  { id: 'small', name: 'Small', pays: '1.5:1', group: 'bigsmall' },
  { id: 'dragon7', name: 'Dragon 7', pays: '40:1', ez: true },
  { id: 'panda8', name: 'Panda 8', pays: '25:1', ez: true },
];
export const BAC_SIDE_GROUPS: { id: BacSideGroup; name: string; blurb: string }[] = [
  { id: 'pairs', name: 'Pairs', blurb: 'Player Pair or Banker Pair 11:1 (first two cards). Perfect Pair 25:1 (same suit, either hand).' },
  { id: 'dragon', name: 'Dragon Bonus', blurb: 'Pick a side. Win by 9: 30:1, by 8: 10:1, 7: 6:1, 6: 4:1, 5: 2:1, 4: 1:1, a natural win 1:1.' },
  { id: 'bigsmall', name: 'Big / Small', blurb: 'Big: 5 or 6 cards dealt, pays 0.54:1. Small: only 4 cards, pays 1.5:1.' },
];
export interface BacRules { variant: BacVariant; sides: Record<BacSideGroup, boolean>; mini: boolean }
export type BacStep = 'bet' | 'squeeze' | 'draw' | 'deal' | 'done';
export interface BacRoadCell { w: 'P' | 'B' | 'T'; pp: boolean; bp: boolean; n: number }
export interface BacSeatView { id: string; bets: Partial<Record<BacSpot, number>>; placed: boolean; results?: { spot: BacSpot; win: number }[]; net?: number }
export type BacSide = 'player' | 'banker';
/** Where a card is lifted from: the sides and corners, as on a compass. */
export const PEEL_EDGES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type PeelEdge = (typeof PEEL_EDGES)[number];
/** How far (0 to 1) the squeezer has bent the card everyone is watching. Never says what the card is. */
export interface PeelMsg { side: BacSide; i: number; edge: PeelEdge; amt: number }
/** The card in the middle. by = the player squeezing it, or null when the table turns it. */
export interface BacFocus extends PeelMsg { by: string | null; open: boolean }
export interface BacView {
  min: number;
  max: number;
  bankerId: string; // HOUSE_ID with no dealer
  rules: BacRules;
  step: BacStep;
  player: (Card | null)[];
  banker: (Card | null)[];
  playerTotal: number | null;
  bankerTotal: number | null;
  winner: 'player' | 'banker' | 'tie' | null;
  natural: boolean;
  seats: BacSeatView[];
  squeeze: { player: string | null; banker: string | null }; // who opens each hand (null = the table)
  focus: BacFocus | null;
  decider: string | null; // Chemin de Fer: who decides to draw on 5
  myCard: Card | null; // the one card you're squeezing right now, before it's open to everyone
  road: BacRoadCell[];
  bankNet?: number;
  /** Coup number within this baccarat session (1-based). */
  coupNo?: number;
}

// ---------- Craps: the player who picks it is the house; the dice pass to the left ----------
export type CrapsPoint = 4 | 5 | 6 | 8 | 9 | 10;
export const CRAPS_POINTS: CrapsPoint[] = [4, 5, 6, 8, 9, 10];
/**
 * Bet keys: pass, dontpass, passodds, dontodds, come, dontcome, field, any7, anycraps, yo, horn,
 * place4..place10, hard4/6/8/10, and where come / don't come bets travel: come4.., comeodds4.., dc4.., dcodds4..
 */
export type CrapsKey = string;
export interface CrapsRoll { d: [number, number]; t: number; point: number | null; note: string }
export interface CrapsSeatView { id: string; bets: Record<CrapsKey, number>; net: number }
export interface CrapsWin { id: string; key: CrapsKey; win: number } // win > 0 paid, < 0 lost, 0 returned
export interface CrapsView {
  min: number;
  max: number;
  bankerId: string; // HOUSE_ID with no dealer
  shooterId: string;
  point: number | null;
  step: 'bet' | 'rolling' | 'done';
  dice: [number, number] | null; // null until both have landed
  /** Mid-roll: the first die, once it has landed. */
  firstDie: number | null;
  rollNo: number;
  history: CrapsRoll[];
  seats: CrapsSeatView[];
  lastWins: CrapsWin[];
  bankNet: number;
  ended: string | null;
  /** Who may stop craps between rolls: the shooter, and the house (no dealer: whoever picked the game). */
  stopIds: string[];
}
const CRAPS_NAMES: Record<string, string> = {
  pass: 'Pass line', dontpass: "Don't pass", passodds: 'Pass odds', dontodds: "Don't pass odds", come: 'Come', dontcome: "Don't come",
  field: 'Field', any7: 'Any 7', anycraps: 'Any craps', yo: 'Yo 11', horn: 'Horn',
};
/** A bet key as words, e.g. place6 -> "Place 6", dc9 -> "Don't come 9". */
export function crapsName(key: CrapsKey): string {
  if (CRAPS_NAMES[key]) return CRAPS_NAMES[key];
  const n = key.replace(/\D/g, '');
  if (key.startsWith('place')) return `Place ${n}`;
  if (key.startsWith('hard')) return `Hard ${n}`;
  if (key.startsWith('comeodds')) return `Come ${n} odds`;
  if (key.startsWith('come')) return `Come ${n}`;
  if (key.startsWith('dcodds')) return `Don't come ${n} odds`;
  if (key.startsWith('dc')) return `Don't come ${n}`;
  return key;
}
export const CRAPS_HELP: { key: string; name: string; text: string }[] = [
  { key: 'pass', name: 'Pass Line', text: 'Come-out: 7 or 11 wins, 2, 3 or 12 loses, anything else becomes the point. Then the point before a 7 wins. 1:1.' },
  { key: 'dontpass', name: "Don't Pass", text: 'The opposite: come-out 2 or 3 wins, 12 pushes, 7 or 11 loses. Then a 7 before the point wins. 1:1.' },
  { key: 'odds', name: 'Odds', text: 'Back your line or come bet once there is a point. True odds: 4/10 pay 2:1, 5/9 3:2, 6/8 6:5. Up to 3x, 4x, 5x.' },
  { key: 'come', name: "Come / Don't Come", text: 'Like Pass and Don\'t Pass, but starting from the next roll. The number they land on is their own point.' },
  { key: 'field', name: 'Field', text: 'One roll: 3, 4, 9, 10, 11 pay 1:1, 2 pays 2:1, 12 pays 3:1. 5, 6, 7, 8 lose.' },
  { key: 'place', name: 'Place', text: 'The number before a 7. 4/10 pay 9:5, 5/9 7:5, 6/8 7:6. Stays up after a win. Off on the come-out.' },
  { key: 'hard', name: 'Hardways', text: 'The number as a pair (2+2, 3+3, 4+4, 5+5) before a 7 or the easy way. Hard 4/10 7:1, hard 6/8 9:1.' },
  { key: 'props', name: 'One-roll bets', text: 'Any 7 4:1. Any Craps (2, 3, 12) 7:1. Yo (11) 15:1. Horn (2, 3, 11, 12): 2 or 12 pays 27:4, 3 or 11 pays 3:1.' },
];

// ---------- Party room: settings, dealer limits, seat colours ----------
/** Seat colour = PLAYER_COLORS[seat]: 9 colours for 9 seats. */
export const PLAYER_COLORS = ['#ffd23f', '#5fd38a', '#ff8ab8', '#7cc4ff', '#c59bff', '#ffb36b', '#7ee2d0', '#e0e0e0', '#ff9a9d'];
export const TURN_SECS = [20, 30, 45, 60] as const;
export type TurnSecs = typeof TURN_SECS[number];
export const EXTENSIONS_PER_NIGHT = 5;
export const ROOM_NAME_MAX = 24;
/** oneGame: null = dealer's choice; a game id = every dealer deals that game (the deal still rotates). */
export interface RoomSettings { startingChips: number; turnSecs: TurnSecs; secretBets: { on: boolean; amount: number }; oneGame: GameId | null }
/** Who the bank is. Neither = the player who picked. noDealer = the table itself; botHouse = a bot (practice only). */
export interface BankChoice { noDealer?: boolean; botHouse?: boolean }
/** rules: BJRules | BacRules | {} per game. */
export interface HouseLimits extends BankChoice { min: number; max: number; rules?: unknown }
export type HouseGameId = 'blackjack' | 'baccarat' | 'craps';
export interface LastPick { game: GameId; target?: number; farthest?: boolean }
/** The dealer's 10s Keep/Change step before a deal. */
export interface Confirm extends BankChoice { game: GameId; deadlineMs: number; bb?: number; min?: number; max?: number }

/** Poker cards on the move. Nobody can act while this is set. */
export type PokerDealing =
  | { kind: 'hole'; cards: number } // each player is getting this many, one at a time
  | { kind: 'board'; down: 0 | 1 | null; slow: 0 | 1 | 2 | 3; turnMs: number } // down = the board holding a face-down card
  | { kind: 'show'; id: string | null }; // whose hand turns over next

export interface TableView {
  code: string;
  you: string;
  hostId: string;
  phase: Phase;
  game: GameId | null;
  handNo: number;
  street: Street | null;
  dealerId: string | null;
  chooserId: string | null; // who picks the game (the dealer, or you in practice)
  practice: boolean;
  sbId: string | null;
  bbId: string | null;
  seats: SeatView[];
  board: Card[];
  board2: Card[]; // second board for Double Board and High-Low
  split: SplitKind | null;
  target: Target | null; // Triple 9
  pot: number; // collected from earlier streets (excludes bets in front of players)
  toAct: string | null;
  turnMsLeft: number | null;
  turnMsTotal: number;
  currentBet: number;
  callAmount: number;
  minRaiseTo: number;
  maxRaiseTo: number;
  myHandName: string | null;
  pending: Pending | null;
  dealing: PokerDealing | null;
  canShow: boolean; // poker, after a round: you can turn your cards face up for everyone
  myReady: boolean;
  pairs: boolean; // 6 Card Omaha: hole cards are held as consecutive pairs
  wild: boolean;  // AK47
  blinds: { sb: number; bb: number };
  startingChips: number;
  winners: { id: string; amount: number; handName?: string }[];
  log: string[];
  chat: ChatMsg[]; // without the messages of people you blocked
  blocked: { id: string; name: string }[]; // only yours: nobody else is told
  reported: number[]; // ids of the messages you reported
  events: RoundEvent[];          // this street / phase, in order
  lastResult: LastResult | null; // the previous round; null only before the first one ends
  bj: BJView | null;
  bac: BacView | null;
  craps: CrapsView | null;
  summary: NightSummary | null; // B5: set once the host ends the night (phase 'night_over')
  roomName: string;
  settings: RoomSettings;
  limits: { bb: number; house: Partial<Record<HouseGameId, HouseLimits>> };
  lastPick: LastPick | null;
  confirm: Confirm | null;
  canExtend: boolean; // you can buy +30s right now
  league: TableLeague | null;         // this table plays for a league
  tournament: TournamentView | null;  // tournament mode is on
}

// ---------- Round feed, last result, reactions (shared by every game) ----------

/** One step in the "This round" feed. Poker uses post..allin; house games add the rest. */
export type RoundEventKind =
  | 'post' | 'check' | 'bet' | 'call' | 'raise' | 'fold' | 'allin'
  | 'takedown' | 'hit' | 'stand' | 'double' | 'split' | 'surrender' | 'insure'
  | 'squeeze' | 'reveal' | 'draw' | 'roll' | 'bust' | 'blackjack' | 'done';
/** `note` is short free text the game wants shown with the line, e.g. a dice total or a bet spot. */
export interface RoundEvent { who: string; kind: RoundEventKind; amount?: number; note?: string }

export interface LastResultWinner { id: string; amount: number; handName?: string; cards?: Card[] }
/** The previous round, kept until the next one ends. nets include the house in house games. */
export interface LastResult {
  handNo: number;
  game: GameId;
  winners: LastResultWinner[];
  nets: Record<string, number>; // with no dealer the bank is HOUSE_ID
  big: string[];      // ids that get the full-screen Big win
  foldWin?: boolean;  // poker: everyone else folded (no hand name or cards)
  /** B5, poker: per winner, the pots they won in order ("Pot", "Side pot", "Side pot 2"…). Refunds are left out. */
  pots?: Record<string, ResultPot[]>;
  /** B5: ids whose hand this round is now the best hand of the night (ties with an earlier hand don't count). */
  bestTonight?: string[];
}
export interface ResultPot { label: string; amount: number }

export type ReactKind = 'bluff' | 'lucky' | 'nit' | 'tilt' | 'fish' | 'cry' | 'shipit' | 'ggez';
/** The 8 trash-talk reactions, in the order of the 4x2 grid. */
export const REACTIONS: { kind: ReactKind; label: string }[] = [
  { kind: 'bluff', label: 'BLUFF?' },
  { kind: 'lucky', label: 'LUCKY' },
  { kind: 'nit', label: 'NIT' },
  { kind: 'tilt', label: 'TILT' },
  { kind: 'fish', label: 'FISH' },
  { kind: 'cry', label: 'CRY' },
  { kind: 'shipit', label: 'SHIP IT' },
  { kind: 'ggez', label: 'GG EZ' },
];
export const isReactKind = (k: unknown): k is ReactKind => REACTIONS.some(r => r.kind === k);

/** A chat line: text from a player, a reaction, or a system line (from = '') at the end of each round. */
export interface ChatMsg { id: number; from: string; name: string; text?: string; reaction?: ReactKind; system?: boolean }

export const QUICK_CHAT = ['Nice hand', 'Hurry up', 'All in?', 'GG'];
export const CHAT_MAX = 120;
export const REPORT_REASONS = { hate: 'Hate or slurs', bullying: 'Bullying or threats', sexual: 'Sexual content', spam: 'Spam or other' } as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** A secret bet someone just hit (the live set itself is never sent). Filled in by Secret bets. */
export interface SecretHit {
  id: string; name: string; hitter: string; amount: number; payers: string[];
  text: string;       // what they did, e.g. "Won a pot holding a 7 and a 2"
  hitterName: string;
  total: number;      // what the hitter collected (each payer pays min(amount, their chips))
  paid: Record<string, number>; // payer id -> what they paid
  payerName?: string;  // set when exactly one player paid
}

export type ClientMsg =
  | { t: 'create'; name: string; startingChips: number; bb: number; bots?: number; weekday?: string; ref?: string } // any bots = practice with 4; ref = this one tap, so asking again never makes a second party
  | { t: 'rename'; name: string }   // host only
  | { t: 'settings'; startingChips?: number; turnSecs?: number; bb?: number; secretBets?: { on: boolean; amount: number }; oneGame?: GameId | null } // host only
  | { t: 'limits'; keep: true } | ({ t: 'limits'; keep: false; bb?: number; min?: number; max?: number } & BankChoice) // the dealer, during confirm
  | { t: 'extend' }
  | { t: 'join'; code: string; name: string; token?: string; ref?: string }
  | { t: 'start' }
  | { t: 'choose'; game: GameId; target?: number; farthest?: boolean; bj?: { min: number; max: number; rules?: Partial<BJRules> } & BankChoice; bac?: { min: number; max: number; rules?: Partial<BacRules> } & BankChoice; craps?: { min: number; max: number } & BankChoice }
  | { t: 'act'; action: Action; amount?: number }
  | { t: 'discard'; cards: Card[] }
  | { t: 'arrange'; cards: Card[] }
  | { t: 'show_cards' } // poker, after a round: turn your own cards face up
  | { t: 'rebuy' }
  | { t: 'bj_bet'; amount: number; sides?: Partial<Record<BJSide, number>> } // 0 = sit this round out
  | { t: 'bj_insure'; take: boolean }
  | { t: 'bj_act'; action: BJAction }
  | { t: 'bj_turn'; n: number } // turn the face-down card you are peeling
  | { t: 'bac_bet'; bets: Partial<Record<BacSpot, number>> } // empty = sit this one out
  | { t: 'bac_add'; spot: BacSpot; amount: number } // live: put a chip on a spot (everyone sees it)
  | { t: 'bac_take'; spot: BacSpot }   // live: take your chips back off a spot, until Done
  | { t: 'bac_done' }                  // live: lock in your bets for this coup
  | { t: 'bac_open'; side?: BacSide; i?: number } // squeeze: turn the card in the middle face up for everyone
  | { t: 'bac_peel'; edge: PeelEdge; amt: number } // squeeze: how far the card is bent, for the others to watch
  | { t: 'bac_draw'; draw: boolean }   // Chemin de Fer: draw or stand on 5
  | { t: 'craps_bet'; key: CrapsKey; amount: number }
  | { t: 'craps_remove'; key: CrapsKey }
  | { t: 'craps_roll' }
  | { t: 'craps_stop' }
  | { t: 'chat'; text: string }
  | { t: 'react'; kind: ReactKind }
  | { t: 'report'; id: number; reason: ReportReason } // a chat message from someone else
  | { t: 'block'; id: string; on: boolean }            // a player: hide (or show again) what they say
  | { t: 'end_night'; tz?: number }  // host only; tz = the host's Date.getTimezoneOffset(), for "Friday at …"
  | { t: 'play_again' } // host only
  | { t: 'leave' }
  // ---- Leagues (no table needed) ----
  | { t: 'league_create'; name: string; you: string; tz?: number }       // answers with { t: 'league', token }
  | { t: 'league_join'; code: string; you: string; tz?: number }         // answers with { t: 'league', token }
  | { t: 'league_get'; code: string; token: string; tz?: number }        // answers with { t: 'league' }
  // ---- Leagues and tournaments at a table ----
  | { t: 'league_table'; code: string | null; token?: string } // host, in the lobby: this table plays for a league (null = none)
  | { t: 'league_link'; code: string; token: string }          // count me in this table's league night
  | { t: 'tournament'; on: boolean; levelMins?: number };      // host, in the lobby

export type ServerMsg =
  | { t: 'joined'; code: string; token: string }
  | { t: 'state'; state: TableView }
  | { t: 'error'; message: string; fatal?: boolean }
  | { t: 'left' }
  | { t: 'reaction'; from: string; kind: ReactKind; at: number }
  | { t: 'secret'; hit: SecretHit }
  | ({ t: 'peel' } & PeelMsg)
  /** A league's standings. token comes only with create/join: this phone's private key for the league. */
  | { t: 'league'; league: LeagueView; token?: string };

// ---- Leagues: a friend group's season across nights ----

/** One member's line in a season table. net counts cash nights only; tournaments give trophies. */
export interface LeagueRow {
  memberId: string;
  name: string;
  nights: number;   // nights played this season (cash and tournament)
  net: number;      // chips won (+) or lost (-) across this season's cash nights
  wins: number;     // cash nights finished first
  trophies: number; // tournaments won
  best: number;     // best single cash night
}
export interface LeagueNightView {
  id: string;
  at: number;              // ms epoch, when the night ended
  roomName: string;
  tournament: boolean;
  results: { memberId: string; name: string; net: number; place: number }[]; // place 1 first
}
export interface LeagueRecap {
  month: string;   // "2026-12"
  label: string;   // "December 2026"
  rows: LeagueRow[];
  champion: { name: string; net: number } | null;
  biggestNight: { name: string; net: number; roomName: string } | null;
  mostNights: { name: string; nights: number } | null;
  trophies: { name: string; count: number }[];
}
export interface LeagueView {
  code: string;
  name: string;
  you: string;                         // your memberId
  members: { id: string; name: string }[];
  season: LeagueRecap;                 // this month so far
  lastSeason: LeagueRecap | null;      // last month, when anyone played
  trophyCase: { name: string; count: number }[]; // every tournament win, all time
  nights: LeagueNightView[];           // most recent first
}

/** The table's league night, as each player sees it. */
export interface TableLeague {
  code: string;
  name: string;
  linked: boolean;  // you count in this league night
  members: number;  // how many at the table count
  saved: 'saving' | 'saved' | 'failed' | 'too_few' | null; // after the night ends (too_few: fewer than 2 members played)
}

/** Tournament mode: everyone starts even, poker only, no rebuys, blinds rise on a clock. */
export const TOURNAMENT_LEVEL_MINS = [5, 10, 15, 20] as const;
export interface TournamentView {
  levelMins: number;
  running: boolean;          // the first hand has been dealt
  level: number;             // 1 = the starting blinds
  bb: number;                // big blind now
  nextBb: number;            // big blind at the next level
  nextInMs: number | null;   // until the blinds go up (null before it starts)
  out: string[];             // player ids, in the order they went out
}
export interface TournamentResult {
  winner: { id: string; name: string } | null; // null: the host ended it early
  places: { id: string; name: string; place: number }[];
}

/** Chips, always with two decimals, so 10, 9.80 and 1 read as 10.00, 9.80 and 1.00. */
export function fmt(cents: number): string {
  return (cents / 100).toFixed(2);
}

// ---- B5: End of the night ----
/** One row of the ranking. net = chips now − (starting chips + rebuys). Leavers stay in. */
export interface NightRank {
  id: string; name: string; net: number; chips: number; buyIn: number; left: boolean;
  /** The part of net won from (+) or lost to (-) the house in no-dealer rounds. */
  vsHouse: number;
}
export interface NightAwards {
  /** Highest high 5-card poker hand (wilds count); tie → reached first. */
  best: { id: string; name: string; handName: string; cards: Card[]; handNo: number } | null;
  /** Longest craps roll streak before a seven-out; tie → reached first. */
  hotDice: { id: string; name: string; rolls: number } | null;
  /** Most rounds played (any game); tie → reached first. */
  mostHands: { id: string; name: string; hands: number } | null;
}
export interface NightSummary {
  roomName: string;   // e.g. "Friday at Satwik's"
  hostName: string;
  startedAt: number;  // ms epoch
  endedAt: number;    // ms epoch
  ms: number;         // endedAt − startedAt
  hands: number;
  ranking: NightRank[];       // best net first
  /** The table's own result in no-dealer rounds, or null when there were none. ranking nets + house.net = 0. */
  house: { net: number } | null;
  awards: NightAwards;
  /** Set when the night was a tournament. */
  tournament?: TournamentResult | null;
}
