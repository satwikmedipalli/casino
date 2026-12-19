// Poker pacing with real timers (mocked clock): nothing here skips the dealing pauses.
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './table';
import type { Card, GameId, TableView } from '../shared/types';

function frozen(t: TestContext) { t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 }); }

function table(stacks: number[], game: GameId, before?: (room: Room) => void) {
  const room = new Room('PACE', 1000, 20, () => {});
  const ps = stacks.map((c, i) => { const p = room.addPlayer(`P${i}`); p.chips = c; return p; });
  room.start(ps[0].id);
  before?.(room);
  const total = stacks.reduce((a, b) => a + b, 0);
  room.choose(room.chooserId!, game, game === 'triple9_custom' ? 300 : undefined);
  return { room, ps, total, r: room as any };
}
const chips = (room: Room) => room.players.reduce((n, p) => n + p.chips, 0);
/** Stacks plus everything in the pot while a hand is on. */
const inPlay = (room: Room) => chips(room) + (room.phase === 'playing' ? [...room.hand!.hp.values()].reduce((n, x) => n + x.total + x.fee, 0) : 0);
const cardsIn = (v: TableView) => new Set([...JSON.stringify(v).matchAll(/"([2-9TJQKA][shdc])"/g)].map(m => m[1]));
const seatCards = (room: Room, viewer: string, id: string) => room.view(viewer).seats.find(s => s.id === id)!.cards;

/** No view may hold a card from the deck, a face-down board card, or someone else's hidden hand. */
function assertNoLeak(room: Room, where: string) {
  const h = room.hand;
  if (!h) return;
  for (const p of room.players) {
    const seen = cardsIn(room.view(p.id));
    const last = new Set((room.lastResult?.winners ?? []).flatMap(w => w.cards ?? [])); // tabled last hand, other deck
    const hidden: Card[] = [...h.deck, ...h.coming.map(c => c.card)];
    for (const x of h.hp.values()) {
      if (x.shown) continue;
      hidden.push(...(x.id !== p.id ? x.hole : h.dealing?.kind === 'hole' ? x.hole.slice(x.dealt) : []));
    }
    for (const c of hidden) assert.ok(!seen.has(c) || last.has(c), `${where}: ${p.name} can see ${c}`);
  }
}
/** Step the clock until `done`, checking every view and the chip total along the way. */
function run(t: TestContext, room: Room, total: number, done: () => boolean, max = 60_000) {
  let ms = 0;
  for (; !done() && ms < max; ms += 100) { t.mock.timers.tick(100); assertNoLeak(room, `${room.hand?.street} +${ms}`); assert.equal(inPlay(room), total, 'chips conserved'); }
  assert.ok(done(), `stuck after ${max}ms (${room.hand?.street}, ${JSON.stringify(room.hand?.dealing)})`);
  return ms;
}
const ready = (room: Room) => () => room.phase !== 'playing' || !!room.hand!.toAct || !!room.hand!.pending;

test('hole cards go round one at a time from the dealer\'s left; nobody can act until they are all out', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'holdem');
  const h = room.hand!;
  const d = h.order.indexOf(room.dealerId!);
  const around = [1, 2, 3].map(k => h.order[(d + k) % 3]);
  const counts = () => around.map(id => seatCards(room, ps[0].id, id).length);
  assert.deepEqual(counts(), [0, 0, 0]);
  assert.deepEqual(room.view(ps[0].id).dealing, { kind: 'hole', cards: 2 });
  assert.equal(room.view(ps[0].id).turnMsLeft, null, 'no clock while dealing');
  for (const want of [[1, 0, 0], [1, 1, 0], [1, 1, 1], [2, 1, 1], [2, 2, 1], [2, 2, 2]]) {
    assert.throws(() => room.act(around[0], 'call'), /not your turn/);
    assert.throws(() => room.extend(around[0]), /No clock/);
    t.mock.timers.tick(900);
    assert.deepEqual(counts(), want);
    assertNoLeak(room, 'deal');
  }
  assert.equal(h.toAct, null);
  t.mock.timers.tick(900);
  assert.ok(h.toAct);
  assert.equal(room.view(ps[0].id).dealing, null);
  assert.equal(room.view(ps[0].id).turnMsLeft, 30_000, 'a full clock once dealing is over');
  assert.equal(inPlay(room), total);
  room.dispose();
});

