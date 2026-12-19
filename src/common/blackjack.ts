// Blackjack client helpers shared by the web (src/web/screens/Blackjack.tsx) and phone (src/phone/screens/Blackjack.tsx) screens.
import { useEffect, useRef, useState } from 'react';
import { BJ_SIDES, HOUSE_ID, HOUSE_NAME, fmt } from '../../shared/types';
import type { BJHandView, BJSeatView, BJSide, BJView, ClientMsg, RoundEvent, TableView } from '../../shared/types';
import { sfx } from '../sound';
import { fmtNet } from '../ui/format';
import { chipSizes } from './chips';

function cardCount(bj: BJView) {
  return bj.dealer.filter(Boolean).length + bj.players.reduce((t, y) => t + y.hands.reduce((u, h) => u + h.cards.filter(Boolean).length, 0), 0);
}

/** Card sounds as cards hit the table, and a chime when it's your move. */
export function useBlackjackSounds(bj: BJView | null, you: string) {
  const prev = useRef<BJView | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = bj;
    if (!bj || !before) return;
    const added = cardCount(bj) - cardCount(before);
    if (added > 0) sfx.flip(Math.min(added, 4));
    if (bj.active?.id === you && (before.active?.id !== you || before.active.hand !== bj.active.hand)) sfx.turn();
    // Your own result landing (results come one player at a time, the bank's last).
    const net = (v: BJView) => (v.bankerId === you ? v.bankNet : v.players.find(y => y.id === you)?.net);
    if (net(before) === undefined && (net(bj) ?? 0) > 0) setTimeout(() => sfx.win(), 400);
  }, [bj]);
}

/** "7/17" while an Ace can still count either way and the hand is still open. */
export function totalLabel(h: BJHandView) {
  return h.soft && h.total < 21 && !h.done ? `${h.total - 10}/${h.total}` : `${h.total}`;
}

export type Status = 'betting' | 'out' | 'waiting' | 'playing' | 'next' | 'stood' | 'bust' | 'blackjack' | 'surrendered' | 'done';
export const STATUS_LABEL: Record<Status, string> = {
  betting: 'betting', out: 'sits out', waiting: 'ready', playing: 'playing', next: 'next',
  stood: 'stood', bust: 'bust', blackjack: 'blackjack', surrendered: 'surrendered', done: '',
};

/** Who plays after the active seat: the first later seat with a hand still open. */
export function nextUp(bj: BJView): string | null {
  if (bj.step !== 'play' || !bj.active) return null;
  const i = bj.players.findIndex(y => y.id === bj.active!.id);
  for (const y of bj.players.slice(i + 1)) if (y.hands.some(h => !h.done && h.total < 21)) return y.id;
  return null;
}

export function statusOf(bj: BJView, y: BJSeatView, next: string | null): Status {
  if (y.bet === null) return 'betting';
  if (y.bet === 0) return 'out';
  if (bj.step === 'done' || y.net !== undefined) return 'done';
  if (bj.active?.id === y.id) return 'playing';
  if (next === y.id) return 'next';
  const hands = y.hands.filter(h => h.cards.length);
  if (!hands.length) return 'waiting';
  // Still to play this round (SPEC statuses: stood, bust, next, playing, blackjack).
  if (hands.every(h => h.total > 21)) return 'bust';
  if (hands.length === 1 && y.hands.length === 1 && hands[0].cards.length === 2 && hands[0].total === 21) return 'blackjack';
  if (bj.step === 'deal' || bj.step === 'insurance' || bj.step === 'peek') return 'waiting';
  if (bj.step === 'play' && hands.some(h => !h.done)) return 'next';
  return 'stood';
}

export const SIDE_SHORT: Record<BJSide, string> = { pp: 'Pairs', t213: '21+3', buster: 'Buster' };

/** "21+3 · 0.20 live", "Pairs lost", "Buster +2.00". `short` drops " · " and " live" (web player boxes). */
export function sideLines(bj: BJView, y: BJSeatView, short = false): { key: string; text: string; cls: string; cents: number }[] {
  return (Object.keys(y.sides) as BJSide[]).map(id => {
    const stake = y.sides[id]!;
    const r = y.sideResults.find(z => z.id === id);
    if (!r) return { key: id, text: short ? `${SIDE_SHORT[id]} ${fmt(stake)}` : `${SIDE_SHORT[id]} · ${fmt(stake)}${bj.step === 'done' ? '' : ' live'}`, cls: '', cents: stake };
    if (r.win > 0) return { key: id, text: `${SIDE_SHORT[id]} +${fmt(r.win)}`, cls: 'px-gain', cents: stake };
    return { key: id, text: `${SIDE_SHORT[id]} lost`, cls: 'px-loss', cents: stake };
  });
}

