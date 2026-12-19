// Poker logic shared by the web and phone tables: names, feed text, banner text, raise amounts,
// drop / arrange submit. No layout here.
import { GAMES, fmt, isAK47Wild } from '../../shared/types';
import type { Card, ClientMsg, GameId, RoundEvent, SeatView, Street, TableView } from '../../shared/types';

export const PAIR_TONES = ['pk-pair--1', 'pk-pair--2', 'pk-pair--3'];

export const STREET_NAME: Record<Street, string> = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' };

export const HOUSE_GAMES = new Set<GameId>(['blackjack', 'baccarat', 'craps']);
/** True for the 10 poker variants. */
export const isPokerGame = (g: GameId | null): boolean => !!g && !HOUSE_GAMES.has(g);
export const isWild = (s: TableView, c: Card | null) => s.wild && !!c && isAK47Wild(c);
export const pokerGameName = (g: GameId | null) => GAMES.find(x => x.id === g)?.name ?? 'Poker';

/** Pot including the bets in front of the players this street. */
export const potTotalOf = (s: TableView) => s.pot + s.seats.reduce((t, x) => t + x.bet, 0);

export function pendingTitle(kind: string, count: number, everyone = false): string {
  if (kind === 'arrange') return everyone ? 'Everyone is making their pairs' : 'Make your 3 pairs: tap 2 cards, then 2 more';
  if (kind === 'drop_pair') return everyone ? 'Everyone drops a pair' : 'Tap the pair you want to drop';
  return everyone ? `Everyone drops ${count} card${count > 1 ? 's' : ''}` : `Tap ${count === 1 ? 'the card' : `${count} cards`} you want to drop`;
}

/** One line of the "This round" feed, e.g. "Arjun bet 0.60". */
export function eventText(e: RoundEvent): string {
  const a = e.amount != null ? fmt(e.amount) : '';
  switch (e.kind) {
    case 'post': return `posted ${a}`;
    case 'check': return 'checked';
    case 'bet': return `bet ${a}`;
    case 'call': return `called ${a}`;
    case 'raise': return `raised to ${a}`;
    case 'fold': return 'folded';
    case 'allin': return a ? `went all in · ${a}` : 'went all in';
    default: return a ? `${e.kind} ${a}` : e.kind;
  }
}

/** True while you still have to drop / arrange cards this step. */
export const isChoosing = (s: TableView, me?: SeatView) => !!s.pending && !s.myReady && !!me && !me.folded;
/** True when it's your betting turn. */
export const isMyTurn = (s: TableView, me?: SeatView) => s.phase === 'playing' && !s.pending && s.toAct === s.you && !!me;

/** Title + detail of the turn banner. */
export function bannerText(s: TableView, me: SeatView | undefined, nameOf: (id: string) => string): { title: string; detail: string; mine: boolean; clock: boolean } {
  const choosing = isChoosing(s, me);
  const street = s.street ? STREET_NAME[s.street] : '';
  const mine = isMyTurn(s, me);
  let title: string;
  let detail: string;
  if (s.phase === 'choosing') {
    title = "Dealer's choice";
    detail = s.chooserId === s.you ? 'Pick the next game' : `${nameOf(s.chooserId ?? '')} is picking the game…`;
  } else if (s.phase === 'showdown') {
    title = s.lastResult?.foldWin ? 'Everyone folded' : 'Showdown';
    detail = 'Next hand soon';
  } else if (s.dealing) {
    const d = s.dealing;
    title = d.kind === 'hole' ? 'Dealing' : s.street === 'showdown' ? 'Showdown' : d.kind === 'show' ? 'All in' : street;
    detail = d.kind === 'hole' ? 'One card at a time'
      : d.kind === 'board' ? (s.street === 'flop' ? 'Here comes the flop' : d.down == null ? 'There it is' : `Here comes the ${s.street}…`)
      : d.id == null ? 'All hands are up' : d.id === s.you ? 'Your hand turns over' : `${nameOf(d.id)}'s hand turns over`;
  } else if (s.pending) {
    title = choosing ? `${street} · your move` : street;
    const waiting = s.seats.filter(x => x.waiting).map(x => nameOf(x.id));
    detail = choosing ? pendingTitle(s.pending.kind, s.pending.count) : waiting.length ? `Waiting for ${waiting.join(', ')}` : pendingTitle(s.pending.kind, s.pending.count, true);
  } else if (mine) {
    title = `${street} · your turn`;
    detail = s.callAmount > 0 ? `${fmt(Math.min(s.callAmount, me!.chips))} to call` : 'Check or bet';
  } else if (s.toAct) {
    title = `${nameOf(s.toAct)}'s turn`;
    detail = street;
  } else {
    title = street || 'Poker';
    detail = 'All in · dealing the rest';
  }
  return { title, detail, mine: mine || choosing, clock: s.turnMsLeft != null && (s.phase === 'playing' || s.phase === 'choosing') };
}