test('the whole hole-card deal stays around 10 seconds, even with a full table', t => {
  frozen(t);
  for (const [game, n] of [['holdem', 9], ['omaha6', 7], ['triple9', 8], ['high_low', 9]] as const) {
    const { room, total } = table(Array(n).fill(1000), game);
    let ms = 0;
    for (; !ready(room)(); ms += 1) t.mock.timers.tick(1);
    assert.equal(inPlay(room), total);
    assert.ok(ms >= 5_000 && ms <= 10_500, `${game} with ${n}: ${ms}ms`);
    room.dispose();
  }
});

/** Plays calls until `street` is being dealt. */
function toStreet(t: TestContext, room: Room, total: number, street: string) {
  for (let i = 0; i < 40 && room.hand!.street !== street; i++) {
    run(t, room, total, ready(room));
    room.act(room.hand!.toAct!, 'call');
  }
  assert.equal(room.hand!.street, street);
}

test('the flop comes one card at a time; the turn is slower and the river slowest', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000], 'holdem');
  const view = () => room.view(ps[0].id);
  const time: Record<string, number> = {};
  for (const [street, from, to] of [['flop', 0, 3], ['turn', 3, 4], ['river', 4, 5]] as const) {
    toStreet(t, room, total, street);
    const seen = [view().board.length];
    const d = view().dealing;
    assert.ok(d?.kind === 'board' && d.down === 0, 'a card sits face down first');
    assert.deepEqual(room.events, []);
    assert.throws(() => room.act(ps[0].id, 'check'), /not your turn/);
    time[street] = run(t, room, total, () => { const n = view().board.length; if (n !== seen.at(-1)) seen.push(n); return ready(room)(); });
    assert.deepEqual(seen, Array.from({ length: to - from + 1 }, (_, i) => from + i));
  }
  const perFlopCard = time.flop / 3;
  assert.ok(perFlopCard < time.turn && time.turn < time.river, JSON.stringify(time));
  room.dispose();
});

test('the pause never depends on the cards: same streets, same timings, any deck', t => {
  frozen(t);
  const runs = ['As Ks Qs Js Ts', '2c 7d 9h 4s Jc'].map(board => {
    const { room, total } = table([1000, 1000], 'holdem');
    const b = board.split(' ');
    // Fixed hands that share no card with either board, so the leak check compares like with like.
    room.players.forEach((p, i) => { room.hand!.hp.get(p.id)!.hole = i ? ['8c', '8d'] : ['6c', '6d']; });
    room.hand!.deck = ['3c', b[0], b[1], b[2], '3d', b[3], '3h', b[4]].reverse();
    const out: number[] = [];
    for (const street of ['flop', 'turn', 'river']) { toStreet(t, room, total, street); out.push(run(t, room, total, ready(room))); }
    room.dispose();
    return out;
  });
  assert.deepEqual(runs[0], runs[1]);
});

test('two boards: cards alternate between the boards', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000], 'double_board');
  toStreet(t, room, total, 'flop');
  const seen: string[] = [];
  run(t, room, total, () => { const v = room.view(ps[1].id); const k = `${v.board.length}-${v.board2.length}`; if (k !== seen.at(-1)) seen.push(k); return ready(room)(); });
  assert.deepEqual(seen, ['0-0', '1-0', '1-1', '2-1', '2-2', '3-2', '3-3']);
  room.dispose();
});

test('all in: hands are tabled one by one, then the slowest board; the result waits for the end', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'holdem');
  run(t, room, total, ready(room));
  while (room.hand!.toAct) room.act(room.hand!.toAct, 'allin');
  const shown = () => room.view(ps[0].id).seats.filter(s => s.shown).length;
  assert.equal(shown(), 0);
  const ups = [0];
  run(t, room, total, () => { if (shown() !== ups.at(-1)) ups.push(shown()); return shown() === 3; });
  assert.deepEqual(ups, [0, 1, 2, 3]);
  assert.equal(room.hand!.board.length, 0, 'no board card before the last hand is up');
  const at: number[] = [];
  let ms = 0;
  run(t, room, total, () => {
    ms += 100;
    if (room.hand!.board.length > at.length) at.push(ms);
    if (room.phase === 'playing') assert.equal(room.lastResult, null);
    return room.phase === 'showdown';
  });
  assert.equal(at.length, 5);
  assert.ok(at[3] - at[2] >= 4_000 && at[4] - at[3] >= 5_000, `turn and river run slow: ${at}`);
  assert.equal(chips(room), total);
  room.dispose();
});

