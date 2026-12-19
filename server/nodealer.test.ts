import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_ID } from '../shared/types';
import type { BankChoice, HouseGameId } from '../shared/types';
import type { BaccaratRound } from './baccarat';
import type { CrapsRound } from './craps';
import { netsToSettle, settleUp } from './settle';
import { GameError } from './table';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped
import { landDice } from './testDice';

const GAMES: HouseGameId[] = ['blackjack', 'baccarat', 'craps'];
const LIMITS = { min: 10, max: 500 };
type Cfg = { min: number; max: number; rules?: unknown } & BankChoice;

function party(n = 3, chips = 1000) {
  const room = new Room('NODE', chips, 20, () => {});
  const ps = Array.from({ length: n }, (_, i) => room.addPlayer(`P${i}`));
  room.start(ps[0].id);
  return { room, ps, r: room as any };
}
function pick(room: Room, game: HouseGameId, cfg: Cfg = { ...LIMITS, noDealer: true }, by = room.chooserId!) {
  const at = GAMES.indexOf(game);
  const args = GAMES.map((_, i) => (i === at ? cfg : undefined)) as any[];
  room.choose(by, game, undefined, undefined, args[0], args[1], args[2]);
}
/** Make `id` the picker (the deal starts with a random player). */
const deal = (room: Room, id: string) => { room.chooserId = id; };
const step = (room: Room) => (room.bj ?? room.house)?.step;
/** Nobody acts: the timers play the round out (auto-stand, auto-open, auto-roll). */
function playOut(room: Room) {
  for (let i = 0; i < 400 && step(room) !== 'done'; i++) room.runTimer();
  assert.equal(step(room), 'done', 'the round finished');
}
const chips = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);
/** Players' nets for the night plus the house: always zero, to the cent. */
function conserved(room: Room) {
  const nets = room.players.reduce((t, p) => t + room.stats.net(p.id, p.chips), 0);
  assert.equal(nets + room.stats.houseNet(), 0, 'players plus the house');
}
function randomBet(room: Room, id: string) {
  const p = room.player(id)!;
  const n = Math.min(p.chips, 10 + Math.floor(Math.random() * 47));
  if (n < 10) return;
  try {
    if (room.bj) room.bjBet(id, n, Math.random() < 0.5 && n >= 10 && p.chips >= n + 10 ? { pp: 10 } : undefined);
    else if (room.house!.kind === 'baccarat') room.bacAdd(id, (['player', 'banker', 'tie', 'small', 'ppair'] as const)[Math.floor(Math.random() * 5)], n);
    else room.crapsBet(id, ['pass', 'dontpass', 'field', 'horn', 'place6'][Math.floor(Math.random() * 5)], n);
  } catch { /* not open right now */ }
}

