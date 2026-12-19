import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settleUp } from './settle';
import { NightStats, awards, bestTonight, ranking, roomName } from './night';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped

// ---------- settle up ----------

/** A tiny seeded PRNG so a failure is reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

test('settleUp: random zero-sum nets always balance to zero in at most n-1 transfers', () => {
  const rand = rng(42);
  for (let trial = 0; trial < 5000; trial++) {
    const n = 1 + Math.floor(rand() * 10);
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const nets: Record<string, number> = {};
    let sum = 0;
    for (const id of ids.slice(0, -1)) {
      // mix of small, big, zero and repeated amounts so ties come up
      const r = rand();
      const v = r < 0.15 ? 0 : r < 0.35 ? (rand() < 0.5 ? -700 : 700) : Math.floor((rand() - 0.5) * 200_000);
      nets[id] = v;
      sum += v;
    }
    nets[ids[n - 1]] = 0 - sum;

    const out = settleUp(nets);
    const bal = { ...nets };
    for (const t of out) {
      assert.ok(Number.isInteger(t.amount) && t.amount > 0, 'positive whole cents');
      assert.notEqual(t.from, t.to);
      assert.ok(nets[t.from] < 0 && nets[t.to] > 0, 'only losers pay, only winners get paid');
      bal[t.from] += t.amount;
      bal[t.to] -= t.amount;
    }
    for (const id of ids) assert.equal(bal[id], 0, `trial ${trial}: ${id} is even`);
    assert.equal(out.reduce((t, x) => t + x.amount, 0), Object.values(nets).filter(v => v > 0).reduce((t, v) => t + v, 0));
    const nonZero = ids.filter(id => nets[id] !== 0).length;
    assert.ok(out.length <= Math.max(0, nonZero - 1), `trial ${trial}: ${out.length} transfers for ${nonZero} people`);
    assert.deepEqual(settleUp(nets), out, 'stable output');
  }
});

test('settleUp: biggest loser pays biggest winner first, ties by id', () => {
  assert.deepEqual(settleUp({ satwik: 700, rohan: -700 }), [{ from: 'rohan', to: 'satwik', amount: 700 }]);
  assert.deepEqual(settleUp({ a: 1000, b: -600, c: -400 }), [
    { from: 'b', to: 'a', amount: 600 },
    { from: 'c', to: 'a', amount: 400 },
  ]);
  assert.deepEqual(settleUp({ z: 500, y: 500, x: -500, w: -500 }), [
    { from: 'w', to: 'y', amount: 500 },
    { from: 'x', to: 'z', amount: 500 },
  ]);
  assert.deepEqual(settleUp({}), []);
  assert.deepEqual(settleUp({ a: 0, b: 0 }), []);
});

// ---------- ranking and awards ----------

test('ranking: best net first, leavers kept with the chips they left with, ties keep join order', () => {
  const s = new NightStats();
  s.join('a', 'Ann', 1000);
  s.join('b', 'Ben', 1000);
  s.join('c', 'Cat', 1000);
  s.join('d', 'Dev', 1000);
  s.rebuy('b', 1000);
  s.left('d', 1500);
  const chips = new Map([['a', 1000], ['b', 300], ['c', 2200]]);
  const r = ranking(s, chips);
  assert.deepEqual(r.map(x => [x.id, x.net, x.left]), [['c', 1200, false], ['d', 500, true], ['a', 0, false], ['b', -1700, false]]);
  assert.equal(r.reduce((t, x) => t + x.net, 0), 0);
  const tie = ranking(s, new Map([['a', 1000], ['b', 2000], ['c', 1000]]));
  assert.deepEqual(tie.slice(0, 3).map(x => x.id), ['d', 'a', 'b']); // a and b both 0: a sat down first
});

test('awards: best hand, hot dice, most hands; ties go to whoever got there first', () => {
  const s = new NightStats();
  for (const [id, name] of [['a', 'Ann'], ['b', 'Ben'], ['c', 'Cat']]) s.join(id, name, 1000);
  assert.deepEqual(awards(s), { best: null, hotDice: null, mostHands: null });

  s.bestHand('b', { score: 900, name: 'Full House', cards: ['Kc', 'Kd', 'Kh', '2s', '2c'], handNo: 3 });
  s.bestHand('a', { score: 900, name: 'Full House', cards: ['Kc', 'Kd', 'Kh', '2s', '2c'], handNo: 7 });
  s.bestHand('c', { score: 500, name: 'Flush', cards: [], handNo: 1 });
  s.shooterStreak('c', 6);
  s.shooterStreak('a', 9);
  s.shooterStreak('b', 9); // same streak, later
  s.roundPlayed(['a', 'b']);
  s.roundPlayed(['b', 'c']);
  s.roundPlayed(['a', 'c']); // a, b, c all on 2; b got to 2 first
  const w = awards(s);
  assert.equal(w.best?.id, 'b');
  assert.equal(w.best?.handName, 'Full House');
  assert.equal(w.best?.handNo, 3);
  assert.deepEqual(w.hotDice, { id: 'a', name: 'Ann', rolls: 9 });
  assert.deepEqual(w.mostHands, { id: 'b', name: 'Ben', hands: 2 });
  s.roundPlayed(['c']);
  assert.equal(awards(s).mostHands?.id, 'c');
  s.bestHand('c', { score: 1000, name: 'Four of a Kind', cards: [], handNo: 9 });
  assert.equal(awards(s).best?.id, 'c');
});

test('room name uses the host\'s weekday', () => {
  const fri9pmPT = Date.UTC(2026, 11, 19, 5, 0); // Sat 05:00 UTC = Fri 21:00 PST
  assert.equal(roomName('Satwik', fri9pmPT, 480), "Friday at Satwik's");
  assert.equal(roomName('Satwik', fri9pmPT), "Saturday at Satwik's");
});

// ---------- the room ----------

function party(n = 3) {
  const room = new Room('NITE', 1000, 20, () => {});
  const ps = Array.from({ length: n }, (_, i) => room.addPlayer(`P${i}`));
  return { room, ps, r: room as any };
}

/** Everyone folds to the big blind (or the last live player): one quick poker hand. */
function foldHand(room: Room) {
  room.choose(room.chooserId!, 'holdem');
  while (room.phase === 'playing' && room.hand?.toAct) room.act(room.hand.toAct, 'fold');
  assert.equal(room.phase, 'showdown');
}

