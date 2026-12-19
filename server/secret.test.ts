import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrapsRoll, SecretHit } from '../shared/types';
import { eval5 } from './evaluate';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped
import { landDice } from './testDice';
import type { CrapsRound } from './craps';
import type { BaccaratRound } from './baccarat';
import type { PlayerFacts, RoundResultInput } from './session';
import { SECRET_IDS, SECRET_POOL, SecretState, secretPayout, triggersFor, weekIndex, weeklySecrets } from './secret';
import type { SecretId } from './secret';

const cards = (s: string) => s.split(' ');
const score = (s: string) => eval5(cards(s)).score;
const roll = (a: number, b: number, point: number | null): CrapsRoll => ({ d: [a, b], t: a + b, point, note: '' });

// ---------- the pool ----------

test('secret pool: 15 distinct bets across all 4 games', () => {
  assert.equal(SECRET_POOL.length, 15);
  assert.equal(new Set(SECRET_IDS).size, 15);
  assert.deepEqual([...new Set(SECRET_POOL.map(b => b.game))].sort(), ['baccarat', 'blackjack', 'craps', 'poker']);
});

// ---------- every trigger, positive and negative ----------

const has = (game: Parameters<typeof triggersFor>[0], f: PlayerFacts, id: SecretId, opts?: Parameters<typeof triggersFor>[2]) =>
  triggersFor(game, f, opts).includes(id);

test('p_72 Seven-Deuce: win any share holding a 7 and a 2', () => {
  assert.ok(has('holdem', { won: 50, holeCards: cards('7h 2c'), showdown: false }, 'p_72'));
  assert.ok(has('omaha5', { won: 10, holeCards: cards('7h 9d Kc 2s 3h'), showdown: true }, 'p_72'));
  assert.ok(!has('holdem', { won: 0, holeCards: cards('7h 2c'), showdown: true }, 'p_72'), 'lost');
  assert.ok(!has('holdem', { won: 50, holeCards: cards('7h 3c') }, 'p_72'), 'no deuce');
});

test('p_sflush Straight Flush: shown at showdown, win or lose', () => {
  assert.ok(has('holdem', { won: 0, showdown: true, highScore: score('9h 8h 7h 6h 5h') }, 'p_sflush'));
  assert.ok(has('holdem', { won: 80, showdown: true, highScore: score('As Ks Qs Js Ts') }, 'p_sflush'), 'royal counts');
  assert.ok(!has('holdem', { won: 80, showdown: true, highScore: score('Qc Qd Qh Qs 2c') }, 'p_sflush'));
  assert.ok(!has('holdem', { won: 80, showdown: false, highScore: score('9h 8h 7h 6h 5h') }, 'p_sflush'), 'not shown');
});

test('p_quads Quads: shown four of a kind', () => {
  assert.ok(has('ak47', { won: 0, showdown: true, highScore: score('Qc Qd Qh Qs 2c') }, 'p_quads'));
  assert.ok(!has('holdem', { won: 10, showdown: true, highScore: score('Kc Kd Kh 2s 2c') }, 'p_quads'));
  assert.ok(!has('holdem', { won: 10, showdown: false, highScore: score('Qc Qd Qh Qs 2c') }, 'p_quads'));
});

test('p_aces_cracked: two aces to showdown, win nothing', () => {
  assert.ok(has('holdem', { won: 0, showdown: true, holeCards: cards('As Ad') }, 'p_aces_cracked'));
  assert.ok(!has('holdem', { won: 20, showdown: true, holeCards: cards('As Ad') }, 'p_aces_cracked'), 'won a share');
  assert.ok(!has('holdem', { won: 0, showdown: false, holeCards: cards('As Ad') }, 'p_aces_cracked'), 'folded');
  assert.ok(!has('holdem', { won: 0, showdown: true, holeCards: cards('As Kd') }, 'p_aces_cracked'));
});

test('p_bad_beat: lose at showdown with a full house or better', () => {
  assert.ok(has('holdem', { won: 0, showdown: true, highScore: score('Kc Kd Kh 2s 2c') }, 'p_bad_beat'));
  assert.ok(has('holdem', { won: 0, showdown: true, highScore: score('Qc Qd Qh Qs 2c') }, 'p_bad_beat'));
  assert.ok(!has('holdem', { won: 0, showdown: true, highScore: score('Ah 9h 7h 4h 2h') }, 'p_bad_beat'), 'flush is not enough');
  assert.ok(!has('holdem', { won: 30, showdown: true, highScore: score('Kc Kd Kh 2s 2c') }, 'p_bad_beat'), 'won');
});