for (const game of GAMES) {
  test(`no dealer ${game}: 150 rounds keep players plus the house exact to the cent`, () => {
    const { room, r } = party(4, 10_000);
    const rules = game === 'blackjack' ? { sides: { pp: true }, surrender: true } : { variant: 'super6', sides: { pairs: true, bigsmall: true } };
    for (let i = 0; i < 150; i++) {
      for (const p of room.players) if (p.chips === 0) room.rebuy(p.id);
      pick(room, game, { ...LIMITS, rules, noDealer: true });
      const before = chips(room);
      const houseBefore = room.stats.houseNet();
      const order = room.bj ? room.bj.players.map(y => y.id) : room.house!.seats.map(y => y.id);
      for (const id of order) randomBet(room, id);
      playOut(room);
      assert.equal(chips(room) - before, houseBefore - room.stats.houseNet(), `round ${i}: what players gained the house lost`);
      conserved(room);
      r.nextHand();
      assert.equal(room.phase, 'choosing');
    }
    room.dispose();
  });

  test(`no dealer ${game}: the picker plays, and the house is never a player`, () => {
    const { room, ps, r } = party(3);
    const picker = ps[0];
    deal(room, picker.id);
    pick(room, game);
    const seats = room.bj ? room.bj.players : room.house!.seats;
    assert.deepEqual(new Set(seats.map(y => y.id)), new Set(ps.map(p => p.id)), 'everyone plays, the picker included');
    assert.equal(seats[seats.length - 1].id, picker.id, 'the picker acts last');
    if (game === 'blackjack') { room.bjBet(picker.id, 20); assert.equal(room.bj!.players.find(y => y.id === picker.id)!.bet, 20); }
    else if (game === 'baccarat') room.bacAdd(picker.id, 'player', 20);
    else { room.crapsBet(picker.id, 'pass', 20); room.crapsBet(picker.id, 'field', 20); }
    assert.equal(picker.chips, game === 'craps' ? 960 : 980, 'the bet leaves the stack, nothing else does');
    playOut(room);
    const v = room.view(ps[1].id);
    assert.equal((v.bj ?? v.bac ?? v.craps)!.bankerId, HOUSE_ID);
    assert.equal(v.seats.some(x => x.id === HOUSE_ID), false);
    assert.notEqual(v.toAct, HOUSE_ID);
    assert.equal(v.chat.some(m => m.from === HOUSE_ID), false);
    assert.equal(room.stats.players.has(HOUSE_ID), false, 'no stats for the house');
    assert.equal(room.lastResult!.winners.some(w => w.id === HOUSE_ID), false);
    assert.equal(room.lastResult!.big.includes(HOUSE_ID), false);
    assert.equal(Object.values(room.lastResult!.nets).reduce((t, n) => t + n, 0), 0, 'nets with the house cancel');
    r.nextHand();
    assert.equal(room.phase, 'choosing', 'the deal moves on');
    room.dispose();
  });

  test(`no dealer ${game}: one player with enough chips is enough`, () => {
    const { room, ps } = party(2);
    ps[1].chips = 5;
    deal(room, ps[0].id);
    assert.throws(() => pick(room, game, { ...LIMITS, noDealer: false }), /Nobody else has enough chips/);
    pick(room, game);
    const seats = room.bj ? room.bj.players : room.house!.seats;
    assert.deepEqual(seats.map(y => y.id), [ps[0].id]);
    randomBet(room, ps[0].id);
    playOut(room);
    room.dispose();
  });

  test(`no dealer ${game}: the choice is remembered with the limits, and Keep / Change can switch it`, () => {
    const { room, ps } = party(3);
    room.confirmLimits = true;
    pick(room, game);
    assert.equal(room.view(ps[0].id).limits.house[game]!.noDealer, true);
    const next = (bank?: BankChoice) => {
      playOut(room);
      (room as any).nextHand();
      for (const p of room.players) p.chips = 1000;
      room.choose(room.chooserId!, game);
      const c = room.view(ps[0].id).confirm!;
      room.limits(room.chooserId!, !bank, bank ? { min: 10, max: 500, ...bank } : undefined);
      return c;
    };
    const bankId = () => (room.bj ?? room.house)!.bankerId;
    assert.equal(next().noDealer, true, 'the Keep step says who the bank is');
    assert.equal(bankId(), HOUSE_ID, 'Keep keeps no dealer');
    assert.equal(next({ noDealer: false }).noDealer, true);
    assert.equal(bankId(), room.chooserId, 'switched back to a player bank');
    assert.equal(next().noDealer, false, 'and that is remembered too');
    assert.equal(bankId(), room.chooserId);
    room.dispose();
  });

  test(`no dealer ${game}: bad input is refused and changes nothing`, () => {
    const { room, ps } = party(3);
    const bad: any[] = [
      { noDealer: 'yes' }, { noDealer: 1 }, { noDealer: null }, { botHouse: 'x' }, { noDealer: true, botHouse: true },
      { noDealer: true, min: 0 }, { noDealer: true, min: 20, max: 10 }, { noDealer: true, max: Infinity }, { noDealer: true, max: 1e12 }, { noDealer: true, min: 'abc' },
      { noDealer: true, min: 400 * 10, max: 500 * 10 },
    ];
    for (const b of bad) {
      assert.throws(() => pick(room, game, { ...LIMITS, ...b }), GameError, JSON.stringify(b));
      assert.equal(room.phase, 'choosing');
      assert.equal(room.houseLimits[game], undefined);
    }
    assert.deepEqual(ps.map(p => p.chips), [1000, 1000, 1000]);
    // A bot bank is still practice only: a party ignores it.
    pick(room, game, { ...LIMITS, botHouse: true });
    assert.equal((room.bj ?? room.house)!.bankerId, room.chooserId);
    room.dispose();
  });
}