const sumChips = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);

test('end night: host only, not in practice, not before a round, freezes and stops every timer', () => {
  const { room, ps, r } = party(3);
  assert.throws(() => room.endNight(ps[0].id), /Play a round first/);
  room.start(ps[0].id);
  foldHand(room);
  r.runTimer(); // next dealer picks
  assert.equal(room.phase, 'choosing');
  assert.ok(r.timer && r.turnDeadline, 'choosing has a deadline');
  assert.throws(() => room.endNight(ps[1].id), /Only the host/);
  room.endNight(ps[0].id);
  assert.equal(room.phase, 'night_over');
  assert.equal(r.timer, null);
  assert.equal(r.timerFn, null);
  assert.equal(r.botTimer, null);
  assert.equal(r.reactTimer, null);
  assert.equal(r.turnDeadline, null);
  const v = room.view(ps[1].id);
  assert.equal(v.phase, 'night_over');
  assert.equal(v.turnMsLeft, null);
  assert.ok(v.summary);
  assert.equal(v.summary!.hands, 1);
  assert.equal(v.summary!.ranking.length, 3);
  assert.equal(v.summary!.ranking.reduce((t, x) => t + x.net, 0), 0);
  assert.throws(() => room.endNight(ps[0].id), /already over/);
  assert.throws(() => room.choose(ps[0].id, 'holdem'), /Not choosing/);
  assert.throws(() => room.start(ps[0].id), /Already started/);
  room.dispose();

  const prac = new Room('PRAC', 1000, 20, () => {});
  const me = prac.addPlayer('Me');
  prac.practice = true;
  prac.addBots(2);
  prac.start(me.id);
  assert.throws(() => prac.endNight(me.id), /Practice/);
  prac.dispose();
});

