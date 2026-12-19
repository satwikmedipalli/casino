import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './table';
import { drain } from './bjDrain';
import { botMove } from './blackjack';

/** A 3-seat party table where `bank` has just picked Blackjack; `deal` is the order cards come off the shoe. */
function bjTable(deal: string[], limits = { min: 20, max: 200 }) {
  const room = new Room('BJT', 1000, 20, () => {});
  const bank = room.addPlayer('Bank');
  const b = room.addPlayer('B');
  const c = room.addPlayer('C');
  room.start(bank.id);
  room.chooserId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, limits);
  room.bj!.deck = [...deal].reverse();
  return { room, bank, b, c, r: room as any };
}

const chipTotal = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);

test('blackjack: practice with a bot bank deals, settles and conserves chips', () => {
  const room = new Room('BJB', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(4);
  room.start(me.id);
  const r = room as any;
  for (let round = 0; round < 60; round++) {
    if (me.chips < 200) me.chips = 1000;
    room.chooserId = me.id;
    const before = chipTotal(room);
    const chipsBefore = new Map(room.players.map(p => [p.id, p.chips]));
    const buyInBefore = new Map(room.players.map(p => [p.id, room.stats.players.get(p.id)!.buyIn]));
    room.choose(me.id, 'blackjack', undefined, undefined, { min: 20, max: 200, botHouse: true });
    const bj = room.bj!;
    const bank = room.player(bj.bankerId)!;
    assert.equal(bank.bot, true, 'a bot is the bank');
    assert.ok(bj.players.some(y => y.id === me.id), 'you play against the bot bank');
    assert.equal(room.view(me.id).bj!.botBank, true);
    // A short bot bank tops up before the round, recorded as a rebuy so End of the night nets stay right.
    const start = chipTotal(room);
    assert.ok(start >= before);
    for (const p of room.players) {
      assert.equal(room.stats.players.get(p.id)!.buyIn - buyInBefore.get(p.id)!, p.chips - chipsBefore.get(p.id)!, `round ${round}: top-up is a buy-in`);
    }
    for (const y of bj.players) room.bjBet(y.id, Math.min(room.player(y.id)!.chips, 20 + (round % 4) * 30));
    drain(room);
    for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, false);
    drain(room);
    for (let step = 0; step < 100 && bj.step === 'play'; step++) {
      const a = bj.active!;
      const y = bj.players[a.i];
      const hand = y.hands[a.hand];
      const can = r.bjCan(y, hand);
      room.bjAct(y.id, botMove(hand.cards, bj.dealer[0], can.double, can.split)); drain(room);
    }
    drain(room);
    assert.equal(bj.step, 'done', `round ${round} did not finish`);
    assert.equal(chipTotal(room), start, `round ${round} changed the chip total`);
    const nets = room.lastResult!.nets;
    assert.equal(Object.values(nets).reduce((t, n) => t + n, 0), 0, 'nets with the bank sum to zero');
    assert.equal(nets[bank.id], bj.bankNet);
    r.nextHand();
  }
  room.dispose();
});

test('blackjack: a bot bank is practice only', () => {
  const { room, bank } = bjTable([]);
  assert.equal(room.bj!.bankerId, bank.id);
  assert.equal(room.view(bank.id).bj!.botBank, false);
  room.dispose();
});

test('blackjack: every wait is 30s and the deadline auto-stands', () => {
  const { room, b, c, r } = bjTable(['9s', 'Th', 'Tc', '8d', '9h', '7c', 'Kh']);
  assert.equal(room.view(b.id).turnMsTotal, 30_000, 'betting window');
  room.bjBet(b.id, 20); drain(room);
  room.runTimer(); // C never bet: sits out when betting closes
  drain(room);
  assert.equal(room.bj!.players.find(y => y.id === c.id)!.bet, 0);
  assert.equal(room.bj!.step, 'play');
  assert.equal(room.view(b.id).turnMsTotal, 30_000, 'turn timer');
  const deadline = r.turnDeadline as number;
  assert.ok(Math.abs(deadline - Date.now() - 30_000) < 1000);
  room.runTimer(); // B runs out of time
  const hand = room.bj!.players.find(y => y.id === b.id)!.hands[0];
  assert.equal(hand.done, true);
  assert.deepEqual(room.events.filter(e => e.who === b.id).map(e => e.kind), ['bet', 'stand']);
  assert.equal(room.bj!.step, 'bank');
  room.dispose();
});

