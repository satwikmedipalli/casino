import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { BaccaratRound, cleanBacRules } from './baccarat';
import type { Host, HousePlayer } from './baccarat';
import type { RoundResultInput } from './session';
import type { BacRules, Card, RoundEvent } from '../shared/types';
import { HOUSE_ID } from '../shared/types';
import { Room } from './table';

/** A table with a house (h) and three players, every timer captured so the test can fire it. */
function rig(rules: Partial<BacRules> = {}, chips: Record<string, number> = {}) {
  const players = new Map<string, HousePlayer>();
  for (const [id, name] of [['h', 'House'], ['a', 'Ann'], ['b', 'Bo'], ['c', 'Cy']]) {
    players.set(id, { id, name, chips: chips[id] ?? 10_000, bot: false, connected: true, leaving: false });
  }
  const events: RoundEvent[] = [];
  const results: RoundResultInput[] = [];
  const said: string[] = [];
  /** Every wait the round asked for, in order. */
  const waits: number[] = [];
  let timed: (() => void) | null = null;
  const steps: (() => void)[] = [];
  let finished = false;
  const host: Host = {
    player: id => players.get(id),
    say: m => { said.push(m); },
    timed: (ms, fn) => { timed = fn; waits.push(ms); },
    timeLeft: () => 0,
    schedule: (ms, fn) => { steps.push(fn); waits.push(ms); },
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
  const step = () => steps.shift()!();
  /** Run every pending step until the coup settles (or stalls on a squeeze or a decision). */
  const run = () => { for (let i = 0; i < 60 && steps.length; i++) step(); };
  /** Like run, with every squeezer turning their cards straight over. */
  const play = () => { for (let i = 0; i < 12; i++) { run(); if (round.step === 'squeeze') round.openHand(round.turn()!); } };
  const fireTimer = () => { const fn = timed; timed = null; fn?.(); };
  const staked = () => round.seats.reduce((t, y) => t + y.staked, 0);
  return { round, players, events, results, said, waits, step, steps, play, run, fireTimer, total, start, staked, road, finished: () => finished, host };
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
  t.play();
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

/** a on Player, b on Banker, c with a smaller Player bet; everyone done. */
function bothSides(t: ReturnType<typeof rig>, cards: Card[]) {
  t.round.add('a', 'player', 500);
  t.round.add('b', 'banker', 700);
  t.round.add('c', 'player', 100);
  stack(t.round, cards);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
}
const THIRDS: Card[] = ['2h', 'Kd', '3c', '4s', '6h', '5d']; // Player 5 draws a 6 (= 1), Banker 4 draws a 5 (= 9)
const netsZero = (t: ReturnType<typeof rig>) => {
  assert.equal(t.results.length, 1);
  assert.equal(Object.values(t.results[0].nets).reduce((s, n) => s + n, 0), 0);
  assert.equal(t.total(), t.start, 'no chips made or lost');
};

for (const variant of ['classic', 'ez', 'super6', 'squeeze'] as const) {
  test(`${variant}: the biggest bettor on each side squeezes that hand, one card at a time, in order`, () => {
    const t = rig({ variant });
    bothSides(t, THIRDS);
    assert.deepEqual(t.round.squeezer, { player: 'a', banker: 'b' });
    assert.deepEqual(t.events.map(e => [e.who, e.kind, e.note]), [['a', 'squeeze', 'player'], ['b', 'squeeze', 'banker']], 'feed was cleared at the deal');
    const seen: string[] = [];
    const total = () => { const v = t.round.view('c'); return [v.playerTotal, v.bankerTotal]; };
    const totals: (number | null)[][] = [];
    for (let i = 0; i < 6; i++) {
      t.run();
      assert.equal(t.round.step, 'squeeze');
      const f = t.round.focus!;
      seen.push(`${f.by} ${f.side} ${f.i}`);
      const mine = t.round.view(f.by!);
      assert.equal(mine.myCard, t.round[f.side][f.i], 'the squeezer gets the card in their hand');
      assert.equal(mine[f.side][f.i], null, 'but it is not open yet');
      const other = f.by === 'a' ? 'b' : 'a';
      for (const id of [other, 'c', 'h']) assert.equal(t.round.view(id).myCard, null);
      assert.throws(() => t.round.openHand(other), /not squeezing/);
      assert.throws(() => t.round.openHand('c'), /not squeezing/);
      t.round.openHand(f.by!, { side: f.side, i: f.i });
      assert.equal(t.round.view('c')[f.side][f.i], t.round[f.side][f.i], 'open to all');
      totals.push(total());
      assert.throws(() => t.round.openHand(f.by!), /Nothing to open/);
      t.round.openHand(f.by!, { side: f.side, i: f.i }); // a late double tap does nothing
      assert.equal(t.round.step, 'deal');
    }
    assert.deepEqual(seen, ['a player 0', 'a player 1', 'b banker 0', 'b banker 1', 'a player 2', 'b banker 2']);
    assert.deepEqual(totals, [[2, null], [5, null], [5, 0], [5, 4], [1, 4], [1, 9]], 'a total moves only when its card is open');
    assert.equal(t.round.step as string, 'deal', 'the result waits a beat');
    assert.equal(t.round.view('c').winner, null);
    t.run();
    assert.equal(t.round.step as string, 'done');
    assert.equal(t.round.view('c').winner, 'banker');
    netsZero(t);
  });
}

test('cards come off the shoe Player, Banker, Player, Banker, face down, one at a time', () => {
  const t = rig();
  bothSides(t, THIRDS);
  const look = () => { const v = t.round.view('a'); return [v.player, v.banker]; };
  assert.deepEqual(look(), [[], []]);
  const want = [[[null], []], [[null], [null]], [[null, null], [null]], [[null, null], [null, null]]];
  for (const w of want) { t.step(); assert.deepEqual(look(), w); assert.equal(t.round.view('a').myCard, null); }
});

test('the table turns cards nobody squeezes, holding the third card longest; pauses never depend on the cards', () => {
  const waitsFor = (cards: Card[]) => {
    const t = rig();
    t.round.add('a', 'tie', 100);
    stack(t.round, cards);
    for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
    assert.deepEqual(t.round.squeezer, { player: null, banker: null });
    t.waits.length = 0;
    const order: string[] = [];
    while (t.steps.length) {
      t.step();
      const f = t.round.focus;
      if (f && !f.open) { order.push(`${f.side} ${f.i} ${t.waits.at(-1)}`); assert.equal(f.by, null); }
    }
    assert.equal(t.round.step, 'done');
    netsZero(t);
    return { order, waits: t.waits };
  };
  const a = waitsFor(THIRDS);
  assert.deepEqual(a.order, ['player 0 900', 'player 1 2000', 'banker 0 900', 'banker 1 2000', 'player 2 2500', 'banker 2 2500']);
  const b = waitsFor(['5h', '9d', 'Kc', '5s', '2h', '3d']); // also six cards
  assert.deepEqual(b.waits, a.waits);
  const nine = waitsFor(['9h', '2d', 'Kc', '3s']);
  const seven = waitsFor(['7h', '2d', 'Kc', '4s']); // stands on 7, Banker 6 stands
  assert.deepEqual(nine.waits, seven.waits, 'a natural is not paced differently before it shows');
});

/** Everything that reaches a client about the coup, as text. */
const sent = (t: ReturnType<typeof rig>, id: string) => JSON.stringify([t.round.view(id), t.events, t.said]);

test('no view, feed line or log line gives away an unopened card or a natural', () => {
  for (const cards of [['9h', '2d', 'Kc', '3s'], ['4h', '8d', 'Qc', 'Js'], THIRDS] as Card[][]) {
    const t = rig({ sides: { pairs: true, dragon: true, bigsmall: true } });
    bothSides(t, cards);
    for (let k = 0; k < 80 && t.round.step !== 'done'; k++) {
      const hidden = (['player', 'banker'] as const).flatMap(s => t.round[s].slice(t.round.up[s]));
      const f = t.round.focus;
      for (const id of ['a', 'b', 'c', 'h']) {
        const text = sent(t, id);
        for (const c of [...hidden, ...t.round.deck.slice(-4)]) {
          if (c === t.round.view(id).myCard) { assert.equal(f!.by, id); continue; }
          assert.ok(!text.includes(`"${c}"`), `${id} can see ${c}`);
        }
        const v = t.round.view(id);
        assert.equal(v.natural, false);
        assert.equal(v.winner, null);
        assert.equal(v.bankNet, undefined);
      }
      if (t.round.up.banker < 2) assert.ok(!t.said.some(m => /natural/i.test(m)), 'no word of a natural while cards are down');
      if (t.round.step === 'squeeze') t.round.openHand(t.round.turn()!); else t.step();
    }
    assert.equal(t.round.step, 'done');
    netsZero(t);
  }
});

test('peel progress: only the squeezer, only sane values, at most one every 80ms, never a card', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const g = rig();
  bothSides(g, THIRDS);
  assert.equal(g.round.peel('a', 's', 0.2), null, 'not during the deal');
  g.run();
  assert.equal(g.round.peel('b', 's', 0.2), null, 'not your card');
  assert.equal(g.round.peel('c', 's', 0.2), null);
  for (const [edge, amt] of [['x', 0.2], ['__proto__', 0.2], [null, 0.2], ['s', NaN], ['s', Infinity], ['s', '0.3'], ['s', null]]) assert.equal(g.round.peel('a', edge, amt), null);
  assert.deepEqual(g.round.peel('a', 'e', 0.23456), { side: 'player', i: 0, edge: 'e', amt: 0.23 });
  assert.equal(g.round.peel('a', 'e', 0.3), null, 'too soon');
  t.mock.timers.tick(80);
  assert.deepEqual(g.round.peel('a', 'se', 7), { side: 'player', i: 0, edge: 'se', amt: 1 });
  const v = g.round.view('c');
  assert.deepEqual(v.focus, { side: 'player', i: 0, by: 'a', open: false, edge: 'se', amt: 1 });
  assert.equal(v.player[0], null, 'a fully bent card is still closed until it is turned');
  g.round.openHand('a');
  t.mock.timers.tick(80);
  assert.equal(g.round.peel('a', 's', 0.2), null, 'nothing to bend once it is open');
});

test('squeeze time up turns the card; someone who never touched it loses the rest of that hand to the table', () => {
  const t = rig();
  bothSides(t, THIRDS);
  t.run();
  assert.equal(t.waits.at(-1), 20_000);
  t.round.peel('a', 's', 0.3);
  t.fireTimer();
  assert.equal(t.round.up.player, 1, 'time up turned it');
  t.run();
  assert.equal(t.round.turn(), 'a', 'they were peeling, so the next card is still theirs');
  t.fireTimer();
  t.run();
  assert.equal(t.round.squeezer.player, null);
  assert.equal(t.round.turn(), 'b', 'on to the Banker hand');
  t.play();
  assert.equal(t.round.step, 'done');
  assert.equal(t.round.player.length, 3);
  netsZero(t);
});

test('Squeeze table: the biggest bettor opens a side nobody backed, on the full turn timer', () => {
  const t = rig({ variant: 'squeeze' });
  t.round.add('a', 'player', 500);
  t.round.add('c', 'tie', 600);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  assert.deepEqual(t.round.squeezer, { player: 'a', banker: 'c' });
  t.run();
  assert.equal(t.waits.at(-1), 30_000);
  t.play();
  assert.equal(t.round.step, 'done');
  netsZero(t);
});

test('Mini stays fast: nobody squeezes and even six cards take under six seconds', () => {
  const t = rig({ mini: true });
  bothSides(t, THIRDS);
  assert.deepEqual(t.round.squeezer, { player: null, banker: null });
  t.waits.splice(0, t.waits.length - 1);
  t.run();
  assert.equal(t.round.step, 'done');
  assert.equal(t.round.player.length + t.round.banker.length, 6);
  const ms = t.waits.reduce((s, n) => s + n, 0);
  assert.ok(ms < 6_000, `${ms}ms`);
  netsZero(t);
});

test('leaving mid-squeeze turns the card and leaves the rest of that hand to the table', () => {
  const t = rig();
  bothSides(t, THIRDS);
  t.run();
  t.players.get('a')!.leaving = true;
  t.round.leave('a');
  assert.equal(t.round.up.player, 1);
  assert.equal(t.steps.length, 1, 'one step pending, not two');
  t.run();
  assert.equal(t.round.turn(), 'b');
  t.players.get('b')!.leaving = true;
  t.round.leave('b');
  t.run();
  assert.equal(t.round.step, 'done');
  netsZero(t);
});

test('leaving mid-deal, before your hand opens, hands it to the table', () => {
  const t = rig();
  bothSides(t, THIRDS);
  t.step();
  t.players.get('a')!.leaving = true;
  t.round.leave('a');
  assert.equal(t.steps.length, 1);
  t.run();
  assert.equal(t.round.turn(), 'b');
  t.play();
  assert.equal(t.round.step, 'done');
  netsZero(t);
});

/** A real table: the chooser is the house, the other two bet a side each, the shoe is rigged. */
function live(t: TestContext, bank: { noDealer?: boolean } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const room = new Room('BACS', 10_000, 20, () => {});
  t.after(() => room.dispose());
  for (const n of ['Ann', 'Bo', 'Cy']) room.addPlayer(n);
  room.start(room.players[0].id);
  const house = room.chooserId!;
  room.choose(house, 'baccarat', undefined, undefined, undefined, { min: 100, max: 1000, ...bank });
  const bac = room.house as BaccaratRound;
  stack(bac, THIRDS);
  const [p, b] = bac.seats.map(y => y.id);
  room.bacAdd(p, 'player', 300);
  room.bacAdd(b, 'banker', 400);
  room.bacDone(p);
  room.bacDone(b);
  /** Let time pass until f holds (checked every 100ms). */
  const until = (f: () => boolean) => { for (let i = 0; i < 3_000 && !f(); i++) t.mock.timers.tick(100); assert.ok(f(), 'the table got stuck'); };
  return { room, bac, house, p, b, until };
}

test('room: a squeezer who disconnects is waited on for 10 seconds, then the table carries on', t => {
  const { room, bac, p, b, until } = live(t);
  until(() => bac.step === 'squeeze');
  assert.equal(bac.turn(), p);
  assert.equal(room.view(p).turnMsLeft, 20_000);
  room.setConnected(p, false);
  t.mock.timers.tick(9_900);
  assert.equal(bac.up.player, 0);
  t.mock.timers.tick(200);
  assert.equal(bac.up.player, 1);
  until(() => bac.turn() === b);
  assert.equal(bac.up.player, 2, 'the table turned their second card');
  until(() => bac.step === 'done');
  assert.equal(room.players.reduce((s, x) => s + x.chips, 0), 30_000);
});

test('room: nobody touching anything still finishes; End night mid-squeeze waits for the coup', t => {
  const { room, bac, until } = live(t);
  until(() => bac.step === 'squeeze');
  room.endNight(room.hostId);
  assert.equal(room.phase, 'playing');
  until(() => (room.phase as string) === 'night_over');
  assert.equal(bac.step as string, 'done');
  assert.equal(bac.player.length + bac.banker.length, 6);
  assert.equal(room.players.reduce((s, x) => s + x.chips, 0), 30_000);
});

test('room, no dealer: squeezes, thirds and a side nobody backed all work with the table as the bank', t => {
  const { room, bac, p, b, until } = live(t, { noDealer: true });
  assert.equal(bac.bankerId, HOUSE_ID);
  const c = bac.seats[2].id;
  room.bacAdd(c, 'player', 100);
  room.bacDone(c);
  until(() => bac.step === 'squeeze');
  assert.equal(bac.turn(), p);
  for (const id of [p, b, c]) assert.ok(room.view(id).bac);
  until(() => bac.step === 'done');
  assert.equal(bac.player.length + bac.banker.length, 6);
  const house = room.lastResult!.nets[HOUSE_ID];
  assert.equal(Object.values(room.lastResult!.nets).reduce((s, n) => s + n, 0), 0);
  assert.equal(room.players.reduce((s, x) => s + x.chips, 0), 30_000 - house, 'what the players won or lost is the house money');

  // Next coup: one Tie bet only, so the table turns every card.
  until(() => room.phase === 'choosing');
  room.choose(room.chooserId!, 'baccarat', undefined, undefined, undefined, { min: 100, max: 1000, noDealer: true });
  const next = room.house as BaccaratRound;
  stack(next, THIRDS);
  room.bacAdd(p, 'tie', 100);
  for (const y of next.seats) room.bacDone(y.id);
  assert.deepEqual(next.squeezer, { player: null, banker: null });
  until(() => { assert.notEqual(next.step, 'squeeze'); return next.step === 'done'; });
  assert.equal(next.bankNet, 100);
});

test('room: leaving and peeling through the room; the +30s clock works on a squeeze', t => {
  const { room, bac, p, b, until } = live(t);
  assert.equal(room.bacPeel(p, 's', 0.4), null, 'nothing to peel mid-deal');
  until(() => bac.step === 'squeeze');
  assert.equal(room.bacPeel(b, 's', 0.4), null);
  assert.deepEqual(room.bacPeel(p, 's', 0.4), { side: 'player', i: 0, edge: 's', amt: 0.4 });
  assert.equal(room.view(p).canExtend, true);
  assert.equal(room.view(b).canExtend, false);
  room.extend(p);
  assert.equal(room.view(p).turnMsLeft, 50_000);
  room.bacOpen(p, 'player', 0);
  assert.equal(room.view(p).canExtend, false, 'no clock between cards');
  until(() => bac.step === 'squeeze');
  room.leave(p);
  until(() => bac.step === 'done');
  assert.equal(room.players.reduce((s, x) => s + x.chips, 0), 30_000);
});

test('chemin de fer: the biggest Player bettor stands on 5, the Banker draws, it settles to zero', () => {
  const t = rig({ variant: 'chemmy' });
  t.round.add('a', 'player', 200);
  t.round.add('b', 'player', 600);
  // Player 2+3 = 5, Banker K+4 = 4; then the banker's third card.
  stack(t.round, ['2h', 'Kd', '3c', '4s', '5h']);
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  assert.deepEqual(t.round.squeezer, { player: 'b', banker: null }, 'nobody can back the Banker, so the table turns it');
  t.play();
  assert.equal(t.round.step, 'draw');
  assert.deepEqual(t.round.up, { player: 2, banker: 0 }, 'the call comes before any Banker card opens');
  for (const id of ['a', 'b', 'c', 'h']) { const v = t.round.view(id); assert.deepEqual(v.banker, [null, null]); assert.equal(v.bankerTotal, null); }
  assert.equal(t.round.decider, 'b');
  assert.throws(() => t.round.decide('a', true), /not your call/);
  t.round.decide('b', false);
  t.play();
  assert.equal(t.round.step, 'done');
  assert.equal(t.round.player.length, 2, 'stood on 5');
  assert.equal(t.round.banker.length, 3, 'Banker on 4 draws when the Player stands');
  assert.deepEqual(t.events.map(e => [e.who, e.kind]), [['b', 'squeeze'], ['b', 'reveal'], ['b', 'stand'], ['h', 'draw']]);
  assert.equal(t.total(), t.start);
  assert.equal(Object.values(t.results[0].nets).reduce((s, n) => s + n, 0), 0);
});

test('chemin de fer: a Banker natural is asked about like any other hand, and then ends the coup with no third card', () => {
  const t = rig({ variant: 'chemmy' });
  t.round.add('a', 'player', 200);
  stack(t.round, ['2h', 'Kd', '3c', '9s', '4h']); // Player 5 v Banker natural 9
  for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
  t.play();
  assert.equal(t.round.step, 'draw');
  assert.deepEqual(t.round.view('a').banker, [null, null]);
  assert.ok(!t.said.some(m => /natural/i.test(m)));
  t.round.decide('a', true);
  t.play();
  assert.equal(t.round.step, 'done');
  assert.equal(t.round.player.length, 2);
  assert.equal(t.round.view('a').winner, 'banker');
  netsZero(t);
});

test('room: dropping and rejoining again and again never adds time to a squeeze', t => {
  const { room, bac, p, until } = live(t);
  until(() => bac.step === 'squeeze');
  let last = room.view(p).turnMsLeft!;
  let ms = 0;
  while (bac.up.player === 0 && ms < 60_000) {
    room.setConnected(p, false);
    assert.ok(room.view(p).turnMsLeft! <= last, 'the clock only goes down');
    room.setConnected(p, true);
    t.mock.timers.tick(500);
    ms += 500;
    last = room.view(p).turnMsLeft ?? 0;
  }
  assert.ok(ms <= 10_000, `held for ${ms}ms`);
  until(() => bac.step === 'done');
  assert.equal(room.players.reduce((s, x) => s + x.chips, 0), 30_000);
});

test('room: dropping with 3 seconds left leaves 3 seconds, not 10', t => {
  const { room, bac, p, until } = live(t);
  until(() => bac.step === 'squeeze');
  t.mock.timers.tick(room.view(p).turnMsLeft! - 3_000);
  room.setConnected(p, false);
  assert.equal(room.view(p).turnMsLeft, 3_000);
  t.mock.timers.tick(3_000);
  assert.equal(bac.up.player, 1);
});

test('chemin de fer: drawing on 5, by choice or by the clock, deals a third card to squeeze', () => {
  for (const clock of [false, true]) {
    const t = rig({ variant: 'chemmy' });
    t.round.add('a', 'player', 200);
    stack(t.round, ['2h', 'Kd', '3c', '7s', '4h']); // Player 5 v Banker 7
    for (const id of ['a', 'b', 'c']) t.round.lockIn(id);
    t.play();
    assert.equal(t.round.step, 'draw');
    assert.equal(t.round.player.length, 2, 'no third card before the call');
    if (clock) t.fireTimer(); else t.round.decide('a', true);
    t.run();
    assert.deepEqual([t.round.step, t.round.focus!.i, t.round.turn()], ['squeeze', 2, 'a']);
    assert.equal(t.round.view('b').playerTotal, 5, 'still 5 until the card opens');
    t.round.openHand('a');
    assert.equal(t.round.view('b').playerTotal, 9);
    t.run();
    assert.equal(t.round.step, 'done');
    netsZero(t);
  }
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
  for (let i = 0; i < 4; i++) { t.run(); if (r1.step === 'squeeze') r1.openHand('a'); }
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
  for (let i = 0; i < 40 && room.house!.kind === 'baccarat' && (room.house as BaccaratRound).step !== 'done'; i++) room.runTimer();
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
  for (let i = 0; i < 40 && (bac.step as string) !== 'done'; i++) room.runTimer();
  assert.equal(bac.step as string, 'done');
  assert.equal(a.chips + b.chips + c.chips, 30_000);
  room.dispose();
});