export const RESULT = { blackjack: 'Blackjack', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust', surrender: 'Surrendered' } as const;

/** Everything a seat has in front of it this round: hands, side bets and insurance. */
export function seatStake(y: BJSeatView): number {
  const main = y.hands.reduce((t, h) => t + h.bet, 0) || (y.bet ?? 0);
  return main + Object.values(y.sides).reduce((t, v) => t + (v ?? 0), 0) + (y.insurance ?? 0);
}

/** The feed line after the name. `you` picks the verb form for "You" (You draw, You stand). */
export function eventText(e: RoundEvent, bank: boolean, you: boolean): string {
  const amt = e.amount ? fmt(e.amount) : '';
  switch (e.kind) {
    case 'bet': return `bet ${amt}${e.note ? ` (${e.note})` : ''}`;
    case 'insure': return `took insurance ${amt}`;
    case 'hit': return bank ? `${you ? 'draw' : 'draws'} · ${e.note}` : `hit · ${e.note}`;
    case 'stand': return `${bank ? (you ? 'stand' : 'stands') : 'stood'} on ${e.note}`;
    case 'double': return e.note?.startsWith('free') ? `free double · ${e.note.slice(7)}` : `doubled ${amt} · ${e.note}`;
    case 'split': return e.note === 'free' ? 'free split' : `split ${amt}`;
    case 'surrender': return 'surrendered';
    case 'bust': return `bust · ${e.note}`;
    case 'blackjack': return 'blackjack!';
    case 'reveal': return `${you ? 'turn' : 'turns'} over · ${e.note}`;
    default: return e.kind;
  }
}

export function variantLabel(bj: BJView): string {
  return bj.rules.variant === 'freebet' ? 'Free Bet · 22 pushes' : `Classic · 3 to 2${bj.rules.h17 ? ' · hits soft 17' : ''}`;
}

/** "You're the bank", "Priya is the bank", or "No dealer" when the table itself is. */
export const bankLabel = (bj: BJView, you: string, name: string) =>
  bj.bankerId === HOUSE_ID ? 'No dealer' : bj.bankerId === you ? "You're the bank" : `${name} is the bank`;
/** Who a feed line is about: "You", "Priya", "Priya (bank)", or "The bank" with no dealer. */
export const feedName = (bj: BJView, who: string, you: string, name: string) =>
  who === you ? 'You' : who === HOUSE_ID ? 'The bank' : who === bj.bankerId ? `${name} (bank)` : name;

/** Everything both screens derive from the table each render. */
export function useBlackjackView(s: TableView, bj: BJView) {
  const seatOf = (id: string) => Math.max(0, s.seats.findIndex(x => x.id === id));
  const nameOf = (id: string) => (id === HOUSE_ID ? HOUSE_NAME : s.seats.find(x => x.id === id)?.name ?? '?');
  const me = s.seats.find(x => x.id === s.you);
  const chips = me?.chips ?? 0;
  const iAmBank = bj.bankerId === s.you;
  const y = bj.players.find(z => z.id === s.you);
  const next = nextUp(bj);
  const myBet = bj.step === 'bet' && y?.bet === null;
  const myInsurance = bj.step === 'insurance' && y?.insurance === null;
  const myTurn = bj.step === 'play' && bj.active?.id === s.you && !bj.busy;
  const turn = bj.turn;
  const myPeel = !!turn && turn.by === s.you && !turn.turning;

  // The banner: what the table is waiting on, and whose move it is.
  const waitingBets = bj.players.filter(z => z.bet === null);
  let title = '';
  let detail = '';
  if (bj.step === 'bet') {
    title = myBet ? 'Place your bet' : 'Bets open';
    detail = waitingBets.length ? `Waiting for ${waitingBets.map(z => (z.id === s.you ? 'you' : nameOf(z.id))).join(', ')}` : 'Dealing';
  } else if (myPeel) {
    title = 'Your card';
    const showing = turn.hand === null ? bj.dealerTotal : y?.hands[turn.hand]?.total;
    detail = `${showing} showing · ${turn.big ? 'this one matters' : 'peel a corner'}`;
  } else if (bj.step === 'deal') {
    title = 'Dealing';
    detail = !turn?.big ? 'One card at a time' : turn.hand === null ? "The bank's up card" : turn.id === s.you ? 'Could it be Blackjack?' : `Could ${nameOf(turn.id)} have Blackjack?`;
  } else if (bj.step === 'peek') {
    title = bj.peeked ? 'No Blackjack' : turn ? 'Blackjack?' : iAmBank ? 'You check your hole card' : 'The bank checks its hole card';
    detail = bj.peeked ? 'Play on' : turn ? '' : 'Does it have Blackjack?';
  } else if (bj.step === 'settle') {
    title = 'Settling up';
    detail = 'One hand at a time';
  } else if (bj.step === 'insurance') {
    title = 'Insurance';
    detail = 'The bank shows an Ace · insurance pays 2 to 1';
  } else if (bj.step === 'play' && bj.active) {
    const hands = y?.hands.length ?? 0;
    title = myTurn ? 'Your turn' : bj.active.id === s.you ? 'Your card' : `${nameOf(bj.active.id)}'s turn`;
    detail = turn ? (turn.turning ? 'The card turns' : turn.big ? 'A big card, face down' : 'A card, face down') : myTurn && hands > 1 ? `Hand ${bj.active.hand + 1} of ${hands}` : !myTurn && next === s.you ? "You're next" : '';
  } else if (bj.step === 'bank') {
    const hole = bj.dealer.length === 2 && (!!turn || bj.dealer[1] === null);
    title = hole ? (iAmBank ? 'Your hole card' : 'The hole card') : iAmBank ? 'You draw' : 'The bank draws';
    detail = turn && !turn.turning ? 'Face down' : 'Draws to 16, stands on 17';
  } else {
    title = 'Round over';
    detail = iAmBank && bj.bankNet !== undefined ? `Your net ${fmtNet(bj.bankNet).text}` : y?.net !== undefined ? `Your net ${fmtNet(y.net).text}` : '';
  }
  return { seatOf, nameOf, me, chips, iAmBank, y, next, myBet, myInsurance, myTurn, myPeel, title, detail, mine: myBet || myInsurance || myTurn || myPeel };
}

/** Bet size + side-bet picks while betting. A side bet is the table min (the server allows min up to your main bet). */
export function useBetPick(s: TableView, bj: BJView, chips: number, send: (m: ClientMsg) => void) {
  const sizes = chipSizes(bj.min, bj.max, chips);
  const [amount, setAmount] = useState(sizes[0] ?? bj.min);
  const [sideOn, setSideOn] = useState<Partial<Record<BJSide, 0 | 1>>>({});
  useEffect(() => setAmount(sizes[0] ?? bj.min), [s.handNo, bj.min]);
  const onSides = BJ_SIDES.filter(x => bj.rules.sides[x.id]);
  const sides: Partial<Record<BJSide, number>> = {};
  for (const x of onSides) if (sideOn[x.id]) sides[x.id] = bj.min;
  const sideTotal = Object.values(sides).reduce((t, v) => t + (v ?? 0), 0);
  const bet = sizes.includes(amount) ? amount : sizes[0];
  const short = bet + sideTotal > chips;
  return {
    sizes, bet, setAmount, onSides, sideOn, short, total: bet + sideTotal,
    setSide: (id: BJSide, v: 0 | 1) => setSideOn(o => ({ ...o, [id]: v })),
    place: () => send({ t: 'bj_bet', amount: bet, sides }),
    sitOut: () => send({ t: 'bj_bet', amount: 0 }),
  };
}

/** The card in play at this spot: the last card of a hand (hand = its index) or of the bank (hand = null). */
export function turnAt(bj: BJView, id: string, hand: number | null, i: number, count: number) {
  const t = bj.turn;
  return t && t.id === id && t.hand === hand && i === count - 1 ? t : null;
}

/** The card in play when it is yours to peel: what to show in the PeelSpot, until it lands. */
export function peelOf(bj: BJView, you: string) {
  const t = bj.turn;
  if (!t || t.by !== you) return null;
  const cards = t.hand === null ? bj.dealer : bj.players.find(y => y.id === t.id)?.hands[t.hand]?.cards;
  return { turn: t, face: cards?.at(-1) ?? null };
}

export const bjAct = (send: (m: ClientMsg) => void, action: 'hit' | 'stand' | 'double' | 'split' | 'surrender') => send({ t: 'bj_act', action });
