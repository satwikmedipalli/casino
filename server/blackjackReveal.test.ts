import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './table';
import { total } from './blackjack';
import { drain } from './bjDrain';
import type { BJRules } from '../shared/types';

/*
 * Blackjack, one card at a time: deal order, nothing unturned in any view, peeling, and everything
 * that can interrupt a card on its way over. Every rigged deck uses each card once.
 */
const chipTotal = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);

/** Bank + B + C; `deal` is the order cards come off the shoe. */
function table(deal: string[], rules: Partial<BJRules> = {}) {
  const room = new Room('BJR', 1000, 20, () => {});
  const bank = room.addPlayer('Bank');
  const b = room.addPlayer('B');
  const c = room.addPlayer('C');
  room.start(bank.id);
  room.chooserId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, { min: 20, max: 200, rules });
  assert.equal(new Set(deal).size, deal.length, 'rigged decks use each card once');
  room.bj!.deck = [...deal].reverse();
  return { room, bank, b, c, bj: room.bj!, start: chipTotal(room) };
}

/** Nothing the table has not seen may be in anyone's view, except your own card while you peel it. */
function sealed(room: Room) {
  const bj = room.bj!;
  const t = bj.turn;
  const secret = [...bj.deck];
  if (!bj.holeShown && bj.dealer.length > 1 && !(t?.hole && t.turning)) secret.push(bj.dealer[1]);
  if (t && !t.turning && !t.hole) secret.push(t.card);
  for (const p of [...room.players.map(x => x.id), 'somebody else']) {
    const v = room.view(p);
    const text = JSON.stringify(v);
    for (const card of secret) {
      const mine = t && !t.turning && t.card === card && t.by === p;
      assert.equal(text.split(`"${card}"`).length - 1, mine ? 1 : 0, `${card} in a view during ${bj.step}`);
    }
    // Totals count turned cards only, even while the face is turning.
    bj.players.forEach((y, i) => y.hands.forEach((hand, k) => {
      const h = v.bj!.players[i].hands[k];
      assert.equal(h.total, total(hand.cards).total);
      if (t?.hand === hand) assert.equal(h.cards.length, hand.cards.length + 1, 'the card lies on its hand');
    }));
    const up = bj.holeShown ? bj.dealer : bj.dealer.slice(0, 1);
    assert.equal(v.bj!.dealerTotal, up.length ? total(up).total : null);
  }
}

/** Run one timer and check every view. */
function tick(room: Room) { room.runTimer(); sealed(room); }
/** Tick until `stop`, checking every view on the way. */
function until(room: Room, stop: () => boolean) {
  for (let i = 0; i < 300; i++) { sealed(room); if (stop()) return; room.runTimer(); }
  assert.fail(`never got there, stuck in ${room.bj?.step}`);
}
const ready = (room: Room) => () => room.bj!.step === 'play' && !room.bj!.busy;
const faceDown = (room: Room) => () => !!room.bj!.turn && !room.bj!.turn.turning;

