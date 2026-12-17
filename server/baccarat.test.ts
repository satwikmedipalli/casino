import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BaccaratRound, cleanBacRules } from './baccarat';
import type { Host, HousePlayer } from './baccarat';
import type { RoundResultInput } from './session';
import type { BacRules, Card, RoundEvent } from '../shared/types';
import { Room } from './table';

/** A table with a house (h) and three players, every timer captured so the test can fire it. */
function rig(rules: Partial<BacRules> = {}, chips: Record<string, number> = {}) {
  const players = new Map<string, HousePlayer>();
  for (const [id, name] of [['h', 'House'], ['a', 'Ann'], ['b', 'Bo'], ['c', 'Cy']]) {
    players.set(id, { id, name, chips: chips[id] ?? 10_000, bot: false, connected: true, leaving: false });
  }
  const events: RoundEvent[] = [];
  const results: RoundResultInput[] = [];
  let timed: (() => void) | null = null;
  const steps: (() => void)[] = [];
  let finished = false;
  const host: Host = {
    player: id => players.get(id),
    say() {},
    timed: (_ms, fn) => { timed = fn; },
    schedule: (_ms, fn) => { steps.push(fn); },
    bot() {},
    finish: () => { finished = true; },
    chipStep: 10,
    event: e => { events.push(e); },
    clearEvents: () => { events.length = 0; },
    result: r => { results.push(r); },
    shooterStreak() {},
    turnMs: 30_000,
  };
  const road: never[] = [];
  const total = () => [...players.values()].reduce((t, p) => t + p.chips, 0);
  const start = total();
  const round = new BaccaratRound(host, 'h', 100, 1000, cleanBacRules(rules), ['a', 'b', 'c'], road);
  /** Run every pending step until the coup settles (or stalls on a decision). */
  const run = () => { for (let i = 0; i < 20 && steps.length; i++) steps.shift()!(); };
  const fireTimer = () => { const fn = timed; timed = null; fn?.(); };
  const staked = () => round.seats.reduce((t, y) => t + y.staked, 0);
  return { round, players, events, results, run, fireTimer, total, start, staked, road, finished: () => finished, host };
}

/** Rig the shoe: the next cards dealt are P1, B1, P2, B2, then third cards. */
function stack(r: BaccaratRound, cards: Card[]) { r.deck = [...cards].reverse(); }

test('bac_add puts chips on the table live; take gives them back; chips are conserved', () => {
  const t = rig();
  t.round.add('a', 'player', 100);
  t.round.add('a', 'player', 200);
  t.round.add('b', 'banker', 500);
  assert.equal(t.players.get('a')!.chips, 9_700);
  assert.deepEqual(t.round.view('c').seats.find(y => y.id === 'a')!.bets, { player: 300 }, 'others see the chips straight away');
  t.round.take('a', 'player');
  assert.equal(t.players.get('a')!.chips, 10_000);
  assert.deepEqual(t.round.seats.find(y => y.id === 'a')!.bets, {});
  assert.equal(t.total() + t.staked(), t.start);
  assert.deepEqual(t.events.map(e => [e.who, e.kind, e.amount, e.note]), [
    ['a', 'bet', 100, 'player'], ['a', 'bet', 200, 'player'], ['b', 'bet', 500, 'banker'], ['a', 'takedown', 300, 'player'],
  ]);
});