test('showdown: one hand at a time, and nothing gives the winner away before the last one', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'holdem');
  const h = room.hand!;
  toStreet(t, room, total, 'river');
  run(t, room, total, ready(room));
  while (room.phase === 'playing' && h.street === 'river') room.act(h.toAct!, 'check');
  const before = ps.map(p => p.chips);
  const chat = room.chat.length, log = room.log.length;
  const ups = [0];
  run(t, room, total, () => {
    const v = room.view(ps[0].id);
    const up = v.seats.filter(s => s.shown).length;
    if (up !== ups.at(-1)) ups.push(up);
    if (room.phase !== 'playing') return true;
    assert.equal(v.lastResult, null);
    assert.deepEqual(v.winners, []);
    assert.deepEqual(v.seats.map(s => s.chips), before);
    assert.ok(v.seats.every(s => s.won === undefined && (s.shown || !s.handName)), 'no names for hidden hands');
    assert.equal(room.chat.length, chat);
    assert.equal(room.log.length, log);
    assert.equal(v.canShow, false);
    return false;
  });
  assert.deepEqual(ups, [0, 1, 2, 3]);
  assert.ok(room.lastResult!.winners.length >= 1);
  assert.equal(chips(room), total);
  assert.throws(() => room.showCards(ps[0].id), /right after a round/, 'already face up');
  room.dispose();
});

test('show cards: your own, after the round, and only if you choose to', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'holdem');
  const h = room.hand!;
  run(t, room, total, ready(room));
  assert.throws(() => room.showCards(ps[0].id), /right after a round/, 'not during the hand');
  const [folder, quiet] = [h.toAct!, h.sbId === h.toAct ? h.bbId : h.sbId];
  room.act(h.toAct!, 'fold');
  assert.throws(() => room.showCards(folder), /right after a round/, 'not while others still play');
  room.act(h.toAct!, 'fold');
  assert.equal(room.phase, 'showdown');
  const winner = h.winners[0].id;
  for (const p of ps) assert.equal(room.view(p.id).canShow, true);
  assertNoLeak(room, 'fold win');

  room.showCards(winner);
  room.showCards(folder);
  assert.throws(() => room.showCards(folder), /right after a round/);
  for (const p of ps) {
    assert.deepEqual(seatCards(room, p.id, winner), h.hp.get(winner)!.hole);
    assert.deepEqual(seatCards(room, p.id, folder), h.hp.get(folder)!.hole);
  }
  for (const id of [winner, folder]) if (id !== quiet) assert.ok(seatCards(room, id, quiet).every(c => c === null), 'the third player kept theirs');
  assertNoLeak(room, 'after showing');

  const late = room.addPlayer('Late');
  assert.equal(room.view(late.id).canShow, false);
  assert.throws(() => room.showCards(late.id), /right after a round/, 'not dealt in');

  t.mock.timers.tick(7_900);
  assert.equal(room.phase, 'showdown', 'about 8 seconds to decide');
  t.mock.timers.tick(200);
  assert.equal(room.phase, 'choosing');
  assert.throws(() => room.showCards(quiet), /right after a round/);
  room.choose(room.chooserId!, 'holdem');
  assert.ok(room.view(ps[0].id).seats.every(s => !s.shown), 'hidden again next hand');
  room.dispose();
});

test('after a showdown, a player who folded earlier can still show', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'holdem');
  run(t, room, total, ready(room));
  const folder = room.hand!.toAct!;
  room.act(folder, 'fold');
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) { run(t, room, total, ready(room)); if (room.phase === 'playing') room.act(room.hand!.toAct!, 'call'); }
  assert.equal(room.phase, 'showdown');
  const other = ps.find(p => p.id !== folder)!.id;
  assert.deepEqual(seatCards(room, other, folder), []);
  room.showCards(folder);
  assert.equal(seatCards(room, other, folder).filter(Boolean).length, 2);
  room.dispose();
});