test('reveal: the opening deal comes out one card at a time, in table order', () => {
  const { room, b, c, bj } = table(['2s', '3s', '4s', '5s', '6s', '7s']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  const B = '??';
  const layout = () => {
    const v = room.view(b.id).bj!;
    return [...v.players.map(y => y.hands[0].cards.map(x => x ?? B).join('')), v.dealer.map(x => x ?? B).join('')];
  };
  assert.equal(bj.step, 'deal');
  assert.deepEqual(layout(), ['', '', ''], 'nothing lands the moment the last bet is in');
  // Every face-up card lands as a back (a null), then its face turns, then the next one lands.
  const seen: string[][] = [];
  while (bj.step === 'deal') {
    assert.equal(room.view(b.id).turnMsLeft, null, 'no clock while dealing');
    assert.throws(() => room.bjAct(b.id, 'hit'), /not your turn/, 'no moves while dealing');
    if (bj.turn && !bj.turn.turning) assert.throws(() => room.bjTurnCard(b.id, bj.turn!.n), /not your card/, 'nobody peels an opening card');
    tick(room);
    if ((bj.step as string) !== 'deal') break;
    const now = layout();
    if (JSON.stringify(now) !== JSON.stringify(seen.at(-1))) seen.push(now);
  }
  assert.deepEqual(seen, [
    [B, '', ''], ['2s', '', ''],
    ['2s', B, ''], ['2s', '3s', ''],
    ['2s', '3s', B], ['2s', '3s', '4s'],
    ['2s' + B, '3s', '4s'], ['2s5s', '3s', '4s'],
    ['2s5s', '3s' + B, '4s'], ['2s5s', '3s6s', '4s'],
    ['2s5s', '3s6s', '4s' + B],
  ]);
  assert.equal(bj.step, 'play');
  assert.equal(room.view(b.id).turnMsTotal, 30_000);
  assert.ok(room.view(b.id).turnMsLeft! > 29_000, 'the clock starts once the deal is done');
  room.dispose();
});

test('reveal: opening holds are longer after an Ace or a ten and for the up card, and a full table stays under 26s', () => {
  // [first cards, second cards] for 1, 2 and 8 players.
  const run = (first: string[], second: string[]) => {
    const room = new Room('PACE', 1000, 20, () => {});
    const bank = room.addPlayer('Bank');
    const ps = first.map((_, i) => room.addPlayer(`P${i}`));
    room.start(bank.id);
    room.chooserId = bank.id;
    room.choose(bank.id, 'blackjack', undefined, undefined, { min: 20, max: 200 });
    const bj = room.bj!;
    bj.deck = [...first, '6c', ...second, '7d'].reverse();
    const r = room as any;
    const schedule = r.schedule.bind(r);
    let ms = 0;
    const holds: Record<string, number> = {};
    r.schedule = (t: number, fn: () => void) => {
      if (bj.step === 'deal') { ms += t; if (bj.turn && !bj.turn.turning && !(bj.turn.card in holds)) holds[bj.turn.card] = t; }
      schedule(t, fn);
    };
    for (const p of ps) room.bjBet(p.id, 20);
    ms = 0;
    while (bj.step === 'deal') tick(room);
    room.dispose();
    return { ms, holds };
  };
  const two = run(['As', '5h'], ['9s', 'Kh']);
  assert.equal(two.holds['9s'], 1_700, 'next to an Ace');
  assert.equal(two.holds['6c'], 1_700, 'the up card');
  assert.equal(two.holds['Kh'], 500, 'a ten that comes second says nothing, so it must not slow the deal');
  assert.equal(two.holds['As'], 500);
  const low = ['2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s'];
  const high = ['Ts', 'Js', 'Qs', 'Ks', 'Th', 'Jh', 'Qh', 'Kh'];
  const quick = run(low, ['2h', '3h', '4h', '5h', '6h', '7h', '8h', '9h']).ms;
  const slow = run(high, low).ms;
  assert.ok(quick > 16_000 && slow < 26_000 && slow > quick, `full table: ${quick} to ${slow}ms`);
});

test('reveal: a Blackjack and the side bets are called only when their cards are out', () => {
  const { room, b, c, bj } = table(['As', 'Kh', 'Qs', 'Ks', 'Kd', '7c'], { sides: { pp: true, t213: true, buster: true } });
  room.bjBet(b.id, 20, { pp: 20, t213: 20, buster: 20 });
  room.bjBet(c.id, 20, { pp: 20 });
  const side = (i: number) => room.view(c.id).bj!.players[i].sideResults.map(r => r.id);
  const out = (i: number, n: number) => () => bj.players[i].hands[0].cards.length === n;
  until(room, () => bj.turn?.card === 'Ks' && bj.turn.turning); // B's second card is turning: A K, and Q up
  assert.deepEqual([side(0), side(1)], [[], []]);
  assert.ok(!room.events.some(e => e.kind === 'blackjack'), 'not before it has turned');
  until(room, out(0, 2));
  assert.deepEqual(side(0), ['pp', 't213']);
  assert.equal(room.events.at(-1)!.kind, 'blackjack');
  assert.deepEqual(side(1), [], "C's second card is still to come");
  until(room, out(1, 2));
  assert.deepEqual(side(1), ['pp']);
  until(room, ready(room));
  room.bjAct(c.id, 'stand');
  until(room, () => bj.step === 'settle');
  assert.deepEqual(side(0), ['pp', 't213'], 'Buster waits until the result lands');
  until(room, () => bj.step === 'done');
  assert.deepEqual(side(0), ['pp', 't213', 'buster']);
  room.dispose();
});

test('reveal: a hit lies face down, only its owner may peel it, and the total waits', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  // B 10 + 5 hits 6 = 21 (a big card). C 2 + 3 hits 4 (an ordinary one).
  const { room, bank, b, c, bj } = table(['Ts', '2s', '9c', '5s', '3s', '8c', '6s', '4s', '5h', 'Kh']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  until(room, ready(room));
  const log = room.log.length;
  const feed = room.events.length;
  room.bjAct(b.id, 'hit');
  sealed(room);
  assert.equal(room.view(b.id).bj!.turn!.card, '6s', 'the peeler gets the card');
  for (const id of [c.id, bank.id]) assert.equal('card' in room.view(id).bj!.turn!, false);
  assert.deepEqual(room.view(c.id).bj!.players[0].hands[0].cards, ['Ts', '5s', null]);
  assert.equal(room.view(c.id).bj!.turn!.big, true, '15 showing: this card matters');
  assert.deepEqual([room.log.length, room.events.length], [log, feed], 'nothing is said about it yet');
  assert.equal(room.view(b.id).turnMsLeft, null);
  assert.equal(room.view(b.id).canExtend, false);
  assert.equal(room.view(b.id).bj!.canDouble, false);
  assert.throws(() => room.bjAct(b.id, 'hit'), /Wait for the card/);
  assert.throws(() => room.bjAct(b.id, 'stand'), /Wait for the card/);
  assert.throws(() => room.extend(b.id), /No clock/);
  const n = bj.turn!.n;
  for (const id of [c.id, bank.id, 'nobody']) assert.throws(() => room.bjTurnCard(id, n), /not your card/);
  room.bjTurnCard(b.id, n + 1);
  room.bjTurnCard(b.id, n - 1);
  room.bjTurnCard(b.id, NaN);
  assert.equal(bj.turn!.turning, false, 'a press for another card does nothing');

  t.mock.timers.tick(6_999);
  assert.equal(bj.turn!.turning, false, 'an important card waits 7s for its owner');
  room.bjTurnCard(b.id, n);
  sealed(room);
  assert.equal(room.view(c.id).bj!.turn!.turning, true);
  assert.deepEqual(room.view(c.id).bj!.players[0].hands[0].cards, ['Ts', '5s', '6s'], 'the table sees the face turning');
  assert.equal(room.view(c.id).bj!.players[0].hands[0].total, 15, 'the total waits for the turn');
  assert.equal(room.events.length, feed);
  room.bjTurnCard(b.id, n); // pressed twice
  t.mock.timers.tick(1_500);
  assert.equal(room.view(c.id).bj!.players[0].hands[0].total, 21);
  assert.deepEqual(room.events.at(-1), { who: b.id, kind: 'hit', note: '21' });
  assert.throws(() => room.bjAct(b.id, 'stand'), /Wait for the card/, 'a beat before play goes on');
  t.mock.timers.tick(900);
  assert.equal(bj.players[bj.active!.i].id, c.id);

  // Nobody touches C's card: it turns by itself after 5s.
  room.bjAct(c.id, 'hit');
  assert.equal(room.view(b.id).bj!.turn!.big, false);
  t.mock.timers.tick(4_999);
  assert.equal(bj.turn!.turning, false);
  t.mock.timers.tick(1);
  assert.equal(bj.turn!.turning, true);
  room.bjTurnCard(c.id, bj.turn!.n); // the late press is ignored
  t.mock.timers.tick(900);
  assert.equal(room.view(b.id).bj!.players[1].hands[0].total, 9);
  room.dispose();
});

test('reveal: split cards turn one after the other, a double is always a big card, and the money is right', () => {
  // B 8 8 splits: 3 then T. 11 doubles with K (21), 18 stands. C 19 stands. Bank T 7.
  const { room, b, c, bj, start } = table(['8s', 'Th', 'Tc', '8d', '9h', '7c', '3c', 'Td', 'Kh']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  until(room, ready(room));
  room.bjAct(b.id, 'split');
  sealed(room);
  const hands = () => room.view(c.id).bj!.players[0].hands.map(h => h.cards);
  assert.deepEqual(hands(), [['8s', null], ['8d']]);
  assert.equal(room.view(c.id).bj!.turn!.hand, 0);
  room.bjTurnCard(b.id, bj.turn!.n);
  until(room, () => faceDown(room)() && bj.turn!.card === 'Td');
  assert.deepEqual(hands(), [['8s', '3c'], ['8d', null]]);
  assert.equal(room.view(c.id).bj!.turn!.hand, 1);
  until(room, ready(room));
  room.bjAct(b.id, 'double');
  sealed(room);
  assert.equal(bj.turn!.big, true, '11 showing, but a double always matters');
  assert.ok(!room.events.some(e => e.kind === 'double'));
  until(room, ready(room));
  assert.deepEqual(room.events.at(-1), { who: b.id, kind: 'double', amount: 20, note: '21' });
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  until(room, () => bj.step === 'done');
  assert.deepEqual(bj.players.map(y => y.net), [60, 20]);
  assert.equal(chipTotal(room), start);
  room.dispose();
});

test('reveal: Free Bet free double and split Aces', () => {
  // B 6 4 free-doubles with a 9 (19). C A A free-splits: 5 and 9. Bank 9 8.
  const { room, b, c, bj, start } = table(['6s', 'As', '9c', '4s', 'Ad', '8c', '9s', '5h', '9h'], { variant: 'freebet' });
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 100);
  until(room, ready(room));
  room.bjAct(b.id, 'double');
  assert.equal(b.chips, 900, 'on the house');
  until(room, ready(room));
  assert.deepEqual(room.events.at(-1), { who: b.id, kind: 'double', amount: 100, note: 'free · 19' });
  room.bjAct(c.id, 'split');
  until(room, () => bj.step === 'bank'); // one card each, no more moves
  assert.deepEqual(bj.players[1].hands.map(h => h.cards), [['As', '5h'], ['Ad', '9h']]);
  until(room, () => bj.step === 'done');
  assert.deepEqual(bj.players.map(y => y.net), [200, 0], 'paid Ace hand lost, the free one won');
  assert.equal(chipTotal(room), start);
  room.dispose();
});

test('reveal: the bank pauses, turns its hole card, then draws one at a time; a person at the bank peels', () => {
  // B 20, C 19. Bank 9 + 3, draws 2 (14), draws 8 (22).
  const { room, bank, b, c, bj, start } = table(['Ts', 'Th', '9c', 'Js', '9h', '3c', '2h', '8h']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  until(room, ready(room));
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  assert.equal(bj.step, 'bank');
  assert.equal(bj.turn, null, 'a pause first');
  tick(room);
  assert.equal(room.view(bank.id).bj!.turn!.card, '3c', 'the bank peels its own hole card');
  assert.equal('card' in room.view(b.id).bj!.turn!, false);
  assert.throws(() => room.bjTurnCard(b.id, bj.turn!.n), /not your card/);
  const turned: string[] = [];
  for (let i = 0; i < 3; i++) {
    until(room, faceDown(room));
    turned.push(bj.turn!.card);
    const before = room.view(b.id).bj!.dealerTotal;
    room.bjTurnCard(bank.id, bj.turn!.n);
    assert.equal(room.view(b.id).bj!.dealerTotal, before);
    assert.equal(room.view(b.id).bj!.dealer.at(-1), bj.turn!.card);
    tick(room);
  }
  assert.deepEqual(turned, ['3c', '2h', '8h']);
  assert.deepEqual(room.events.slice(-4).map(e => [e.kind, e.note]), [['reveal', '12'], ['hit', '14'], ['hit', '22'], ['bust', '22']]);
  until(room, () => bj.step === 'done');
  assert.equal(bj.bankNet, -40);
  assert.equal(chipTotal(room), start);
  room.dispose();
});

test('reveal: a bot or an absent bank turns its own cards on a short hold', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const { room, bank, b, c, bj } = table(['Ts', 'Th', '9c', 'Js', '9h', '8c']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  until(room, ready(room));
  room.setConnected(bank.id, false);
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  t.mock.timers.tick(1_300);
  assert.equal(bj.turn!.by, null);
  for (const p of room.players) assert.equal('card' in room.view(p.id).bj!.turn!, false);
  assert.throws(() => room.bjTurnCard(bank.id, bj.turn!.n), /not your card/);
  t.mock.timers.tick(2_400);
  assert.equal(bj.turn!.turning, true);
  room.dispose();
});

test('reveal: the peek takes the same time and says nothing until it is over, Blackjack or not', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  for (const hole of ['Ac', '7c']) {
    const { room, b, c, bj } = table(['Ts', 'Th', 'Kc', 'Js', '9h', hole]);
    room.bjBet(b.id, 20);
    room.bjBet(c.id, 20);
    until(room, () => bj.step === 'peek');
    const seen = JSON.stringify([room.view(b.id).bj, room.view(b.id).log, room.events]);
    t.mock.timers.tick(2_399);
    assert.equal(JSON.stringify([room.view(b.id).bj, room.view(b.id).log, room.events]), seen);
    t.mock.timers.tick(1);
    if (hole === 'Ac') {
      assert.equal(bj.turn!.turning, true);
      assert.ok(!room.events.some(e => e.kind === 'blackjack'), 'called when the card has turned');
      until(room, () => bj.step === 'done');
      assert.deepEqual(bj.players.map(y => y.net), [-20, -20]);
    } else {
      assert.equal(room.view(b.id).bj!.peeked, true);
      assert.equal(bj.step, 'peek');
      t.mock.timers.tick(900);
      assert.equal(bj.step, 'play');
    }
    room.dispose();
  }
});

test('reveal: insurance is offered after the whole deal, then the peek pays it', () => {
  const { room, b, c, bj, start } = table(['9s', 'Th', 'As', '9d', '8h', 'Kc']);
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 40);
  while (bj.step === 'deal') {
    assert.throws(() => room.bjInsure(b.id, true), /No insurance/);
    tick(room);
  }
  assert.equal(bj.step, 'insurance');
  assert.equal(bj.dealer.length, 2);
  room.bjInsure(b.id, true);
  room.bjInsure(c.id, false);
  assert.equal(bj.step, 'peek');
  until(room, () => bj.step === 'done');
  assert.deepEqual(bj.players.map(y => y.net), [0, -40]);
  assert.equal(chipTotal(room), start);
  room.dispose();
});