test('bac_add rules: limits, chips, open spots, and nothing after Done or after betting closes', () => {
  const t = rig({ variant: 'classic' }, { c: 150 });
  assert.throws(() => t.round.add('a', 'player', 50), /Min 1\.00/, 'a spot needs at least the min');
  t.round.add('a', 'player', 900);
  assert.throws(() => t.round.add('a', 'player', 200), /Max 10\.00/, 'a spot holds at most the max');
  assert.throws(() => t.round.add('a', 'ppair', 100), /isn't open/, 'side bet not on at this table');
  assert.throws(() => t.round.add('a', 'player', 1.5), /Pick a chip/);
  assert.throws(() => t.round.add('a', 'player', -100), /Pick a chip/);
  t.round.add('c', 'tie', 100);
  assert.throws(() => t.round.add('c', 'banker', 100), /Not enough chips/);
  assert.throws(() => t.round.add('h', 'banker', 100), /house/i, 'the house cannot bet');
  assert.throws(() => t.round.take('b', 'player'), /None of your chips/);
  t.round.lockIn('a');
  assert.throws(() => t.round.add('a', 'banker', 100), /locked in/);
  assert.throws(() => t.round.take('a', 'player'), /locked in/);
  assert.throws(() => t.round.lockIn('a'), /locked in/);
  t.round.lockIn('b');
  t.round.lockIn('c');
  assert.notEqual(t.round.step, 'bet', 'everyone done: the coup deals');
  assert.throws(() => t.round.add('b', 'player', 100), /Betting is closed/);
});

test('chemin de fer only takes the Player spot', () => {
  const t = rig({ variant: 'chemmy' });
  assert.throws(() => t.round.add('a', 'banker', 100), /isn't open/);
  assert.throws(() => t.round.add('a', 'tie', 100), /isn't open/);
  t.round.add('a', 'player', 100);
});

test('time up deals with the chips placed so far; nets plus the house come to zero', () => {
  const t = rig();
  t.round.add('a', 'player', 300);
  t.round.add('b', 'banker', 200);
  t.round.lockIn('b');
  // c never bets, a never presses Done.
  stack(t.round, ['9h', '2d', 'Kc', '3s']); // Player natural 9 v Banker 5
  t.fireTimer();
  t.run();
  assert.equal(t.round.step, 'done');
  const v = t.round.view('a');
  assert.equal(v.winner, 'player');
  assert.equal(v.seats.find(y => y.id === 'a')!.net, 300);
  assert.equal(v.seats.find(y => y.id === 'b')!.net, -200);
  assert.equal(v.bankNet, -100);
  assert.equal(t.total(), t.start, 'no chips made or lost');
  assert.equal(t.results.length, 1);
  const nets = t.results[0].nets;
  assert.equal(Object.values(nets).reduce((s, n) => s + n, 0), 0, 'nets + house = 0');
  assert.equal(nets.h, -100);
  assert.equal(nets.c, undefined, 'a seat with nothing down is not in the result');
});

test('a player who leaves during betting keeps the chips already down in the coup', () => {
  const t = rig();
  t.round.add('a', 'banker', 400);
  t.round.leave('a');
  assert.equal(t.round.seats.find(y => y.id === 'a')!.placed, true);
  assert.equal(t.round.seats.find(y => y.id === 'a')!.staked, 400);
  assert.equal(t.total() + t.staked(), t.start);
});

test('bac_bet (bots) after live chips replaces them without losing any', () => {
  const t = rig();
  t.round.add('a', 'player', 500);
  t.round.bet('a', { banker: 200 });
  assert.equal(t.players.get('a')!.chips, 9_800);
  assert.deepEqual(t.round.seats.find(y => y.id === 'a')!.bets, { banker: 200 });
  assert.equal(t.total() + t.staked(), t.start);
});

test('squeeze: both squeezers get their own hand, both must open, then it settles to zero', () => {
  const t = rig({ variant: 'squeeze' });
  t.round.add('a', 'player', 500);
  t.round.add('b', 'banker', 700);
  t.round.add('c', 'player', 100);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  assert.equal(t.round.step, 'squeeze');
  assert.deepEqual(t.round.squeezer, { player: 'a', banker: 'b' });
  assert.equal(t.round.view('a').myCards.player.length, 2);
  assert.equal(t.round.view('a').myCards.banker.length, 0);
  assert.equal(t.round.view('b').myCards.banker.length, 2);
  assert.equal(t.round.view('c').player[0], null, 'others see the backs');
  assert.deepEqual(t.events.map(e => [e.who, e.kind, e.note]), [['a', 'squeeze', 'player'], ['b', 'squeeze', 'banker']], 'feed was cleared at the deal');
  assert.throws(() => t.round.openHand('c'), /not squeezing/);
  t.round.openHand('b');
  assert.equal(t.round.step, 'squeeze', 'still waiting on the Player squeezer');
  assert.equal(t.round.view('c').banker.every(Boolean), true, 'the Banker hand is open to all');
  t.round.openHand('a');
  t.run();
  assert.equal(t.round.step, 'done');
  assert.equal(t.total(), t.start);
  assert.equal(Object.values(t.results[0].nets).reduce((s, n) => s + n, 0), 0);
});

test('squeeze time up turns both hands over', () => {
  const t = rig({ variant: 'squeeze' });
  t.round.add('a', 'player', 500);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  assert.equal(t.round.step, 'squeeze');
  t.fireTimer();
  t.run();
  assert.equal(t.round.step, 'done');
  assert.equal(t.total(), t.start);
});

test('chemin de fer: the biggest Player bettor stands on 5, the Banker draws, it settles to zero', () => {
  const t = rig({ variant: 'chemmy' });
  t.round.add('a', 'player', 200);
  t.round.add('b', 'player', 600);
  // Player 2+3 = 5, Banker K+4 = 4; then the banker's third card.
  stack(t.round, ['2h', 'Kd', '3c', '4s', '5h']);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  t.run();
  assert.equal(t.round.step, 'draw');
  assert.equal(t.round.decider, 'b');
  assert.throws(() => t.round.decide('a', true), /not your call/);
  t.round.decide('b', false);
  t.run();
  assert.equal(t.round.step, 'done');
  assert.equal(t.round.player.length, 2, 'stood on 5');
  assert.equal(t.round.banker.length, 3, 'Banker on 4 draws when the Player stands');
  assert.deepEqual(t.events.map(e => [e.who, e.kind]), [['b', 'stand'], ['h', 'draw']]);
  assert.equal(t.total(), t.start);
  assert.equal(Object.values(t.results[0].nets).reduce((s, n) => s + n, 0), 0);
});

test('coup numbers count up per table', () => {
  const road: never[] = [];
  const t = rig();
  const h = t.host;
  const mk = () => new BaccaratRound(h, 'h', 100, 1000, cleanBacRules({}), ['a'], road);
  const r1 = mk();
  assert.equal(r1.coupNo, 1);
  r1.add('a', 'player', 100);
  r1.lockIn('a');
  t.run();
  assert.equal(r1.step, 'done');
  assert.equal(mk().view('a').coupNo, 2);
});

test('room: live baccarat coup sets lastResult with nets summing to zero', () => {
  const room = new Room('BACT', 10_000, 20, () => {});
  const a = room.addPlayer('Ann');
  const b = room.addPlayer('Bo');
  room.start(a.id);
  const r = room as any;
  room.choose(r.chooserId, 'baccarat', undefined, undefined, undefined, { min: 100, max: 1000 });
  const bettor = r.chooserId === a.id ? b : a;
  room.bacAdd(bettor.id, 'banker', 500);
  assert.equal(room.view(bettor.id).bac!.seats[0].bets.banker, 500);
  assert.equal(room.view(bettor.id).events.at(-1)?.kind, 'bet');
  room.bacDone(bettor.id);
  for (let i = 0; i < 10 && room.house!.kind === 'baccarat' && (room.house as BaccaratRound).step !== 'done'; i++) room.runTimer();
  const last = room.lastResult!;
  assert.equal(last.game, 'baccarat');
  assert.equal(Object.values(last.nets).reduce((s, n) => s + n, 0), 0);
  assert.equal(a.chips + b.chips, 20_000);
  room.dispose();
});

test('prototype names are never spots: add, take and bet reject them and nothing changes', () => {
  const t = rig();
  t.round.add('a', 'player', 200);
  for (const bad of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.throws(() => t.round.take('a', bad as any), /None of your chips/, `take ${bad}`);
    assert.throws(() => t.round.add('a', bad as any, 100), /isn't open/, `add ${bad}`);
  }
  assert.throws(() => t.round.take('a', 7 as any), /None of your chips/);
  assert.throws(() => t.round.bet('b', JSON.parse('{"__proto__": 100}')), /isn't open/);
  assert.throws(() => t.round.bet('b', { constructor: 100 } as any), /isn't open/);
  const a = t.round.seats.find(y => y.id === 'a')!;
  assert.equal(a.staked, 200);
  assert.deepEqual(a.bets, { player: 200 });
  assert.equal(t.players.get('a')!.chips, 9_800);
  assert.equal(typeof t.players.get('a')!.chips, 'number');
  assert.equal(t.total() + t.staked(), t.start);
});

test('live taps are limited to 10 a second per player', () => {
  const t = rig();
  for (let i = 0; i < 10; i++) t.round.add('a', i % 2 ? 'player' : 'tie', 100);
  assert.throws(() => t.round.add('a', 'banker', 100), /Slow down/);
  assert.throws(() => t.round.take('a', 'player'), /Slow down/);
  t.round.add('b', 'banker', 100); // others are not held up
  assert.equal(t.total() + t.staked(), t.start);
});

test('room: leaving during betting with nothing down sits you out at once, no 30s wait', () => {
  const room = new Room('BACL', 10_000, 20, () => {});
  const a = room.addPlayer('Ann');
  const b = room.addPlayer('Bo');
  const c = room.addPlayer('Cy');
  room.start(a.id);
  const r = room as any;
  room.choose(r.chooserId, 'baccarat', undefined, undefined, undefined, { min: 100, max: 1000 });
  const bac = room.house as BaccaratRound;
  const [first, second] = bac.seats.map(y => y.id);
  room.bacAdd(first, 'player', 300);
  room.bacDone(first);
  assert.equal(bac.step, 'bet');
  room.leave(second);
  assert.notEqual(bac.step, 'bet', 'the coup deals as soon as the leaver is sat out');
  for (let i = 0; i < 10 && (bac.step as string) !== 'done'; i++) room.runTimer();
  assert.equal(bac.step as string, 'done');
  assert.equal(a.chips + b.chips + c.chips, 30_000);
  room.dispose();
});