test('p_hat_trick: every 3rd win in a row', () => {
  assert.ok(has('holdem', { won: 10 }, 'p_hat_trick', { streak: 3 }));
  assert.ok(has('holdem', { won: 10 }, 'p_hat_trick', { streak: 6 }));
  assert.ok(!has('holdem', { won: 10 }, 'p_hat_trick', { streak: 2 }));
  assert.ok(!has('holdem', { won: 10 }, 'p_hat_trick', { streak: 4 }));
});

test('p_high_card Air Ball: win a showdown with high card', () => {
  assert.ok(has('holdem', { won: 40, showdown: true, highScore: score('Ac Qd 9h 5s 2c') }, 'p_high_card'));
  assert.ok(!has('holdem', { won: 40, showdown: true, highScore: score('Ac Qd 9h 5s 2c') }, 'p_high_card', { foldWin: true }));
  assert.ok(!has('holdem', { won: 0, showdown: true, highScore: score('Ac Qd 9h 5s 2c') }, 'p_high_card'), 'lost');
  assert.ok(!has('holdem', { won: 40, showdown: true, highScore: score('Ac Ad 9h 5s 2c') }, 'p_high_card'), 'a pair');
  assert.ok(!has('high_low', { won: 40, wonHigh: 0, showdown: true, highScore: score('Ac Qd 9h 5s 2c') }, 'p_high_card'), 'won only the low half');
  assert.ok(has('triple9', { won: 40, wonHigh: 20, showdown: true, highScore: score('Ac Qd 9h 5s 2c') }, 'p_high_card'), 'won the poker half');
});

test('bj_suited_bj: first two cards ace + king of one suit', () => {
  assert.ok(has('blackjack', { won: 30, bjHands: [cards('As Ks')] }, 'bj_suited_bj'));
  assert.ok(has('blackjack', { won: 30, bjHands: [cards('Kd Ad')] }, 'bj_suited_bj'));
  assert.ok(!has('blackjack', { won: 30, bjHands: [cards('As Kd')] }, 'bj_suited_bj'), 'off-suit');
  assert.ok(!has('blackjack', { won: 30, bjHands: [cards('As Qs')] }, 'bj_suited_bj'), 'queen');
  assert.ok(!has('blackjack', { won: 0, bjHands: [cards('As Ks'), cards('As 9c')] }, 'bj_suited_bj'), 'a split hand is not your first two cards');
});

test('bj_charlie: 5+ cards finishing at 21 or under', () => {
  assert.ok(has('blackjack', { won: 20, bjHands: [cards('2s 3d 4c 2h 5s')] }, 'bj_charlie'));
  assert.ok(has('blackjack', { won: 0, bjHands: [cards('Ts 8d'), cards('As 2d 3c 4h 9s 2c')] }, 'bj_charlie'));
  assert.ok(!has('blackjack', { won: -20, bjHands: [cards('Ts 2d 3c 4h 5s')] }, 'bj_charlie'), 'bust at 24');
  assert.ok(!has('blackjack', { won: 20, bjHands: [cards('2s 3d 4c 9h')] }, 'bj_charlie'), '4 cards');
});

test('bj_777: a hand starting 7-7-7', () => {
  assert.ok(has('blackjack', { won: 20, bjHands: [cards('7s 7d 7c')] }, 'bj_777'));
  assert.ok(!has('blackjack', { won: 20, bjHands: [cards('7s 7d 6c 7h')] }, 'bj_777'));
  assert.ok(!has('blackjack', { won: 20, bjHands: [cards('7s 7d')] }, 'bj_777'));
});

const road = (s: string) => s.split('').map(w => ({ w: w as 'P' | 'B' | 'T', pp: false, bp: false, n: 0 }));

test('bac_tie: a chip on Tie and it ties', () => {
  assert.ok(has('baccarat', { won: 160, bacBets: { tie: 20 }, bacWinner: 'tie' }, 'bac_tie'));
  assert.ok(!has('baccarat', { won: 0, bacBets: { player: 20 }, bacWinner: 'tie' }, 'bac_tie'), 'no tie chip');
  assert.ok(!has('baccarat', { won: -20, bacBets: { tie: 20 }, bacWinner: 'banker' }, 'bac_tie'));
});