/** Status line when it isn't your action ('' when there's nothing to say). */
export function idleText(s: TableView, me?: SeatView): string {
  if (s.canShow) return 'Your cards are hidden';
  if (s.pending) return s.myReady ? 'Locked in. Waiting for the others…' : '';
  if (s.phase === 'playing' && s.toAct) return me?.folded ? 'You folded this hand' : `Waiting for ${s.seats.find(x => x.id === s.toAct)?.name ?? '…'}`;
  if (s.phase === 'showdown' && me?.shown) return 'Everyone can see your cards';
  if (s.phase === 'showdown') return 'Next hand coming up';
  return '';
}

/** Out of chips and not in a live hand: show Rebuy. */
export const needsRebuy = (s: TableView, me?: SeatView) => !!me && me.chips === 0 && !(s.phase === 'playing' && me.inHand && !me.folded);

/** Raise amounts and labels for your turn. */
export function raiseInfo(s: TableView, me: SeatView) {
  const potTotal = potTotalOf(s);
  const clamp = (v: number) => Math.max(s.minRaiseTo, Math.min(s.maxRaiseTo, Math.round(v)));
  const canRaise = s.maxRaiseTo > s.currentBet && s.maxRaiseTo > me.bet + s.callAmount;
  const verb = s.currentBet === 0 ? 'Bet' : 'Raise';
  const quick: [string, number][] = [
    ['Min', s.minRaiseTo],
    ['½ Pot', clamp(s.currentBet + (potTotal + s.callAmount) / 2)],
    ['Pot', clamp(s.currentBet + potTotal + s.callAmount)],
    ['All in', s.maxRaiseTo],
  ];
  return { clamp, canRaise, verb, quick };
}

/** Message for a raise / bet / all-in to `amount`. */
export const raiseMsg = (s: TableView, amount: number): ClientMsg => ({ t: 'act', action: amount >= s.maxRaiseTo ? 'allin' : 'raise', amount });

/** The drop / arrange step: is the pick complete, the button label, and the message to send. */
export function pendingSubmit(s: TableView, me: SeatView, picked: number[]): { ready: boolean; label: string; msg: ClientMsg } {
  const p = s.pending!;
  const cards = me.cards as Card[];
  if (p.kind === 'arrange') {
    return {
      ready: picked.length >= 4,
      label: 'Lock pairs',
      msg: { t: 'arrange', cards: [...picked, ...cards.map((_, i) => i).filter(i => !picked.includes(i))].map(i => cards[i]) },
    };
  }
  const need = p.kind === 'drop_pair' ? 2 : p.count;
  return {
    ready: picked.length === need,
    label: p.kind === 'drop_pair' ? 'Drop pair' : `Drop ${need === 1 ? 'card' : `${need} cards`}`,
    msg: { t: 'discard', cards: picked.map(i => cards[i]) },
  };
}

/** Pair colour index for card i (6 Card Omaha), or null. */
export function pairIndex(s: TableView, picked: number[], arranging: boolean, i: number, n: number): number | null {
  if (arranging) {
    const k = picked.indexOf(i);
    if (k >= 0) return Math.floor(k / 2);
    return picked.length >= 4 ? 2 : null;
  }
  return s.pairs && n > 2 ? Math.floor(i / 2) : null;
}

const RANK: Record<string, string> = {
  Aces: 'As', Kings: 'Ks', Queens: 'Qs', Jacks: 'Js', Tens: '10s', Nines: '9s', Eights: '8s', Sevens: '7s', Sixes: '6s', Fives: '5s', Fours: '4s', Threes: '3s', Twos: '2s',
};
/**
 * A hand's name where there's little room: "Two Pair, Tens and Sixes" -> "Two Pair", "Three Queens" -> "Three Qs".
 * Split games give one per half, in board order: "High: Flush, Ace high · Low: 8-6-4-3-2" -> "Flush", "8-6-4-3-2".
 */
export const shortNames = (name: string) => name.split(' · ').map(half => {
  const n = half.replace(/^[^:]+: /, '').split(', ')[0].replace(/ (\w+)$/, (all, r) => (RANK[r] ? ` ${RANK[r]}` : all));
  return n === 'Straight Flush' ? 'Str. Flush' : n;
});