test('leaving, disconnecting and End night mid-deal: the hand goes on and chips are safe', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000, 1000], 'omaha5');
  t.mock.timers.tick(1_500);
  const host = room.hostId;
  room.endNight(host);
  assert.equal(room.phase, 'playing', 'stakes are in: finish the hand first');
  const [a, b] = ps.filter(p => p.id !== host);
  room.setConnected(b.id, false);
  room.leave(a.id);
  assert.equal(room.hand!.dealing?.kind, 'hole', 'still dealing to the others');
  const before = room.hand!.hp.get(a.id)!.dealt;
  run(t, room, total, ready(room));
  assert.equal(room.hand!.hp.get(a.id)!.dealt, before, 'no more cards for someone who left');
  assert.equal(room.hand!.pending?.kind, 'drop');
  run(t, room, total, () => room.phase === 'showdown', 400_000); // clocks run out all the way
  t.mock.timers.tick(8_100);
  assert.equal(room.phase as string, 'night_over');
  assert.equal(room.summary!.ranking.reduce((n, x) => n + x.net, 0), 0);
  room.dispose();
});

test('everyone else leaves mid-deal: the last player wins the blinds and undealt cards stay hidden', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000], 'omaha6');
  t.mock.timers.tick(2_000);
  const stay = ps[0].id;
  const had = seatCards(room, stay, stay).length;
  room.leave(ps[1].id);
  assert.equal(room.phase, 'showdown');
  assert.equal(chips(room), total);
  assert.equal(seatCards(room, stay, stay).length, had);
  assert.equal(room.view(stay).dealing, null);
  assertNoLeak(room, 'left mid-deal');
  t.mock.timers.tick(60_000);
  assert.equal(room.phase, 'lobby', 'one player left: waiting for more');
  room.dispose();
});

test('leaving while a board card is face down, or during the showdown reveal, never sticks or loses chips', t => {
  frozen(t);
  const a = table([1000, 1000], 'holdem');
  toStreet(t, a.room, a.total, 'turn');
  a.room.leave(a.ps[1].id);
  assert.equal(a.room.phase, 'showdown');
  assert.equal(a.room.view(a.ps[0].id).board.length, 3, 'the face-down card is never turned');
  assertNoLeak(a.room, 'left on the turn');
  assert.equal(chips(a.room), a.total);
  a.room.dispose();

  const { room, ps, total } = table([1000, 1000], 'holdem');
  const h = room.hand!;
  h.hp.get(ps[0].id)!.hole = ['2c', '7d'];
  h.hp.get(ps[1].id)!.hole = ['As', 'Ad'];
  h.deck = ['3c', 'Ah', 'Kc', '9s', '3d', '4h', '3h', 'Jd'].reverse();
  toStreet(t, room, total, 'river');
  run(t, room, total, ready(room));
  while (h.street === 'river') room.act(h.toAct!, 'check');
  room.leave(ps[1].id); // holds the winning hand
  assert.equal(h.hp.get(ps[1].id)!.folded, false, 'the hand was already decided');
  run(t, room, total, () => room.phase === 'showdown');
  assert.deepEqual(h.winners.map(w => [w.id, w.amount]), [[ps[1].id, 40]]);
  room.dispose();
});

test('split games: no rearranging mid-deal or once hands are turning over', t => {
  frozen(t);
  const { room, ps, total } = table([1000, 1000], 'double_board');
  const h = room.hand!;
  const mine = () => [...h.hp.get(ps[0].id)!.hole].reverse();
  assert.throws(() => room.arrange(ps[0].id, mine()), /still being dealt/);
  run(t, room, total, ready(room));
  room.arrange(ps[0].id, mine());
  toStreet(t, room, total, 'river');
  run(t, room, total, ready(room));
  while (h.street === 'river') room.act(h.toAct!, 'check');
  assert.throws(() => room.arrange(ps[0].id, mine()), /Too late/);
  room.dispose();
});

test('every variant, paced from deal to result: no leaks at any moment, chips conserved', t => {
  frozen(t);
  const games = ['holdem', 'irish', 'three_card', 'ak47', 'omaha5', 'omaha6', 'triple9', 'triple9_custom', 'double_board', 'high_low'] as const;
  for (const game of games) for (const allin of [false, true]) {
    const { room, total } = table([1000, 600, 300], game);
    for (let i = 0; i < 60 && room.phase === 'playing'; i++) {
      run(t, room, total, ready(room));
      const h = room.hand!;
      if (room.phase !== 'playing') break;
      if (h.pending) for (const x of h.hp.values()) {
        if (x.folded || x.ready) continue;
        if (h.pending?.kind === 'arrange') room.arrange(x.id, [...x.hole]);
        else if (h.pending) room.discard(x.id, x.hole.slice(0, h.pending.count));
      }
      else room.act(h.toAct!, allin ? 'allin' : 'call');
    }
    assert.equal(room.phase, 'showdown', `${game} finished`);
    assertNoLeak(room, `${game} result`);
    assert.equal(chips(room), total);
    room.dispose();
  }
});