test('bac_streak: back Player and break a 5-Banker run', () => {
  assert.ok(has('baccarat', { won: 20, bacBets: { player: 20 }, bacWinner: 'player', roadBefore: road('PTBBBBB') }, 'bac_streak'));
  assert.ok(!has('baccarat', { won: 20, bacBets: { player: 20 }, bacWinner: 'player', roadBefore: road('BBBB') }, 'bac_streak'), 'only 4');
  assert.ok(!has('baccarat', { won: 20, bacBets: { player: 20 }, bacWinner: 'player', roadBefore: road('BBTBB') }, 'bac_streak'), 'tie breaks the run');
  assert.ok(!has('baccarat', { won: -20, bacBets: { banker: 20 }, bacWinner: 'player', roadBefore: road('BBBBB') }, 'bac_streak'), 'not on Player');
  assert.ok(!has('baccarat', { won: 20, bacBets: { banker: 20 }, bacWinner: 'banker', roadBefore: road('BBBBB') }, 'bac_streak'));
});

test('cr_hot: 10+ rolls in one turn, however it ends', () => {
  const ten = Array.from({ length: 10 }, () => roll(2, 2, 6));
  assert.ok(has('craps', { won: 0, shooterRolls: [...ten, roll(3, 4, 6)], sevenOut: true }, 'cr_hot'));
  assert.ok(!has('craps', { won: 0, shooterRolls: [...ten.slice(1), roll(3, 4, 6)], sevenOut: true }, 'cr_hot'), '9 rolls');
  assert.ok(has('craps', { won: 0, shooterRolls: ten, sevenOut: false }, 'cr_hot'), 'roll cap or house broke after 10 rolls');
  assert.ok(!has('craps', { won: 0, shooterRolls: ten.slice(1), sevenOut: false }, 'cr_hot'), '9 rolls');
});

test('cr_hard: make the point as a pair', () => {
  assert.ok(has('craps', { won: 0, shooterRolls: [roll(3, 5, null), roll(4, 4, 8)], sevenOut: false }, 'cr_hard'));
  assert.ok(!has('craps', { won: 0, shooterRolls: [roll(3, 5, null), roll(6, 2, 8)] }, 'cr_hard'), 'easy eight');
  assert.ok(!has('craps', { won: 0, shooterRolls: [roll(4, 4, null)] }, 'cr_hard'), 'come-out pair sets the point, does not make it');
  assert.ok(!has('craps', { won: 0, shooterRolls: [roll(3, 3, 8)] }, 'cr_hard'), 'hard 6 while the point is 8');
});

test('cr_yo_yo: 11 on two rolls in a row', () => {
  assert.ok(has('craps', { won: 0, shooterRolls: [roll(5, 6, null), roll(6, 5, null)] }, 'cr_yo_yo'));
  assert.ok(!has('craps', { won: 0, shooterRolls: [roll(5, 6, null), roll(3, 4, null), roll(5, 6, null)] }, 'cr_yo_yo'));
});

test('a trigger only fires for its own game', () => {
  const f: PlayerFacts = { won: 50, holeCards: cards('7h 2c'), bjHands: [cards('As Ks')], bacBets: { tie: 20 }, bacWinner: 'tie' };
  assert.deepEqual(triggersFor('craps', f), []);
});

// ---------- weekly draw ----------

test('weekly draw: deterministic, 5 distinct, no repeats across a 3-week cycle, back-to-back weeks never share', () => {
  for (let w = 2800; w < 3400; w++) {
    const a = weeklySecrets(w);
    assert.deepEqual(a, weeklySecrets(w), 'same week, same set');
    assert.equal(a.length, 5);
    assert.equal(new Set(a).size, 5);
    for (const id of a) assert.ok(SECRET_IDS.includes(id));
    const next = new Set(weeklySecrets(w + 1));
    assert.ok(!a.some(id => next.has(id)), `weeks ${w} and ${w + 1} share a bet`);
    if (w % 3 === 0) {
      const cycle = [...a, ...weeklySecrets(w + 1), ...weeklySecrets(w + 2)];
      assert.equal(new Set(cycle).size, 15, `3 consecutive weeks from ${w} repeat a bet`);
    }
  }
  // Not the same 5 every week.
  assert.notDeepEqual(weeklySecrets(3000), weeklySecrets(3003));
});