test('reveal: results land one player at a time, stacks and the round result included', () => {
  const { room, bank, b, c, bj, start } = table(['Ts', 'Th', '9c', 'Js', '6h', '8c']);
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 40);
  until(room, ready(room));
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  until(room, () => bj.step === 'settle');
  const look = () => {
    const v = room.view(b.id);
    const chips = (id: string) => v.seats.find(s => s.id === id)!.chips;
    return [v.bj!.players.map(y => y.hands[0].result ?? null), v.bj!.players.map(y => y.net ?? null), chips(b.id), chips(c.id), chips(bank.id), v.bj!.bankNet ?? null];
  };
  assert.deepEqual(look(), [[null, null], [null, null], 900, 960, 1000, null]);
  assert.equal(chipTotal(room), start, 'the chips are already safe');
  assert.equal(room.lastResult, null);
  tick(room);
  assert.deepEqual(look(), [['win', null], [100, null], 1100, 960, 1000, null]);
  tick(room);
  assert.deepEqual(look(), [['win', 'lose'], [100, -40], 1100, 960, 1000, null]);
  tick(room);
  assert.equal(bj.step, 'done');
  assert.deepEqual(look(), [['win', 'lose'], [100, -40], 1100, 960, 940, -60]);
  assert.deepEqual(room.lastResult!.nets, { [bank.id]: -60, [b.id]: 100, [c.id]: -40 });
  room.dispose();
});