test('no dealer: the house pays in full however big the win (blackjack, baccarat, craps)', () => {
  const { room, ps, r } = party(2, 1000);
  for (const p of ps) p.chips = 500_000;
  for (const p of ps) room.stats.rebuy(p.id, 499_000);
  const me = ps[0];
  const big = { min: 10, max: 100_000, noDealer: true };
  deal(room, me.id);
  pick(room, 'blackjack', { ...big, rules: { sides: { pp: true } } });
  // Seat order: P1 (sits out), then me. A suited pair of nines: Perfect Pairs 25 to 1.
  room.bj!.deck = ['8c', 'Tc', '9s', 'Th', '9s'];
  room.bjBet(ps[1].id, 0);
  room.bjBet(me.id, 100_000, { pp: 100_000 });
  playOut(room);
  // 18 loses to 20, the pair pays 25 to 1.
  assert.equal(me.chips, 500_000 - 100_000 + 2_500_000);
  assert.equal(room.bj!.bankNet, -2_400_000);
  conserved(room);

  r.nextHand(); deal(room, me.id);
  pick(room, 'baccarat', big);
  const bac = room.house as BaccaratRound;
  bac.deck = ['9c', '9d', 'Kc', 'Kd']; // popped from the end: 9 to 9, a tie
  room.bacAdd(me.id, 'tie', 100_000);
  for (const p of ps) room.bacDone(p.id);
  const before = me.chips;
  playOut(room);
  assert.equal(me.chips - before, 900_000, 'tie pays 8 to 1 and the stake comes back');
  conserved(room);

  r.nextHand(); deal(room, me.id);
  pick(room, 'craps', big);
  const c = room.house as CrapsRound;
  c.rig = [[5, 6]];
  room.crapsBet(me.id, 'yo', 100_000);
  const was = me.chips;
  room.crapsRoll(c.shooterId);
  landDice(room);
  assert.equal(me.chips - was, 1_600_000, 'yo pays 15 to 1');
  conserved(room);
  room.dispose();
});

test('no dealer: +30s goes to the house, even when nobody bets', () => {
  const { room, ps } = party(2);
  deal(room, ps[0].id);
  pick(room, 'blackjack');
  room.extend(ps[1].id);
  assert.equal(ps[1].chips, 990);
  assert.equal(room.stats.houseNet(), 10);
  for (const y of room.bj!.players) room.bjBet(y.id, 0);
  playOut(room);
  assert.equal(room.stats.houseNet(), 10);
  conserved(room);
  (room as any).nextHand(); deal(room, ps[0].id);
  pick(room, 'craps');
  const c = room.house as CrapsRound;
  room.extend(c.shooterId);
  c.rig = [[3, 4]];
  room.crapsBet(ps[0].id, 'pass', 100);
  room.crapsRoll(c.shooterId);
  landDice(room);
  assert.equal(room.stats.houseNet(), 20 - 100, 'the fee is counted once');
  assert.equal(Object.values(room.lastResult!.nets).reduce((t, n) => t + n, 0), 0);
  conserved(room);
  room.dispose();
});

test('no dealer craps: the picker or the shooter can stop it, nobody else', () => {
  const { room, ps } = party(4);
  deal(room, ps[0].id);
  pick(room, 'craps');
  const c = room.house as CrapsRound;
  assert.equal(c.shooterId, ps[1].id);
  assert.deepEqual(new Set(room.view(ps[2].id).craps!.stopIds), new Set([ps[0].id, ps[1].id]));
  room.crapsBet(ps[2].id, 'pass', 50);
  assert.throws(() => room.crapsStop(ps[2].id), /whoever picked the game or the shooter/);
  room.crapsStop(ps[0].id);
  assert.deepEqual(ps.map(p => p.chips), [1000, 1000, 1000, 1000]);
  conserved(room);
  room.dispose();
});