test('end night mid-hand: the hand finishes, then the table freezes instead of dealing on', () => {
  const { room, ps, r } = party(3);
  room.start(ps[0].id);
  room.choose(room.chooserId!, 'holdem');
  assert.equal(room.phase, 'playing');
  room.endNight(ps[0].id);
  assert.equal(room.phase, 'playing');
  assert.equal(room.nightEnding, true);
  assert.equal(room.summary, null);
  assert.throws(() => room.endNight(ps[0].id), /ends after this round/);
  while (room.phase === 'playing' && room.hand?.toAct) room.act(room.hand.toAct, 'fold');
  assert.equal(room.phase, 'showdown');
  r.runTimer();
  assert.equal(room.phase, 'night_over');
  assert.equal(r.timer, null);
  assert.equal(room.handNo, 1);
  assert.equal(sumChips(room), 3000);
  const s = room.summary!;
  const winner = s.ranking[0];
  assert.equal(winner.net, room.sb); // the big blind won the small blind
  // transfers bring everyone to zero
  const bal = Object.fromEntries(s.ranking.map(x => [x.id, x.net]));
  for (const t of s.transfers) { bal[t.from] += t.amount; bal[t.to] -= t.amount; }
  assert.ok(Object.values(bal).every(v => v === 0));
  assert.ok(s.transfers.every(t => t.fromName && t.toName));
  room.dispose();
});

test('end night: rebuys and leavers count in nets; settle-up balances', () => {
  const { room, ps } = party(4);
  room.start(ps[0].id);
  // P3 goes bust and rebuys, P2 leaves with what they had.
  ps[3].chips = 0;
  ps[1].chips += 1000;
  room.rebuy(ps[3].id);
  room.leave(ps[2].id); // choosing: removed at once
  foldHand(room);
  room.endNight(ps[0].id);
  const s = room.summary!;
  const by = Object.fromEntries(s.ranking.map(x => [x.id, x]));
  assert.equal(by[ps[2].id].left, true);
  assert.equal(by[ps[2].id].net, 0);
  assert.equal(by[ps[3].id].buyIn, 2000);
  assert.equal(s.ranking.reduce((t, x) => t + x.net, 0), 0);
  assert.equal(s.transfers.reduce((t, x) => t + x.amount, 0), s.ranking.filter(x => x.net > 0).reduce((t, x) => t + x.net, 0));
  assert.throws(() => room.rebuy(ps[0].id), /night is over/);
  room.dispose();
});

test('play again: host only, resets chips, stats, hand count, chat and the summary', () => {
  const { room, ps } = party(3);
  assert.throws(() => room.playAgain(ps[0].id), /End the night first/);
  room.start(ps[0].id);
  foldHand(room);
  room.sendChat(ps[1].id, 'gg');
  room.endNight(ps[0].id);
  assert.ok(room.chat.length > 0);
  assert.throws(() => room.playAgain(ps[1].id), /Only the host/);
  room.playAgain(ps[0].id);
  assert.equal(room.phase, 'lobby');
  assert.equal(room.summary, null);
  assert.equal(room.view(ps[0].id).summary, null);
  assert.equal(room.handNo, 0);
  assert.equal(room.lastResult, null);
  assert.deepEqual(room.chat, []);
  assert.ok(room.players.every(p => p.chips === 1000));
  assert.equal(room.stats.hands, 0);
  assert.equal(room.stats.startedAt, null);
  assert.ok([...room.stats.players.values()].every(s => s.played === 0 && s.buyIn === 1000 && !s.best));
  assert.equal(room.stats.playedSeq.size, 0);
  assert.deepEqual(room.players.map(p => p.id), ps.map(p => p.id), 'same players');
  // and the next night runs
  room.start(ps[0].id);
  foldHand(room);
  room.endNight(ps[0].id);
  assert.equal(room.summary!.hands, 1);
  room.dispose();
});