test('two boards: the last opponent leaving with the flop half out (3 cards and 2) ends the hand cleanly', t => {
  frozen(t);
  for (const game of ['double_board', 'high_low'] as const) {
    const { room, ps, total } = table([1000, 1000], game);
    toStreet(t, room, total, 'flop');
    run(t, room, total, () => room.hand!.board.length === 3);
    assert.equal(room.hand!.board2.length, 2);
    room.leave(ps[1].id);
    assert.equal(room.phase, 'showdown');
    for (const p of ps) assert.equal(room.view(p.id).board2.length, 2);
    assertNoLeak(room, game);
    assert.equal(chips(room), total);
    room.dispose();
  }
});

test('all in with choices left: no hand is turned up while anyone can still drop or rearrange', t => {
  frozen(t);
  // What an opponent could see at each moment a choice was open, and where the board was when the hands went up.
  for (const game of ['holdem', 'irish', 'three_card', 'ak47', 'omaha5', 'omaha6', 'triple9', 'double_board', 'high_low'] as const) {
    const { room, ps, total } = table([1000, 1000], game);
    const h = room.hand!;
    const split = ['triple9', 'double_board', 'high_low'].includes(game);
    let upAt = -1, swaps = 0;
    for (let i = 0; i < 3_000 && room.phase === 'playing'; i++) {
      const up = [...h.hp.values()].some(x => x.shown);
      if (up && upAt < 0) upAt = h.board.length;
      if (h.pending) {
        assert.equal(up, false, `${game}: hands up before a ${h.pending.kind} on the ${h.street}`);
        for (const x of h.hp.values()) if (h.pending && !x.ready) {
          if (h.pending.kind === 'arrange') room.arrange(x.id, [...x.hole]); else room.discard(x.id, x.hole.slice(0, h.pending.count));
        }
      } else if (h.toAct) room.act(h.toAct, 'allin');
      else {
        if (split && h.runout && h.street !== 'showdown') {
          assert.equal(up, false, `${game}: hands up while they can be rearranged`);
          room.arrange(ps[0].id, [...h.hp.get(ps[0].id)!.hole].reverse());
          swaps++;
        }
        t.mock.timers.tick(100);
        assertNoLeak(room, game);
      }
    }
    assert.equal(room.phase, 'showdown');
    assert.equal(upAt, split ? 5 : game.startsWith('omaha') ? 4 : 0, `${game}: when the hands went up`);
    if (split) assert.ok(swaps > 0, 'still allowed to rearrange');
    assert.equal(chips(room), total);
    room.dispose();
  }
});

test('too many players for the deck by the time it is dealt: Hold\'em instead, with a message', t => {
  frozen(t);
  const seats = (n: number) => {
    const room = new Room('FULL', 1000, 20, () => {});
    for (let i = 0; i < n; i++) room.addPlayer(`P${i}`);
    room.start(room.hostId);
    return room;
  };
  const check = (room: Room) => {
    assert.equal(room.phase, 'playing');
    assert.equal(room.hand!.game, 'holdem');
    assert.equal(room.hand!.hp.size, 9);
    assert.ok(room.chat.some(m => m.system && /6 Card Omaha fits at most 7 players/.test(m.text!)), 'everyone is told why');
    run(t, room, 9_000, ready(room));
    assert.ok([...room.hand!.hp.values()].every(x => x.hole.length === 2 && x.hole.every(Boolean)));
    room.dispose();
  };
  for (const answer of ['keep', 'change', 'timeout']) {
    const room = seats(7);
    room.confirmLimits = true;
    const dealer = room.chooserId!;
    room.choose(dealer, 'omaha6');
    room.addPlayer('Late'); room.addPlayer('Later'); // sat down during Keep / Change
    if (answer === 'timeout') t.mock.timers.tick(10_000); else room.limits(dealer, answer === 'keep', { bb: 20 });
    assert.equal(room.confirm, null);
    check(room);
  }
  // One game: nobody picks, so the table deals by itself.
  const room = seats(9);
  room.settings(room.hostId, { oneGame: 'omaha6' });
  t.mock.timers.tick(30_000);
  check(room);
});