test('weekIndex: a new week starts Monday 00:00 UTC', () => {
  const sun = Date.UTC(2026, 11, 20, 23, 59, 59); // Sunday
  const mon = Date.UTC(2026, 11, 21, 0, 0, 0);    // Monday
  assert.equal(weekIndex(mon) - weekIndex(sun), 1);
  assert.equal(weekIndex(Date.UTC(2026, 11, 15)), weekIndex(sun), 'Tue..Sun same week');
});

test('the live set is locked when the party starts', () => {
  const s = new SecretState();
  const mon = Date.UTC(2026, 11, 14);
  s.lock(mon);
  const locked = s.liveSet().slice();
  s.lock(mon + 7 * 86_400_000); // past the next Monday
  assert.deepEqual(s.liveSet(), locked);
  assert.deepEqual(locked, weeklySecrets(weekIndex(mon)));
});

// ---------- payout ----------

test('payout: min(amount, chips), hitter excluded, balances to zero', () => {
  const t = secretPayout('a', 100, [{ id: 'a', chips: 5 }, { id: 'b', chips: 500 }, { id: 'c', chips: 30 }, { id: 'd', chips: 0 }]);
  assert.deepEqual(t, [{ from: 'b', amount: 100 }, { from: 'c', amount: 30 }]);
});

/** A party room with the host's Secret bets setting on. */
function partyRoom(n: number, amount = 100, live: SecretId[] = SECRET_IDS) {
  const room = new Room('SEC', 1000, 20, () => {});
  const ps = Array.from({ length: n }, (_, i) => room.addPlayer(`P${i}`));
  const r = room as any;
  room.secretBets = { on: true, amount };
  room.secrets.force(live);
  const hits: SecretHit[] = [];
  room.onSecret = h => hits.push(h);
  return { room, ps, r, hits };
}
const totalChips = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);

test('SecretState.check: pays from every other seated player, house can never hit, once per round per bet', () => {
  const { room, ps, hits } = partyRoom(4, 100, ['bac_tie']);
  ps[3].chips = 40;
  const before = totalChips(room);
  const r: RoundResultInput = {
    game: 'baccarat', houseId: ps[0].id, nets: {}, winners: [],
    facts: {
      [ps[0].id]: { won: -160, bacBets: { tie: 20 }, bacWinner: 'tie' }, // the house: ignored
      [ps[1].id]: { won: 160, bacBets: { tie: 20 }, bacWinner: 'tie' },
    },
  };
  room.recordResult(r);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitter, ps[1].id);
  assert.deepEqual(hits[0].payers.sort(), [ps[0].id, ps[2].id, ps[3].id].sort());
  assert.equal(hits[0].total, 240);
  assert.equal(ps[1].chips, 1240);
  assert.equal(ps[3].chips, 0, 'pays only what they have');
  assert.equal(totalChips(room), before, 'chips conserved');
  assert.ok(room.chat.some(m => m.system && /SECRET BET · Tied Up · P1 hit it · everyone pays 1\.00/.test(m.text ?? '')));
  assert.equal(hits[0].payerName, undefined);
  room.dispose();
});

test('not live, setting off, or practice: nothing happens', () => {
  const facts = (id: string): RoundResultInput => ({ game: 'baccarat', houseId: 'x', nets: {}, winners: [], facts: { [id]: { won: 160, bacBets: { tie: 20 }, bacWinner: 'tie' } } });
  {
    const { room, ps, hits } = partyRoom(3, 100, ['p_72', 'p_quads', 'cr_hot', 'bj_777', 'bac_streak']);
    room.recordResult(facts(ps[1].id));
    assert.equal(hits.length, 0, 'not in the live set');
    room.dispose();
  }
  {
    const { room, ps, r, hits } = partyRoom(3);
    room.secretBets = { on: false, amount: 100 };
    room.recordResult(facts(ps[1].id));
    assert.equal(hits.length, 0, 'setting off');
    room.dispose();
  }
  {
    const { room, ps, hits } = partyRoom(3);
    room.practice = true;
    room.recordResult(facts(ps[1].id));
    assert.equal(hits.length, 0, 'off in practice');
    assert.ok(ps.every(p => p.chips === 1000));
    room.dispose();
  }
});