/** A round with a hit, a split, a double and bank draws, to interrupt at every single timer. */
const LONG = ['8s', 'Th', 'Ac', '8d', '2h', '4c', '3c', '2d', 'Kh', '5h', '9s', '3h', '6h', '2c', '4d', '5d', '6d', '7d'];
function playOn(room: Room) {
  const bj = room.bj!;
  for (let i = 0; i < 400 && room.bj === bj && bj.step !== 'done'; i++) {
    sealed(room);
    if (bj.step === 'insurance') { for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, true); continue; }
    if (bj.step === 'play' && !bj.busy) {
      const y = bj.players[bj.active!.i];
      const can = room.view(y.id).bj!;
      room.bjAct(y.id, can.canSplit ? 'split' : can.canDouble && total(y.hands[bj.active!.hand].cards).total === 11 ? 'double' : total(y.hands[bj.active!.hand].cards).total < 15 ? 'hit' : 'stand');
      continue;
    }
    room.runTimer();
  }
}

for (const who of ['b', 'c', 'bank'] as const) for (const how of ['leave', 'disconnect', 'end night'] as const) {
  test(`reveal: ${who} ${how} at every point of the round keeps the chips and finishes`, () => {
    let cut = 0;
    for (; cut < 400; cut++) {
      const { room, bank, b, c, bj, start } = table(LONG);
      const id = { b, c, bank }[who].id;
      room.bjBet(b.id, 40);
      room.bjBet(c.id, 40);
      // Play `cut` steps, interrupt, then let the round run out.
      let steps = 0;
      while (steps < cut && bj.step !== 'done') {
        steps++;
        if (bj.step === 'insurance') { const y = bj.players.find(z => z.insurance === null)!; room.bjInsure(y.id, true); }
        else if (bj.step === 'play' && !bj.busy) {
          const y = bj.players[bj.active!.i];
          room.bjAct(y.id, room.view(y.id).bj!.canSplit ? 'split' : total(y.hands[bj.active!.hand].cards).total < 15 ? 'hit' : 'stand');
        } else room.runTimer();
      }
      if (bj.step === 'done') { room.dispose(); break; }
      if (how === 'leave') room.leave(id);
      else if (how === 'disconnect') room.setConnected(id, false);
      else room.endNight(room.hostId);
      playOn(room);
      assert.equal(bj.step, 'done', `cut ${cut}`);
      assert.equal(chipTotal(room), start, `cut ${cut}: chips`);
      assert.equal(Object.values(room.lastResult!.nets).reduce((t, n) => t + n, 0), 0);
      room.runTimer();
      if (how === 'end night') assert.equal(room.phase, 'night_over');
      else assert.notEqual(room.phase, 'playing');
      if (how === 'leave') assert.ok(!room.player(id));
      room.dispose();
    }
    assert.ok(cut > 20, `only ${cut} points tried`);
  });
}

