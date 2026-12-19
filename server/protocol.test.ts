import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped
import { landDice } from './testDice';
import { drain } from './bjDrain';
import type { CrapsRound } from './craps';
import type { RoundResultInput } from './session';

function table(stacks: number[], bb = 20) {
  const room = new Room('PROTO', 1000, bb, () => {});
  const ps = stacks.map((c, i) => { const p = room.addPlayer(`P${i}`); p.chips = c; return p; });
  return { room, ps, r: room as any };
}
const chipTotal = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);
const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0);

/** Hold'em: rig hole cards by player name and the 5 board cards (burns between streets). */
function rig(room: Room, holes: Record<string, string>, board: string) {
  const h = room.hand!;
  for (const [name, cards] of Object.entries(holes)) h.hp.get(room.players.find(p => p.name === name)!.id)!.hole = cards.split(' ');
  const b = board.split(' ');
  h.deck = ['Xx', b[0], b[1], b[2], 'Xx', b[3], 'Xx', b[4]].reverse();
}
/** Call / check every turn until the hand ends. */
function checkDown(room: Room) {
  for (let i = 0; i < 50 && room.phase === 'playing' && room.hand!.toAct; i++) room.act(room.hand!.toAct, 'call');
}
function headsUp(game: 'holdem' | 'triple9' = 'holdem') {
  const t = table([1000, 1000]);
  t.room.start(t.ps[0].id);
  t.room.choose(t.room.dealerId!, game);
  return t;
}