test('hat trick across rounds: house rounds in between do not break it, a loss does', () => {
  const { room, ps, hits } = partyRoom(2, 50, ['p_hat_trick']);
  const poker = (winner: number): RoundResultInput => ({
    game: 'holdem', nets: {}, winners: [],
    facts: { [ps[0].id]: { won: winner === 0 ? 40 : 0 }, [ps[1].id]: { won: winner === 1 ? 40 : 0 } },
  });
  room.recordResult(poker(0));
  room.recordResult(poker(0));
  room.recordResult({ game: 'craps', houseId: ps[1].id, nets: {}, winners: [], facts: { [ps[0].id]: { won: -10 } } });
  assert.equal(hits.length, 0);
  room.recordResult(poker(0));
  assert.equal(hits.length, 1, 'third poker win in a row');
  room.recordResult(poker(1));
  room.recordResult(poker(0));
  room.recordResult(poker(0));
  assert.equal(hits.length, 1, 'the loss reset the run');
  room.dispose();
});

test('the live set never appears in the view', () => {
  const { room, ps } = partyRoom(3, 100, ['p_72', 'p_quads', 'cr_hot', 'bj_777', 'bac_streak']);
  room.start(ps[0].id);
  const json = JSON.stringify(room.view(ps[0].id));
  for (const id of SECRET_IDS) assert.ok(!json.includes(id), `${id} leaked into the view`);
  for (const b of SECRET_POOL) assert.ok(!json.includes(b.name), `${b.name} leaked into the view`);
  room.dispose();
});

// ---------- real flows ----------

test('poker flow: Seven-Deuce wins by fold, everyone pays, nets + transfers sum to zero', () => {
  const { room, ps, hits } = partyRoom(3, 100, ['p_72']);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  const winner = ps[1];
  h.hp.get(winner.id)!.hole = cards('7d 2s');
  for (const p of ps) if (p !== winner) h.hp.get(p.id)!.hole = cards('Kc Qd');
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) {
    const who = h.toAct!;
    room.act(who, who === winner.id ? 'call' : 'fold');
  }
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'p_72');
  assert.equal(totalChips(room), 3000);
  room.dispose();
});

test('blackjack flow: Suited Blackjack hits after the bank settles', () => {
  const { room, ps, hits } = partyRoom(3, 100, ['bj_suited_bj']);
  const [bank, b, c] = ps;
  room.start(bank.id);
  room.chooserId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, { min: 20, max: 200 });
  // B As, C 9h, bank Tc, B Ks, C 8h, bank 7c.
  room.bj!.deck = ['As', '9h', 'Tc', 'Ks', '8h', '7c', '2c', '2d', '2h'].reverse();
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  for (let i = 0; i < 60 && room.bj!.step !== 'done'; i++) {
    if (room.bj!.active && !room.bj!.busy) room.bjAct(room.bj!.players[room.bj!.active.i].id, 'stand');
    else room.runTimer();
  }
  assert.equal(room.bj!.step, 'done');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitter, b.id);
  assert.equal(totalChips(room), 3000);
  room.dispose();
});

test('baccarat flow: Streak Breaker after five Banker wins', () => {
  const { room, ps, r, hits } = partyRoom(3, 100, ['bac_streak']);
  const [house, a] = ps;
  room.start(house.id);
  r.bacRoad = road('BBBBB');
  r.chooserId = house.id;
  room.choose(house.id, 'baccarat', undefined, undefined, undefined, { min: 20, max: 200, rules: { variant: 'classic' } });
  const bac = room.house as BaccaratRound;
  bac.deck = ['3c', '5d', '2h', '4s']; // pops: P 4s, B 2h, P 5d, B 3c -> Player 9 v Banker 5
  for (const y of bac.seats) bac.bet(y.id, y.id === a.id ? { player: 20 } : {});
  for (let i = 0; i < 40 && bac.step !== 'done'; i++) room.runTimer();
  assert.equal(bac.step, 'done');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hitter, a.id);
  assert.equal(totalChips(room), 3000);
  room.dispose();
});

test('craps flow: Yo-Yo and Hard Way Home in one round (11s while a point is up), checked when the point is made', () => {
  const { room, ps, r, hits } = partyRoom(3, 100, ['cr_yo_yo', 'cr_hard']);
  const [house, a] = ps;
  room.start(house.id);
  r.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  const c = room.house as CrapsRound;
  assert.equal(c.shooterId, a.id);
  c.rig = [[4, 4], [5, 6], [6, 5], [4, 4]]; // point 8, yo, yo, hard 8 made: round over
  for (let i = 0; i < 20 && c.step !== 'done'; i++) { if (c.step === 'bet') room.crapsRoll(a.id); landDice(room); }
  assert.equal(c.step, 'done');
  assert.deepEqual(hits.map(h => h.id).sort(), ['cr_hard', 'cr_yo_yo']);
  assert.equal(a.chips, 1000 + 400);
  assert.equal(totalChips(room), 3000);
  room.dispose();
});