test('reveal: leaving while your card is face down turns it for everyone right away', () => {
  const { room, b, c, bj, start } = table(['Ts', 'Th', '9c', '2s', '7h', '8c', '4s']);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  until(room, ready(room));
  room.bjAct(b.id, 'hit');
  room.leave(b.id);
  assert.equal(bj.turn!.turning, true);
  until(room, ready(room));
  assert.equal(bj.players[bj.active!.i].id, c.id, 'play moves on without them');
  room.bjAct(c.id, 'stand');
  drain(room);
  assert.equal(bj.step, 'done');
  assert.equal(chipTotal(room), start);
  room.dispose();
});

test('reveal: settling shows nothing early, a bank that runs dry included', () => {
  // The bank covers one win of 100 and no more. B 18, C 19, bank T 6 draws K and busts.
  const { room, bank, b, c, bj, start } = table(['Ts', 'Tc', 'Td', '8s', '9c', '6d', 'Kh']);
  bank.chips = 100;
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 100);
  until(room, ready(room));
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  // Everything anyone is sent, apart from the name of the step.
  const all = () => JSON.stringify([...room.players.map(p => p.id), 'watcher'].map(id => { const v = room.view(id); return { ...v, bj: { ...v.bj, step: '', busy: false } }; }));
  let last = all();
  for (let i = 0; i < 50 && bj.step !== 'settle'; i++) { last = all(); tick(room); }
  assert.equal(all(), last, 'the start of settling changes nothing in any view');
  assert.equal(b.chips + c.chips + bank.chips, start - 900, 'though the chips have moved');
  const dry = () => room.log.filter(l => l.startsWith('The bank ran dry'));
  tick(room); // B lands, paid in full
  assert.equal(room.view(c.id).bj!.players[0].net, 100);
  assert.deepEqual(dry(), []);
  tick(room); // C lands
  assert.deepEqual(dry(), ['The bank ran dry: C gets 0.00 of 1.00']);
  until(room, () => bj.step === 'done');
  assert.equal(dry().length, 1);
  assert.deepEqual([bank.chips, b.chips, c.chips], [0, 1100, 1000]);
  room.dispose();
});