test('craps: the dice land one at a time and neither value is sent early', () => {
  const { room, ps } = party(2);
  deal(room, ps[0].id);
  pick(room, 'craps');
  const c = room.house as CrapsRound;
  const r = room as any;
  const waits: number[] = [];
  const schedule = r.schedule.bind(room);
  r.schedule = (ms: number, fn: () => void) => { waits.push(ms); schedule(ms, fn); };
  const seen = () => { const v = room.view(ps[0].id).craps!; return [v.firstDie, v.dice, v.history.length, v.lastWins.length]; };
  const rollOnce = (d: [number, number], past: number) => {
    c.rig = [d];
    waits.length = 0;
    room.crapsRoll(c.shooterId);
    assert.deepEqual(seen(), [null, null, past, 0], 'both tumbling');
    room.runTimer();
    assert.deepEqual(seen(), [d[0], null, past, 0], 'only the first is down');
    assert.equal(JSON.stringify(room.view(ps[0].id).events).includes(`${d[0]}-${d[1]}`), false);
    assert.throws(() => room.crapsBet(ps[0].id, 'field', 10), /land/);
    const second = waits[1];
    room.runTimer();
    assert.deepEqual(room.view(ps[0].id).craps!.dice, d);
    assert.equal(room.view(ps[0].id).craps!.firstDie, null);
    return second;
  };
  const comeOut = rollOnce([4, 2], 0);
  const onPoint = rollOnce([1, 2], 1);
  assert.ok(onPoint > comeOut, 'the second die takes longest with a point on');
  room.dispose();
});

test('no dealer: secret bets are paid by players, never the house', () => {
  const { room, ps } = party(3);
  room.secretBets = { on: true, amount: 100 };
  room.secrets.force(['bac_tie']);
  deal(room, ps[0].id);
  pick(room, 'baccarat');
  (room.house as BaccaratRound).deck = ['9c', '9d', 'Kc', 'Kd'];
  room.bacAdd(ps[0].id, 'tie', 10);
  for (const p of ps) room.bacDone(p.id);
  playOut(room);
  assert.equal(ps[0].chips, 1000 + 80 + 200);
  assert.deepEqual([ps[1].chips, ps[2].chips], [900, 900]);
  assert.equal(room.stats.houseNet(), -80, 'only the tie came from the house');
  conserved(room);
  room.endNight(ps[0].id);
  const s = room.summary!;
  assert.deepEqual(s.house, { net: -80 });
  // The 0.80 from the house stays out of the transfers; the secret bet is between players.
  assert.deepEqual(s.transfers.map(t => [t.toName, t.amount]), [['P0', 100], ['P0', 100]]);
  room.dispose();
});

test('netsToSettle: leaves exactly what players owe each other, always zero-sum', () => {
  // A beat B for 500 at poker; then A lost 300 and C won 200 against the house.
  const out = netsToSettle({ a: 200, b: -500, c: 200 }, { a: -300, c: 200 });
  assert.deepEqual(out, { a: 500, b: -500, c: 0 });
  assert.deepEqual(settleUp(out), [{ from: 'b', to: 'a', amount: 500 }]);
  assert.deepEqual(netsToSettle({ a: 5, b: -5 }, {}), { a: 5, b: -5 }, 'no house: nothing changes');
});