test('blackjack: feed lists bet, split, double, hit, bust and stand in order', () => {
  // B: 8s 8d -> split; hand 1 gets 3c (11) -> double gets Kh (21); hand 2 gets Td (18) -> stand.
  // C: Th 9h -> hits 5c (24) bust. Bank: Tc 7c.
  const { room, bank, b, c, r } = bjTable(['8s', 'Th', 'Tc', '8d', '9h', '7c', '3c', 'Kh', 'Td', '5c']);
  room.bjBet(b.id, 20); drain(room);
  room.bjBet(c.id, 40); drain(room);
  room.bjAct(b.id, 'split'); drain(room);
  room.bjAct(b.id, 'double'); drain(room);
  room.bjAct(b.id, 'stand'); drain(room);
  room.bjAct(c.id, 'hit'); drain(room, 'bank');
  assert.equal(room.bj!.step, 'bank');
  drain(room);
  const feed = room.events.map(e => [e.who === b.id ? 'B' : e.who === c.id ? 'C' : e.who === bank.id ? 'Bank' : '?', e.kind, e.amount ?? null, e.note ?? null]);
  assert.deepEqual(feed, [
    ['B', 'bet', 20, null],
    ['C', 'bet', 40, null],
    ['B', 'split', 20, null],
    ['B', 'double', 20, '21'],
    ['B', 'stand', null, '18'],
    ['C', 'hit', null, '24'],
    ['C', 'bust', null, '24'],
    ['Bank', 'reveal', null, '17'],
    ['Bank', 'stand', null, '17'],
  ]);
  room.dispose();
});

test('blackjack: at stake for the bank, then lastResult nets with the bank sum to zero', () => {
  const { room, bank, b, c, r } = bjTable(['Ts', '9s', 'Tc', 'Th', '8d', '7c']);
  const before = chipTotal(room);
  room.bjBet(b.id, 100); drain(room);
  room.bjBet(c.id, 40); drain(room);
  assert.equal(room.view(bank.id).bj!.atStake, 140);
  room.bjAct(b.id, 'stand'); drain(room); // 20
  room.bjAct(c.id, 'stand'); drain(room); // 17
  assert.equal(room.bj!.step, 'done');
  assert.equal(chipTotal(room), before);
  const lr = room.lastResult!;
  assert.equal(lr.game, 'blackjack');
  assert.deepEqual(lr.nets, { [bank.id]: -100, [b.id]: 100, [c.id]: 0 });
  assert.deepEqual(lr.winners, [{ id: b.id, amount: 100 }]);
  assert.deepEqual(lr.big, [], '100 is under 10x the 20 min');
  room.dispose();
});

test('blackjack: Big win at 10x the table min, natural named in the result', () => {
  // B: As Kd natural on 200 -> +300 (>= 10 x 20). Bank: 9c 8h.
  const { room, bank, b, c } = bjTable(['As', 'Th', '9c', 'Kd', '8s', '8h'], { min: 20, max: 200 });
  room.bjBet(b.id, 200); drain(room);
  room.bjBet(c.id, 20); drain(room);
  assert.equal(room.events.at(-1)!.kind, 'blackjack');
  room.bjAct(c.id, 'stand'); drain(room); // 18 vs bank 17
  const lr = room.lastResult!;
  assert.equal(lr.nets[b.id], 300);
  assert.deepEqual(lr.big, [b.id]);
  assert.deepEqual(lr.winners.find(w => w.id === b.id), { id: b.id, amount: 300, handName: 'Blackjack' });
  assert.equal(Object.values(lr.nets).reduce((t, n) => t + n, 0), 0);
  assert.equal(lr.nets[bank.id], -320);
  room.dispose();
});

test('blackjack: a bot bank short of the max tops up and records it as a buy-in', () => {
  const room = new Room('BJT2', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(4);
  room.start(me.id);
  room.chooserId = me.id;
  const bot = room.players.find(p => p.bot)!;
  bot.chips = 50;
  const before = room.stats.players.get(bot.id)!.buyIn;
  room.choose(me.id, 'blackjack', undefined, undefined, { min: 20, max: 200, botHouse: true });
  assert.equal(room.bj!.bankerId, bot.id);
  assert.equal(bot.chips, 2000, 'tops up to 10x the max');
  assert.equal(room.stats.players.get(bot.id)!.buyIn, before + 1950);
  room.dispose();
});

test('blackjack: side-bet keys other than pp, t213 and buster are refused', () => {
  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', 'bogus']) {
    const { room, b } = bjTable([]);
    room.bj!.rules.sides = { pp: true, t213: true, buster: true };
    const before = chipTotal(room);
    assert.throws(() => room.bjBet(b.id, 100, JSON.parse(`{"${key}": 100}`)), /Unknown side bet/, key);
    assert.equal(room.bj!.players.find(y => y.id === b.id)!.bet, null, `${key}: no bet taken`);
    assert.equal(chipTotal(room), before, `${key}: chips unchanged`);
    room.dispose();
  }
  const { room, b } = bjTable([]);
  assert.throws(() => room.bjBet(b.id, 100, 'pp' as any), /Unknown side bet/);
  assert.throws(() => room.bjBet(b.id, 100, { pp: 20 }), /off at this table/);
  room.dispose();
});

test('blackjack: a peeked bank blackjack shows in the feed', () => {
  // B: 9s 9d, C: Th 8c, bank: As Kc (insurance step, then the peek ends the round).
  const { room, bank, b, c } = bjTable(['9s', 'Th', 'As', '9d', '8c', 'Kc']);
  room.bjBet(b.id, 20); drain(room);
  room.bjBet(c.id, 20); drain(room);
  room.bjInsure(b.id, false); drain(room);
  room.bjInsure(c.id, false); drain(room);
  assert.equal(room.bj!.step, 'done');
  assert.deepEqual(room.events.at(-1), { who: bank.id, kind: 'blackjack' });
  room.dispose();
});