test('dropping out and back in never adds time to a turn', t => {
  frozen(t);
  const flap = (room: Room, id: string, mine: () => boolean) => {
    const start = Date.now();
    for (let i = 0; i < 60 && mine(); i++) {
      const left = room.view(id).turnMsLeft!;
      room.setConnected(id, false);
      assert.ok(room.view(id).turnMsLeft! <= Math.min(left, 10_000));
      room.setConnected(id, true);
      assert.ok(room.view(id).turnMsLeft! <= Math.min(left, 10_000));
      t.mock.timers.tick(4_000);
    }
    assert.ok(!mine(), 'the clock ran out');
    assert.ok(Date.now() - start <= 12_000, `${Date.now() - start}ms`);
    room.dispose();
  };
  const poker = table([1000, 1000], 'holdem');
  run(t, poker.room, poker.total, ready(poker.room));
  const id = poker.room.hand!.toAct!;
  flap(poker.room, id, () => poker.room.hand?.toAct === id);

  const seated = () => { const room = new Room('FLAP', 100_000, 20, () => {}); const [a, b] = [room.addPlayer('A'), room.addPlayer('B')]; room.start(a.id); return { room, a, b }; };
  const limits = { min: 20, max: 200, noDealer: true };
  const bj = seated();
  bj.room.choose(bj.room.chooserId!, 'blackjack', undefined, undefined, limits);
  // A and B both hold 12 to 19, so someone always has a decision.
  for (const p of [bj.a, bj.b]) bj.room.bjBet(p.id, 20);
  const r = bj.room.bj!;
  r.deck = ['5c', '5d', '5h', '9s', '9h', '9c', '9d', '8c', '8d', '8h'];
  for (let i = 0; i < 400 && !(r.step === 'play' && r.active && !r.busy); i++) t.mock.timers.tick(100);
  const turn = r.active!;
  assert.ok(turn);
  flap(bj.room, r.players[turn.i].id, () => bj.room.bj?.active === turn && bj.room.bj.step === 'play');

  const bac = seated();
  bac.room.choose(bac.room.chooserId!, 'baccarat', undefined, undefined, undefined, { ...limits, rules: { variant: 'squeeze' } });
  bac.room.bacBet(bac.a.id, { player: 20 });
  bac.room.bacDone(bac.b.id);
  const coup = bac.room.house as import('./baccarat').BaccaratRound;
  for (let i = 0; i < 400 && coup.step !== 'squeeze'; i++) t.mock.timers.tick(100);
  const squeezing = () => coup.step === 'squeeze' && coup.focus?.by === bac.a.id;
  assert.ok(squeezing());
  const card = coup.focus!.i;
  flap(bac.room, bac.a.id, () => squeezing() && coup.focus!.i === card);
});

test('bigger poker decisions get more time: pairing 2x, drops and 4+ card betting 1.5x, the rest the turn timer', t => {
  frozen(t);
  const total = (room: Room) => room.view(room.players[0].id).turnMsTotal;
  const omaha = table([1000, 1000], 'omaha6');
  run(t, omaha.room, omaha.total, () => !!omaha.room.hand!.pending);
  assert.equal(omaha.room.hand!.pending!.kind, 'arrange');
  assert.equal(total(omaha.room), 60_000, 'fixing pairs');
  t.mock.timers.tick(59_000);
  assert.ok(omaha.room.hand!.pending, 'still yours to arrange after 59s');
  run(t, omaha.room, omaha.total, () => !!omaha.room.hand!.toAct);
  assert.equal(total(omaha.room), 45_000, 'betting with 6 cards');
  omaha.room.dispose();

  const irish = table([1000, 1000], 'irish');
  run(t, irish.room, irish.total, () => !!irish.room.hand!.pending);
  assert.equal(total(irish.room), 45_000, 'dropping a card');
  irish.room.dispose();

  const holdem = table([1000, 1000], 'holdem');
  for (const p of holdem.ps) p.connected = true;
  run(t, holdem.room, holdem.total, () => !!holdem.room.hand!.toAct);
  assert.equal(total(holdem.room), 30_000, "Hold'em is unchanged");
  holdem.room.dispose();
});