test('joining after the night ends: sees the summary, sits out, plays after Play again', () => {
  const { room, ps } = party(2);
  room.start(ps[0].id);
  foldHand(room);
  room.endNight(ps[0].id);
  const late = room.addPlayer('Late');
  const v = room.view(late.id);
  assert.equal(v.phase, 'night_over');
  assert.ok(v.summary);
  assert.ok(!v.summary!.ranking.some(x => x.id === late.id), 'not in a night they missed');
  assert.ok(!v.seats.some(x => x.inHand), 'nobody is dealt in');
  room.playAgain(ps[0].id);
  assert.equal(late.chips, 1000);
  room.start(ps[0].id);
  room.choose(room.chooserId!, 'holdem');
  assert.ok(room.hand!.hp.has(late.id), 'in the next night');
  room.dispose();
});

// ---------- Big win extras: pots per winner, best hand tonight ----------

test('lastResult.pots: main and side pots per winner, refunds left out; bestTonight', () => {
  const room = new Room('POTS', 1000, 20, () => {});
  const ps = [100, 300, 600].map((c, i) => { const p = room.addPlayer(`P${i}`); p.chips = c; return p; });
  room.start(ps[0].id);
  room.choose(room.chooserId!, 'holdem');
  const h = room.hand!;
  h.hp.get(ps[0].id)!.hole = ['As', 'Ad'];
  h.hp.get(ps[1].id)!.hole = ['Ks', 'Kd'];
  h.hp.get(ps[2].id)!.hole = ['7c', '2d'];
  h.deck = ['4c', '2s', 'Jd', '2h', '9s', '8c', '3h', '2c'];
  while (room.phase === 'playing' && h.toAct) room.act(h.toAct, 'allin');
  while (room.phase === 'playing') room.runTimer();
  const lr = room.lastResult!;
  assert.deepEqual(lr.pots, {
    [ps[0].id]: [{ label: 'Pot', amount: 300 }],
    [ps[1].id]: [{ label: 'Side pot', amount: 400 }],
  });
  for (const w of lr.winners) assert.equal(lr.pots![w.id].reduce((t, p) => t + p.amount, 0), w.amount);
  assert.deepEqual(lr.bestTonight, [ps[0].id], 'aces are the best hand so far');
  assert.equal(room.view(ps[2].id).lastResult!.pots![ps[1].id][0].label, 'Side pot');
  room.dispose();
});

test('bestTonight: only when this hand beats every earlier hand of the night', () => {
  const s = new NightStats();
  for (const id of ['a', 'b', 'c']) s.join(id, id, 1000);
  s.bestHand('a', { score: 500, name: 'Flush', cards: [], handNo: 1 });
  assert.deepEqual(bestTonight(s, 1), ['a']);
  s.bestHand('b', { score: 400, name: 'Straight', cards: [], handNo: 2 });
  assert.deepEqual(bestTonight(s, 2), [], 'lower than the flush');
  s.bestHand('c', { score: 500, name: 'Flush', cards: [], handNo: 3 });
  assert.deepEqual(bestTonight(s, 3), [], 'a tie with an earlier hand does not count');
  s.bestHand('b', { score: 900, name: 'Full House', cards: [], handNo: 4 });
  s.bestHand('c', { score: 900, name: 'Full House', cards: [], handNo: 4 });
  assert.deepEqual(bestTonight(s, 4), ['b', 'c'], 'tied in the same hand: both');
});

test('fold win: one pot, no best hand tonight', () => {
  const { room, ps } = party(3);
  room.start(ps[0].id);
  foldHand(room);
  const lr = room.lastResult!;
  const w = lr.winners[0];
  assert.deepEqual(lr.pots, { [w.id]: [{ label: 'Pot', amount: w.amount }] });
  assert.equal(lr.bestTonight, undefined);
  room.dispose();
});
