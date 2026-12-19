import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './table';
import { landDice } from './testDice';
import type { CrapsRound } from './craps';

/** A table with a human house and two players; A shoots first. */
function table(code: string, chips = 1000) {
  const room = new Room(code, chips, 20, () => {});
  const house = room.addPlayer('House');
  const a = room.addPlayer('A');
  const b = room.addPlayer('B');
  room.start(house.id);
  const r = room as any;
  r.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  const c = room.house as CrapsRound;
  return { room, house, a, b, c };
}
const total = (room: Room, c: CrapsRound) =>
  room.players.reduce((t, p) => t + p.chips, 0) + c.seats.reduce((t, y) => t + Object.values(y.bets).reduce((u, v) => u + v, 0), 0);

test('craps: the betting window is 30s and the dice roll by themselves at the end; every bet placed by then counts', () => {
  const { room, a, b, c } = table('CT1');
  const r = room as any;
  assert.ok(r.turnDeadline, 'a deadline is running');
  const left = r.turnDeadline - Date.now();
  assert.ok(left > 29_000 && left <= 30_000, `window is 30s, got ${left}`);
  c.rig = [[5, 6]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsBet(b.id, 'field', 20);
  assert.equal(c.step, 'bet');
  room.runTimer(); // the deadline: the shooter never tapped Roll
  assert.equal(c.step, 'rolling', 'dice rolled at the deadline');
  assert.throws(() => room.crapsBet(b.id, 'pass', 10), /dice/, 'no bets once the dice are rolling');
  landDice(room); // they land
  assert.deepEqual(c.dice, [5, 6]);
  assert.equal(a.chips, 1000 + 10, 'pass wins on 11');
  assert.equal(b.chips, 1000 + 20, 'field wins on 11');
  assert.equal(c.step, 'done', 'a come-out 11 decides the pass line: the round is over');
  room.dispose();
});

test('craps: the shooter can still roll early, and only the shooter', () => {
  const { room, a, b, c } = table('CT2');
  c.rig = [[3, 4]];
  assert.throws(() => room.crapsRoll(b.id), /shooter/);
  room.crapsRoll(a.id);
  assert.equal(c.step, 'rolling');
  room.runTimer();
  assert.equal(c.rollNo, 1);
  room.dispose();
});

test('craps: take-down rules are unchanged', () => {
  const { room, a, b, c } = table('CT3');
  c.rig = [[2, 2]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsBet(b.id, 'dontpass', 10);
  room.crapsBet(b.id, 'field', 10);
  room.crapsRemove(b.id, 'field');
  assert.equal(b.chips, 990, 'one-roll bet comes back before the roll');
  room.crapsRoll(a.id); landDice(room);
  assert.equal(c.point, 4);
  assert.throws(() => room.crapsRemove(a.id, 'pass'), /stay up/, 'pass is a contract once there is a point');
  room.crapsBet(b.id, 'dontodds', 20);
  room.crapsRemove(b.id, 'dontpass');
  assert.equal(b.chips, 1000, "taking down don't pass takes its odds with it");
  room.crapsBet(a.id, 'come', 10);
  c.rig = [[3, 3]];
  room.crapsRoll(a.id); landDice(room);
  assert.equal(c.seats.find(y => y.id === a.id)!.bets.come6, 10, 'come bet moved to 6');
  assert.throws(() => room.crapsRemove(a.id, 'come6'), /stay up/);
  assert.throws(() => room.crapsRemove(a.id, 'field'), /don't have/);
  room.dispose();
});

test('craps: the feed lists bets and take-downs since the last roll, then the roll; the next bet starts fresh', () => {
  const { room, a, b, c } = table('CT4');
  c.rig = [[4, 4], [6, 6]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsBet(b.id, 'field', 20);
  room.crapsRemove(b.id, 'field');
  room.crapsRoll(a.id);
  assert.deepEqual(room.events.map(e => e.kind), ['bet', 'bet', 'takedown'], 'the roll is not fed while the dice tumble');
  landDice(room);
  assert.deepEqual(room.events.map(e => [e.who, e.kind, e.amount, e.note]), [
    [a.id, 'bet', 10, 'Pass line'],
    [b.id, 'bet', 20, 'Field'],
    [b.id, 'takedown', 20, 'Field'],
    [a.id, 'roll', undefined, '4-4 · 8'],
  ]);
  assert.equal(room.events.length, 4, 'the roll stays in the feed after the dice land');
  room.crapsBet(b.id, 'place6', 12);
  assert.deepEqual(room.events.map(e => e.kind), ['bet'], 'the first bet after a roll starts a new feed');
  room.runTimer(); landDice(room); // auto-roll at the deadline, then the dice land: fed too
  assert.deepEqual(room.events.map(e => e.kind), ['bet', 'roll']);
  assert.equal(room.events[1].who, a.id, 'the auto-roll is the shooter\'s');
  room.dispose();
});

test('craps: the shooter streak is recorded at the seven-out and lastResult nets cancel with the house', () => {
  const { room, house, a, b, c } = table('CT5');
  const before = total(room, c);
  // come-out 6 (point), 5, 9, 8, then seven out: 4 rolls before the seven-out.
  c.rig = [[3, 3], [2, 3], [4, 5], [5, 3], [3, 4]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsBet(b.id, 'dontpass', 20);
  room.crapsRoll(a.id); landDice(room);
  room.crapsBet(a.id, 'passodds', 50);
  room.crapsBet(b.id, 'place8', 12);
  room.crapsBet(b.id, 'hard8', 10);
  for (let i = 0; i < 4; i++) {
    assert.equal(total(room, c), before, `chips conserved before roll ${i + 2}`);
    room.crapsRoll(a.id); landDice(room);
  }
  assert.equal(c.step, 'done');
  assert.equal(total(room, c), before, 'chips conserved at the end');
  assert.equal(room.stats.players.get(a.id)!.streak, 4, 'rolls before the seven-out');
  // Hot dice on the End of the night reads that same number (one source of truth).
  room.endNight(house.id, 0);
  assert.deepEqual(room.summary!.awards.hotDice, { id: a.id, name: 'A', rolls: 4 });
  const lr = room.lastResult!;
  assert.equal(lr.game, 'craps');
  assert.equal(Object.values(lr.nets).reduce((t, n) => t + n, 0), 0, 'nets + house = 0');
  // A: pass -10, odds -50. B: dontpass +20, place8 +14 (7:6 on 12) then -12 on the seven, hard8 -10 on the easy 8.
  assert.equal(lr.nets[a.id], -60);
  assert.equal(lr.nets[b.id], 20 + 14 - 12 - 10);
  assert.equal(lr.nets[house.id], 60 - 12);
  room.dispose();
});

test('craps: Big win when a player\'s round net is at least 10x the table min', () => {
  const { room, a, b, c } = table('CT6');
  c.rig = [[5, 6]];
  room.crapsBet(b.id, 'yo', 10); // 15:1 = +150
  room.crapsRoll(a.id); landDice(room); // 11 on the come-out: round over
  assert.equal(c.step, 'done');
  assert.ok(room.lastResult!.big.includes(b.id), 'a +1.50 night at a 0.10 table is a Big win');
  assert.ok(!room.lastResult!.big.includes(a.id));
  room.dispose();
});

test('craps: prototype names are refused for bets and take-downs, and never touch chips', () => {
  const { room, a, c } = table('CT7');
  room.crapsBet(a.id, 'pass', 10);
  for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.throws(() => room.crapsBet(a.id, key, 10), /Unknown bet/, `bet ${key}`);
    assert.throws(() => room.crapsRemove(a.id, key), /Unknown bet/, `take down ${key}`);
    assert.throws(() => room.crapsBet(a.id, key as any, '10' as any), /Unknown bet/);
  }
  assert.equal(typeof a.chips, 'number');
  assert.equal(a.chips, 990);
  const y = c.seats.find(z => z.id === a.id)!;
  assert.deepEqual(Object.keys(y.bets), ['pass']);
  assert.equal(Object.getPrototypeOf(y.bets), Object.prototype, 'the prototype was not replaced');
  room.crapsRemove(a.id, 'pass');
  assert.equal(a.chips, 1000, 'real keys still work');
  room.dispose();
});

test('craps: a moved come / don\'t come bet can still be named for a take-down', () => {
  const { room, a, b, c } = table('CT8');
  c.rig = [[2, 2], [3, 3]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsRoll(a.id); landDice(room);
  room.crapsBet(b.id, 'dontcome', 10);
  room.crapsRoll(a.id); landDice(room);
  assert.equal(c.seats.find(y => y.id === b.id)!.bets.dc6, 10);
  room.crapsRemove(b.id, 'dc6');
  assert.equal(b.chips, 1000);
  room.dispose();
});

test('craps: bets and take-downs are rate limited per player', () => {
  const { room, a, b } = table('CT9', 100_000);
  const realNow = Date.now;
  let t = realNow();
  Date.now = () => t;
  try {
    for (let i = 0; i < 8; i++) room.crapsBet(a.id, 'field', 10);
    assert.throws(() => room.crapsBet(a.id, 'field', 10), /one chip at a time/);
    assert.throws(() => room.crapsRemove(a.id, 'field'), /one chip at a time/, 'take-downs count too');
    room.crapsBet(b.id, 'field', 10); // another player isn't affected
    t += 2_001;
    room.crapsRemove(a.id, 'field');
    assert.equal(a.chips, 100_000, 'the window moved on');
  } finally { Date.now = realNow; }
  room.dispose();
});

test('craps: the house or the shooter can stop craps before a point; bets come back and the next dealer picks', () => {
  const { room, a, b, c } = table('CT9');
  room.crapsBet(a.id, 'pass', 10);
  room.crapsBet(b.id, 'field', 20);
  const before = total(room, c);
  assert.throws(() => room.crapsStop(b.id), /house or the shooter/, 'a bettor cannot stop it');
  const r = room as any;
  const dealerBefore = r.dealerId;
  room.crapsStop(a.id);
  assert.equal(c.step, 'done');
  assert.equal(total(room, c), before, 'no chips made or lost by stopping');
  assert.equal(a.chips, 1000, 'pass bet comes back');
  assert.equal(b.chips, 1000, 'field bet comes back');
  room.runTimer(); // the round finishes
  assert.equal(r.phase, 'choosing', 'the next dealer picks the next game');
  assert.notEqual(r.dealerId, dealerBefore, 'the deal moved on');
  room.dispose();
});

test('craps: nobody can stop once a point is set, so a Pass bet cannot be pulled back', () => {
  const { room, house, a, c } = table('CT11');
  c.rig = [[2, 2]];
  room.crapsBet(a.id, 'pass', 10);
  room.crapsRoll(a.id);
  assert.throws(() => room.crapsStop(house.id), /land/, 'not while the dice are rolling');
  landDice(room); // point is 4
  for (const id of [a.id, house.id]) assert.throws(() => room.crapsStop(id), /point is set/);
  assert.equal(c.step, 'bet', 'the round goes on');
  assert.equal(a.chips, 990, 'the bet stays up');
  room.dispose();
});

test('craps: the house can stop craps too', () => {
  const { room, house, c } = table('CT10');
  room.crapsStop(house.id);
  assert.equal(c.step, 'done');
  room.dispose();
});

/** Roll once with rigged dice and let them land. */
function rollOnce(room: Room, c: CrapsRound, d: [number, number]) {
  c.rig = [d];
  room.crapsRoll(c.shooterId); landDice(room);
}

for (const [d, label] of [[[3, 4], 'natural 7'], [[1, 1], 'craps 2'], [[1, 2], 'craps 3'], [[6, 6], 'craps 12']] as [[number, number], string][]) {
  test(`craps: one round: a come-out ${label} ends it, leftover bets come back, chips conserved`, () => {
    const { room, a, b, c } = table('CO' + label.replace(/\D/g, ''));
    const before = total(room, c);
    room.crapsBet(a.id, 'pass', 10);
    room.crapsBet(b.id, 'dontpass', 10);
    room.crapsBet(b.id, 'place6', 12); // off on the come-out: stays up, comes back at the end
    rollOnce(room, c, d);
    assert.equal(c.step, 'done');
    assert.equal(c.rollNo, 1);
    assert.ok(c.seats.every(y => !Object.keys(y.bets).length), 'nothing left on the table');
    assert.equal(total(room, c), before, 'chips conserved');
    assert.equal(room.lastResult!.game, 'craps');
    assert.equal(Object.values(room.lastResult!.nets).reduce((t, n) => t + n, 0), 0);
    room.dispose();
  });
}

test('craps: one round: a point keeps it going, the point made ends it; come bets come back', () => {
  const { room, a, b, c } = table('CO_PT');
  const before = total(room, c);
  room.crapsBet(a.id, 'pass', 10);
  rollOnce(room, c, [2, 3]); // point 5
  assert.equal(c.step, 'bet', 'a point was set: keep rolling');
  assert.equal(c.point, 5);
  room.crapsBet(b.id, 'come', 10);
  rollOnce(room, c, [4, 4]); // 8: come bet moves, nothing decided
  assert.equal(c.step, 'bet');
  rollOnce(room, c, [1, 4]); // point made
  assert.equal(c.step, 'done');
  assert.equal(a.chips, 1010, 'pass paid even money');
  assert.equal(b.chips, 1000, 'the come bet on 8 came back');
  assert.equal(total(room, c), before);
  room.runTimer(); // finish
  const r = room as any;
  assert.equal(r.phase, 'choosing', 'the deal moves to the next dealer, who picks');
  room.dispose();
});

test('craps: one round: seven-out ends it and records the streak', () => {
  const { room, a, c } = table('CO_7');
  room.crapsBet(a.id, 'pass', 10);
  rollOnce(room, c, [5, 5]); // point 10
  rollOnce(room, c, [2, 3]);
  rollOnce(room, c, [3, 4]); // seven out
  assert.equal(c.step, 'done');
  assert.equal(room.stats.players.get(a.id)!.streak, 2);
  assert.equal(a.chips, 990);
  room.dispose();
});

test('craps: the next craps game passes the dice to the next shooter', () => {
  const room = new Room('CO_SH', 1000, 20, () => {});
  const house = room.addPlayer('House');
  room.addPlayer('A'); room.addPlayer('B');
  room.start(house.id);
  const r = room as any;
  r.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  const first = (room.house as CrapsRound).shooterId;
  (room.house as CrapsRound).stop(house.id);
  room.runTimer();
  r.chooserId = house.id; r.phase = 'choosing';
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  assert.notEqual((room.house as CrapsRound).shooterId, first);
  room.dispose();
});