test('end night: the house has its own line, standings plus the house are zero, a leaver and a rebuy included', () => {
  const { room, ps, r } = party(4);
  // A poker hand between players.
  room.choose(room.chooserId!, 'holdem');
  while (room.phase === 'playing' && room.hand?.toAct) room.act(room.hand.toAct, 'fold');
  r.nextHand();
  const pokerNets = new Map(ps.map(p => [p.id, room.stats.net(p.id, p.chips)]));
  // Everyone against the house at craps.
  deal(room, ps[0].id);
  pick(room, 'craps', { min: 10, max: 2000, noDealer: true }); // above anyone's stack after the blinds
  const c = room.house as CrapsRound;
  c.rig = [[5, 6]];
  room.crapsBet(ps[0].id, 'pass', 333);
  room.crapsBet(ps[1].id, 'any7', ps[1].chips);
  room.crapsBet(ps[2].id, 'yo', 11);
  room.crapsRoll(c.shooterId);
  landDice(room);
  room.leave(ps[2].id);
  r.nextHand();
  room.rebuy(ps[1].id);
  room.endNight(ps[0].id);
  const s = room.summary!;
  assert.equal(s.ranking.length, 4, 'the house is not in the ranking');
  assert.equal(s.ranking.reduce((t, x) => t + x.net, 0) + s.house!.net, 0);
  assert.equal(s.ranking.reduce((t, x) => t + x.vsHouse, 0) + s.house!.net, 0);
  assert.equal(s.ranking.find(x => x.id === ps[2].id)!.vsHouse, 165);
  assert.equal(s.awards.mostHands!.id === HOUSE_ID, false);
  // The transfers square the poker hand and nothing else.
  const bal = new Map(pokerNets);
  for (const t of s.transfers) { bal.set(t.from, bal.get(t.from)! + t.amount); bal.set(t.to, bal.get(t.to)! - t.amount); }
  assert.ok([...bal.values()].every(v => v === 0), 'players are even with each other');
  room.playAgain(ps[0].id);
  assert.equal(room.stats.houseNet(), 0);
  assert.equal(room.stats.houseBanked, false);
  room.dispose();
});

test('end night: no house line when every game had a dealer', () => {
  const { room, ps } = party(3);
  pick(room, 'craps', { ...LIMITS });
  const c = room.house as CrapsRound;
  c.rig = [[3, 4]];
  room.crapsBet(c.shooterId, 'pass', 100);
  room.crapsRoll(c.shooterId);
  landDice(room);
  room.endNight(ps[0].id);
  assert.equal(room.summary!.house, null);
  assert.equal(room.summary!.transfers.length, 1);
  room.dispose();
});

test('no dealer: leaving mid-round keeps the books straight, and a mid-round End night waits for it', () => {
  for (const game of GAMES) {
    const { room, ps, r } = party(3);
    deal(room, ps[1].id);
    pick(room, game);
    // Fixed, legal bets: random ones can all be refused, and then there is no house line to check.
    for (const p of ps) {
      if (game === 'blackjack') room.bjBet(p.id, 20);
      else if (game === 'baccarat') room.bacAdd(p.id, 'player', 20);
      else room.crapsBet(p.id, 'pass', 20);
    }
    assert.equal(step(room) === 'done', false, 'the round is still going');
    room.leave(ps[1].id);
    room.endNight(ps[0].id);
    playOut(room);
    r.runTimer();
    if (room.phase !== 'night_over') room.endNight(ps[0].id);
    const s = room.summary!;
    assert.equal(s.ranking.reduce((t, x) => t + x.net, 0) + s.house!.net, 0, game);
    assert.deepEqual(s.transfers, [], 'players owe each other nothing');
    room.dispose();
  }
});

test("no dealer blackjack: nobody peels the bank's cards, they turn on the timer, and results still land", () => {
  const { room, ps } = party(3);
  for (const p of ps) p.connected = true;
  deal(room, ps[0].id);
  pick(room, 'blackjack');
  for (const y of room.bj!.players) room.bjBet(y.id, 50);
  let bankTurns = 0;
  let settling = 0;
  for (let i = 0; i < 400 && step(room) !== 'done'; i++) {
    const bj = room.bj!;
    const t = bj.turn;
    if (bj.step === 'settle') settling++;
    if (t && !t.hand) {
      bankTurns++;
      assert.equal(t.by, null);
      if (!t.turning) {
        // Not even the picker can turn it or see it early.
        assert.throws(() => room.bjTurnCard(ps[0].id, t.n), /not your card/);
        for (const p of ps) {
          const v = room.view(p.id).bj!;
          assert.equal(v.turn!.id, HOUSE_ID);
          assert.equal(v.turn!.card, undefined);
        }
      }
    }
    room.runTimer();
  }
  assert.equal(step(room), 'done');
  assert.ok(bankTurns > 0, 'the bank turned its cards');
  assert.ok(settling > 0, 'results landed in turn');
  assert.equal(room.bj!.bankNet, room.stats.houseNet());
  assert.equal(room.lastResult!.nets[HOUSE_ID], room.bj!.bankNet);
  conserved(room);
  room.dispose();
});