/** Rig a split-pot hand: hole cards by name, then the board(s) off the end of the deck. */
function rigSplit(room: Room, holes: Record<string, string>, board: string, board2?: string) {
  const h = room.hand!;
  for (const [name, cs] of Object.entries(holes)) h.hp.get(room.players.find(p => p.name === name)!.id)!.hole = cs.split(' ');
  const b1 = board.split(' ');
  const b2 = board2?.split(' ');
  const seq: string[] = [];
  const street = (from: number, n: number) => {
    seq.push('Xx', ...b1.slice(from, from + n));
    if (b2) seq.push('Xx', ...b2.slice(from, from + n));
  };
  street(0, 3); street(3, 1); street(4, 1);
  h.deck = seq.reverse();
}
/** Record the facts every round hands to the checker. */
function spy(room: Room) {
  const seen: RoundResultInput[] = [];
  const orig = room.secrets.check.bind(room.secrets);
  room.secrets.check = (rm, r) => { seen.push(r); return orig(rm, r); };
  return seen;
}

test('Air Ball: Triple 9 number-half win with a high-card poker hand does not count', () => {
  const { room, ps, hits } = partyRoom(2, 100, ['p_high_card']);
  const seen = spy(room);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'triple9');
  // P0: 998 wins the number half; P0's poker half is high card and loses to P1's trips.
  rigSplit(room, { P0: '9s 9d 8h 2c 3d', P1: '5s 5d 6h Ac Ad' }, 'Ah Kc Qs 7d 4c');
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) room.act(room.hand!.toAct!, 'call');
  const f = seen.at(-1)!.facts[ps[0].id];
  assert.ok(f.won > 0, 'P0 won the number half');
  assert.equal(f.wonHigh, 0);
  assert.equal(Math.floor(f.highScore! / 15 ** 5), 0, 'high card');
  assert.equal(hits.length, 0);
  assert.equal(seen.at(-1)!.facts[ps[1].id].wonHigh, seen.at(-1)!.facts[ps[1].id].won);
  room.dispose();
});

test('Air Ball: High-Low low-half win with a high-card High hand does not count', () => {
  const { room, ps, hits } = partyRoom(2, 100, ['p_high_card']);
  const seen = spy(room);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'high_low');
  rigSplit(room, { P0: 'Ks Qd 7c 2d', P1: '8s 8d 9c Td' }, 'Ah 5c Jd 9s 3h', 'Kc 4h 5s Th 3d');
  room.arrange(ps[0].id, ['Ks', 'Qd', '7c', '2d']);
  room.arrange(ps[1].id, ['8s', '8d', '9c', 'Td']);
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) room.act(room.hand!.toAct!, 'call');
  const f = seen.at(-1)!.facts[ps[0].id];
  assert.ok(f.won > 0, 'P0 won the low half');
  assert.equal(f.wonHigh, 0);
  assert.equal(Math.floor(f.highScore! / 15 ** 5), 0, 'high card on High');
  assert.equal(hits.length, 0);
  room.dispose();
});

test('one payer: chat and banner name them instead of "everyone"', () => {
  const { room, ps, hits } = partyRoom(2, 100, ['bac_tie']);
  room.recordResult({ game: 'baccarat', houseId: 'x', nets: {}, winners: [], facts: { [ps[1].id]: { won: 160, bacBets: { tie: 20 }, bacWinner: 'tie' } } });
  assert.equal(hits[0].payerName, 'P0');
  assert.ok(room.chat.some(m => m.system && m.text === 'SECRET BET · Tied Up · P1 hit it · P0 pays 1.00'));
  room.dispose();
});

test('Play again (resetNight) starts poker win runs over', () => {
  const { room, ps, hits } = partyRoom(2, 50, ['p_hat_trick']);
  const win0: RoundResultInput = { game: 'holdem', nets: {}, winners: [], facts: { [ps[0].id]: { won: 40 }, [ps[1].id]: { won: 0 } } };
  room.recordResult(win0);
  room.recordResult(win0);
  room.resetNight();
  room.recordResult(win0);
  assert.equal(hits.length, 0);
  room.recordResult(win0);
  room.recordResult(win0);
  assert.equal(hits.length, 1);
  room.dispose();
});