test('events: blinds, then each action in order; cleared at each new street', () => {
  const { room, ps } = table([1000, 1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  assert.deepEqual(room.events, [
    { who: h.sbId, kind: 'post', amount: 10 },
    { who: h.bbId, kind: 'post', amount: 20 },
  ]);
  const first = h.toAct!;
  room.act(first, 'raise', 60);
  const second = h.toAct!;
  room.act(second, 'call');
  assert.deepEqual(room.events.slice(2), [
    { who: first, kind: 'raise', amount: 60 },
    { who: second, kind: 'call', amount: 60 },
  ]);
  room.act(h.toAct!, 'fold'); // closes preflop
  assert.equal(h.street, 'flop');
  assert.deepEqual(room.events, [], 'a new street starts an empty feed');
  const a = h.toAct!;
  room.act(a, 'check');
  const b = h.toAct!;
  room.act(b, 'raise', 40); // first chips on the flop = a bet
  assert.deepEqual(room.events, [{ who: a, kind: 'check' }, { who: b, kind: 'bet', amount: 40 }]);
  room.act(h.toAct!, 'allin');
  assert.equal(room.view(ps[0].id).events.at(-1)!.kind, 'allin');
  assert.equal(room.view(ps[1].id).events.length, 3);
  room.dispose();
});

test('lastResult: null before the first round, set at showdown, survives into the next hand', () => {
  const { room, ps, r } = headsUp();
  assert.equal(room.view(ps[0].id).lastResult, null);
  rig(room, { P0: 'As Ad', P1: '7c 2d' }, '3h 8c 9s Jd 4c');
  checkDown(room);
  assert.equal(room.phase, 'showdown');
  const last = room.lastResult!;
  assert.equal(last.handNo, 1);
  assert.equal(last.game, 'holdem');
  assert.deepEqual(last.winners.map(w => [w.id, w.amount]), [[ps[0].id, 40]]);
  assert.match(last.winners[0].handName!, /Pair of Aces/);
  assert.equal(last.winners[0].cards!.length, 5);
  assert.deepEqual(last.nets, { [ps[0].id]: 20, [ps[1].id]: -20 });
  assert.match(room.chat.at(-1)!.text!, /^Hand 1 · P0 won 0\.40 with Pair of Aces/);
  assert.equal(room.chat.at(-1)!.system, true);
  r.nextHand();
  room.choose(room.chooserId!, 'holdem');
  assert.equal(room.handNo, 2);
  assert.deepEqual(room.view(ps[1].id).lastResult, last, 'still the previous round');
  room.dispose();
});

test('ties split evenly: identical full houses share the pot and both are listed', () => {
  const { room, ps } = headsUp();
  rig(room, { P0: '2c 3d', P1: '4c 5d' }, '8s 8d 8h Kc Kd');
  checkDown(room);
  const w = room.lastResult!.winners;
  assert.deepEqual(w.map(x => x.amount), [20, 20]);
  assert.deepEqual(new Set(w.map(x => x.id)), new Set(ps.map(p => p.id)));
  assert.equal(sum(room.lastResult!.nets), 0);
  assert.deepEqual(new Set(room.lastResult!.big), new Set(ps.map(p => p.id)), 'full house = Big win for each winner');
  assert.equal(chipTotal(room), 2000);
  room.dispose();
});

test('Triple 9: a tie on the number splits that 50%; the poker half goes to the best hand', () => {
  const { room, ps } = headsUp('triple9');
  // Both make 998 with the first three cards; P1's aces take the poker half.
  const h = room.hand!;
  h.hp.get(ps[0].id)!.hole = '9s 9d 8h 2c 3d'.split(' ');
  h.hp.get(ps[1].id)!.hole = '9c 9h 8d Ac Ad'.split(' ');
  h.deck = ['Xx', 'Kh', 'Qc', '7s', 'Xx', '5d', 'Xx', 'Js'].reverse();
  checkDown(room);
  const won = Object.fromEntries(room.lastResult!.winners.map(w => [w.id, w.amount]));
  assert.deepEqual(won, { [ps[0].id]: 10, [ps[1].id]: 30 });
  assert.equal(chipTotal(room), 2000);
  assert.deepEqual(room.lastResult!.big, []);
  room.dispose();
});

test('Big win: pot of 10 BB, full house on a small pot, fold wins, and nothing for a small pot', () => {
  // A 10 BB pot with one pair.
  let t = headsUp();
  rig(t.room, { P0: 'As Ad', P1: '7c 2d' }, '3h 8c 9s Jd 4c'); // before any action: the flop comes off the rigged deck
  t.room.act(t.room.hand!.toAct!, 'raise', 100);
  t.room.act(t.room.hand!.toAct!, 'call');
  checkDown(t.room);
  assert.equal(t.room.lastResult!.winners[0].amount, 200);
  assert.deepEqual(t.room.lastResult!.big, [t.ps[0].id]);
  t.room.dispose();

  // A small pot: no Big win.
  t = headsUp();
  rig(t.room, { P0: 'As Ad', P1: '7c 2d' }, '3h 8c 9s Jd 4c');
  checkDown(t.room);
  assert.deepEqual(t.room.lastResult!.big, []);
  t.room.dispose();

  // Full house on a small pot.
  t = headsUp();
  rig(t.room, { P0: '3s 3d', P1: '7c 2d' }, '3h 8c 8s Jd 4c');
  checkDown(t.room);
  assert.equal(t.room.lastResult!.winners[0].amount, 40);
  assert.deepEqual(t.room.lastResult!.big, [t.ps[0].id]);
  t.room.dispose();

  // A big raise that nobody calls: the uncalled chips come back and don't count as won.
  t = headsUp();
  const shover = t.room.hand!.toAct!;
  t.room.act(shover, 'raise', 220);
  t.room.act(t.room.hand!.toAct!, 'fold');
  let last = t.room.lastResult!;
  assert.equal(last.foldWin, true);
  assert.deepEqual(last.winners, [{ id: shover, amount: 40 }]);
  assert.deepEqual(last.big, [], 'only 2 BB was really won');
  assert.equal(last.nets[shover], 20);
  assert.equal(sum(last.nets), 0);
  assert.equal(t.room.player(shover)!.chips, 1020);
  assert.equal(chipTotal(t.room), 2000);
  assert.match(t.room.chat.at(-1)!.text!, /^Hand 1 · P\d won 0\.40$/);
  t.room.dispose();

  // Fold win of 10 BB or more (called chips): Big win, no hand name or cards.
  t = headsUp();
  const raiser = t.room.hand!.toAct!;
  t.room.act(raiser, 'raise', 220);
  t.room.act(t.room.hand!.toAct!, 'call');
  t.room.act(t.room.hand!.toAct!, 'check'); // flop: BB acts first heads-up
  t.room.act(raiser, 'raise', 40);
  t.room.act(t.room.hand!.toAct!, 'fold');
  last = t.room.lastResult!;
  assert.deepEqual(last.winners, [{ id: raiser, amount: 440 }]);
  assert.deepEqual(last.big, [raiser]);
  assert.equal(sum(last.nets), 0);
  assert.equal(chipTotal(t.room), 2000);
  t.room.dispose();

  // Small fold win: no Big win.
  t = headsUp();
  t.room.act(t.room.hand!.toAct!, 'raise', 60);
  t.room.act(t.room.hand!.toAct!, 'fold');
  assert.deepEqual(t.room.lastResult!.big, []);
  t.room.dispose();
});

test('Big win in house games: round net of 10x the table min (blackjack), nets with the bank sum to 0', () => {
  const room = new Room('BJ', 1000, 20, () => {});
  const bank = room.addPlayer('Bank');
  const b = room.addPlayer('B');
  const c = room.addPlayer('C');
  room.start(bank.id);
  room.chooserId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, { min: 20, max: 200 });
  // Deal order: B, C, bank, B, C, bank. B: blackjack. C: 16. Bank: 17.
  room.bj!.deck = ['As', '9s', '9h', 'Kh', '7d', '8c'].reverse();
  room.bjBet(b.id, 200); drain(room);
  room.bjBet(c.id, 20); drain(room);
  room.bjAct(c.id, 'stand'); drain(room);
  const last = room.lastResult!;
  assert.equal(last.game, 'blackjack');
  assert.deepEqual(last.nets, { [bank.id]: -280, [b.id]: 300, [c.id]: -20 });
  assert.deepEqual(last.big, [b.id]);
  assert.deepEqual(last.winners, [{ id: b.id, amount: 300, handName: 'Blackjack' }]);
  assert.equal(chipTotal(room), 3000);
  assert.match(room.chat.at(-1)!.text!, /^Hand 1 · Blackjack · B \+3\.00, C −0\.20 \/ bank −2\.80$/);
  room.dispose();
});

test('react: checks the kind, one per 2s per player (apart from text), goes into the chat log', t => {
  const { room, ps } = table([1000, 1000]);
  t.after(() => room.dispose());
  let clock = 1_000_000;
  t.mock.method(Date, 'now', () => clock);
  assert.throws(() => room.react(ps[0].id, 'fire' as any), /Unknown reaction/);
  assert.deepEqual(room.react(ps[0].id, 'bluff'), { from: ps[0].id, kind: 'bluff', at: clock });
  room.sendChat(ps[0].id, 'text still works'); // its own 0.5s limit
  room.react(ps[1].id, 'fish'); // others aren't blocked
  clock += 1_500;
  assert.throws(() => room.react(ps[0].id, 'ggez'), /Slow down/);
  clock += 600;
  room.react(ps[0].id, 'ggez');
  assert.deepEqual(room.chat.map(m => m.reaction ?? m.text), ['bluff', 'text still works', 'fish', 'ggez']);
  assert.deepEqual(room.chat[0], { id: 1, from: ps[0].id, name: 'P0', reaction: 'bluff' });
});

test('session stats: nets count rebuys (bots too) and leavers keep their result', () => {
  const room = new Room('NET', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(2);
  const r = room as any;
  room.start(me.id);
  assert.ok(room.stats.startedAt);
  me.chips = 0;
  room.rebuy(me.id);
  me.chips = 1500;
  assert.equal(room.stats.players.get(me.id)!.buyIn, 2000);
  assert.equal(room.stats.net(me.id, me.chips), -500);
  const bot = room.players.find(p => p.bot)!;
  bot.chips = 0;
  r.nextHand(); // bots rebuy between hands
  assert.equal(bot.chips, 1000);
  assert.equal(room.stats.players.get(bot.id)!.buyIn, 2000);
  assert.equal(room.stats.net(bot.id, bot.chips), -1000);
  room.phase = 'lobby';
  room.leave(bot.id);
  assert.equal(room.player(bot.id), undefined);
  assert.equal(room.stats.net(bot.id), -1000, 'the leaver stays in the stats');
  room.dispose();
});

test('session stats: hands, played and best hand from showdowns', () => {
  const { room, ps } = headsUp();
  rig(room, { P0: '3s 3d', P1: '7c 2d' }, '3h 8c 8s Jd 4c');
  checkDown(room);
  assert.equal(room.stats.hands, 1);
  assert.equal(room.stats.players.get(ps[0].id)!.played, 1);
  assert.equal(room.stats.players.get(ps[1].id)!.played, 1);
  const best = room.stats.players.get(ps[0].id)!.best!;
  assert.match(best.name, /Full House/);
  assert.equal(best.handNo, 1);
  assert.equal(best.cards.length, 5);
  assert.match(room.stats.players.get(ps[1].id)!.best!.name, /Pair of Eights/);
  room.dispose();
});

test('craps: shooter streak = rolls before the seven-out; result facts carry every roll', t => {
  const room = new Room('CRP', 1000, 20, () => {});
  t.after(() => room.dispose());
  const house = room.addPlayer('House');
  const a = room.addPlayer('A');
  room.addPlayer('B');
  const record = t.mock.method(room, 'recordResult');
  room.start(house.id);
  room.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  const c = room.house as CrapsRound;
  c.rig = [[3, 3], [2, 3], [4, 4], [5, 2]];
  room.crapsBet(a.id, 'pass', 10);
  for (let i = 0; i < 4; i++) { room.crapsRoll(a.id); landDice(room); }
  assert.equal(c.step, 'done');
  assert.equal(room.stats.players.get(a.id)!.streak, 3);
  const input = record.mock.calls[0].arguments[0] as RoundResultInput;
  assert.equal(input.facts[a.id].shooterRolls!.length, 4);
  assert.equal(input.facts[a.id].sevenOut, true);
  assert.equal(room.lastResult!.game, 'craps');
  assert.equal(sum(room.lastResult!.nets), 0);
  assert.equal(room.lastResult!.nets[a.id], -10);
});

test('baccarat reports its result with the road before the coup', t => {
  const room = new Room('BAC', 1000, 20, () => {});
  t.after(() => room.dispose());
  const house = room.addPlayer('House');
  const a = room.addPlayer('A');
  const record = t.mock.method(room, 'recordResult');
  room.start(house.id);
  room.chooserId = house.id;
  room.choose(house.id, 'baccarat', undefined, undefined, undefined, { min: 20, max: 200 });
  room.bacBet(a.id, { player: 100 });
  for (let i = 0; i < 40 && room.lastResult === null; i++) room.runTimer();
  const input = record.mock.calls[0].arguments[0] as RoundResultInput;
  assert.deepEqual(input.facts[a.id].bacBets, { player: 100 });
  assert.deepEqual(input.facts[a.id].roadBefore, []);
  assert.ok(input.facts[a.id].bacWinner);
  assert.equal(sum(room.lastResult!.nets), 0);
  assert.equal(chipTotal(room), 2000);
});

test('practice poker: lastResult nets always sum to 0 and match the chip moves', () => {
  const room = new Room('PRAC', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(4);
  room.start(me.id);
  const r = room as any;
  for (let hand = 0; hand < 60; hand++) {
    const before = new Map(room.players.map(p => [p.id, p.chips]));
    room.choose(me.id, (['holdem', 'triple9', 'double_board', 'high_low', 'ak47'] as const)[hand % 5]);
    for (let step = 0; step < 300 && (room.phase as string) === 'playing'; step++) {
      const h = room.hand!;
      if (h.pending) { for (const x of h.hp.values()) if (!x.folded && !x.ready) r.autoPending(x); r.finishPending(); }
      else if (h.toAct) { const d = r.botDecide(h.toAct); try { room.act(h.toAct, d.action, d.amount); } catch { room.act(h.toAct, 'call'); } }
      else room.runTimer();
    }
    const last = room.lastResult!;
    assert.equal(last.handNo, room.handNo);
    assert.equal(sum(last.nets), 0);
    for (const [id, n] of Object.entries(last.nets)) assert.equal(room.player(id)!.chips - before.get(id)!, n);
    r.nextHand();
  }
  assert.equal(room.stats.hands, 60);
  room.dispose();
});

test('chat is wiped when the room is disposed and on resetNight', () => {
  const { room, ps } = headsUp();
  room.sendChat(ps[0].id, 'hello');
  rig(room, { P0: 'As Ad', P1: '7c 2d' }, '3h 8c 9s Jd 4c');
  checkDown(room);
  room.resetNight();
  assert.deepEqual(room.chat, []);
  assert.equal(room.lastResult, null);
  assert.equal(room.handNo, 0);
  assert.equal(room.stats.hands, 0);
  assert.deepEqual(room.players.map(p => p.chips), [1000, 1000]);
  room.sendChat(ps[1].id, 'again');
  room.dispose();
  assert.deepEqual(room.chat, []);
});

test('showdown: chips only one player put in come back as a refund, not a win', () => {
  const { room, ps } = table([1000, 300]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  rig(room, { P0: '7c 2d', P1: 'As Ad' }, '3h 8c 9s Jd 4c');
  // P0 shoves 1000, P1 calls all in for 300: 700 of P0's chips were never matched.
  const h = room.hand!;
  while (room.phase === 'playing' && h.toAct) room.act(h.toAct, h.toAct === ps[0].id ? 'allin' : 'call');
  while (room.phase === 'playing') room.runTimer();
  const last = room.lastResult!;
  assert.deepEqual(last.winners.map(w => [w.id, w.amount]), [[ps[1].id, 600]]);
  assert.deepEqual(last.nets, { [ps[0].id]: -300, [ps[1].id]: 300 });
  assert.equal(ps[0].chips, 700);
  assert.equal(chipTotal(room), 1300);
  assert.doesNotMatch(room.chat.at(-1)!.text!, /P0 won/);
  room.dispose();
});

test('showdown: the side-pot owner who loses the main pot only gets a refund, not a win line', () => {
  const { room, ps } = table([1000, 300]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  rig(room, { P0: 'As Ad', P1: '7c 2d' }, '3h 8c 9s Jd 4c');
  const h = room.hand!;
  while (room.phase === 'playing' && h.toAct) room.act(h.toAct, h.toAct === ps[0].id ? 'allin' : 'call');
  while (room.phase === 'playing') room.runTimer();
  const last = room.lastResult!;
  assert.deepEqual(last.winners.map(w => [w.id, w.amount]), [[ps[0].id, 600]], 'the 700 refund is not counted');
  assert.equal(last.nets[ps[0].id], 300);
  assert.equal(ps[0].chips, 1300);
  room.dispose();
});

test('Triple 9: chips from both halves count toward the 10 BB Big win', () => {
  const { room, ps } = headsUp('triple9');
  const h = room.hand!;
  // P0 takes both halves of a 200 pot: 998 for the number, a pair of kings for poker.
  h.hp.get(ps[0].id)!.hole = '9s 9d 8h Kc Kd'.split(' ');
  h.hp.get(ps[1].id)!.hole = '2c 3d 4h 5c 7d'.split(' ');
  h.deck = ['Xx', 'Qh', 'Jc', '6s', 'Xx', 'Ts', 'Xx', '2s'].reverse();
  room.act(h.toAct!, 'raise', 100);
  room.act(h.toAct!, 'call');
  checkDown(room);
  const last = room.lastResult!;
  assert.deepEqual(last.winners.map(w => [w.id, w.amount]), [[ps[0].id, 200]]);
  assert.deepEqual(last.big, [ps[0].id]);
  room.dispose();
});

test('AK47: lastResult and best hand report the 5 cards that make the wild hand', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'ak47');
  rig(room, { P0: 'Ks 9d', P1: '2c 3d' }, '9h 9c Th Jd 5s');
  checkDown(room);
  const w = room.lastResult!.winners[0];
  assert.equal(w.id, ps[0].id);
  assert.match(w.handName!, /Four Nines/);
  assert.equal(w.cards!.length, 5);
  assert.ok(w.cards!.includes('Ks') && ['9d', '9h', '9c'].every(c => w.cards!.includes(c)));
  assert.equal(room.stats.players.get(ps[0].id)!.best!.cards.length, 5);
  room.dispose();
});

test('craps: the streak is recorded however the turn ends (house out of chips here)', t => {
  const room = new Room('CRB', 1000, 20, () => {});
  t.after(() => room.dispose());
  const house = room.addPlayer('House');
  const a = room.addPlayer('A');
  house.chips = 10;
  room.start(house.id);
  room.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 10 });
  const c = room.house as CrapsRound;
  c.rig = [[3, 3], [4, 2]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsRoll(a.id); landDice(room); // point 6
  room.crapsRoll(a.id); landDice(room); // 6 made: the house pays its last 10
  assert.equal(c.step, 'done');
  assert.match(c.ended!, /out of chips/);
  assert.equal(room.stats.players.get(a.id)!.streak, 2);
});

test('one game: the settings message sets it for everyone and choose refuses any other game', () => {
  const { room, ps, r } = table([1000, 1000, 1000]);
  const host = ps[0];
  room.settings(host.id, { t: 'settings', startingChips: 1000, turnSecs: 30, oneGame: 'blackjack' } as any);
  for (const p of ps) assert.equal(room.view(p.id).settings.oneGame, 'blackjack');
  room.start(host.id);
  const chooser = room.chooserId!;
  assert.throws(() => room.choose(chooser, 'holdem'), /Host set one game: Blackjack/);
  assert.throws(() => room.choose(chooser, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 }), /Blackjack/);
  room.choose(chooser, 'blackjack', undefined, undefined, { min: 10, max: 100 });
  assert.equal(r.phase, 'playing');
  assert.ok(room.bj, 'blackjack dealt');
  room.dispose();
});
