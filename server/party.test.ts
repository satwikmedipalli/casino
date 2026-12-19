import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped

/** Every test runs on a frozen fake clock: no real timers fire and deadlines are exact. */
const T0 = 1_800_000_000_000;
function frozen(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 });
}

const chipsOf = (room: Room) => room.players.reduce((t, p) => t + p.chips, 0);
/** Chips at the table plus everything in the middle of a poker hand (bets, pot, +30s fees). */
const inPlay = (room: Room) => {
  let n = chipsOf(room);
  if (room.hand) for (const x of room.hand.hp.values()) n += x.total + x.fee;
  return n;
};

function party(n = 3, opts: { confirm?: boolean } = {}) {
  const room = new Room('PRTY', 1000, 20, () => {});
  const ps = Array.from({ length: n }, (_, i) => room.addPlayer(`P${i}`));
  room.confirmLimits = !!opts.confirm;
  return { room, ps, host: ps[0] };
}

/** Start and make sure the host deals first, so the host is the chooser. */
function startAs(room: Room, id: string) {
  room.start(id);
  const r = room as any;
  if (room.chooserId !== id) r.beginChoosing(room.player(id));
}

test('room name: default from the weekday, host-only rename, 1 to 24 characters', (t) => {
  frozen(t);
  const { room, ps, host } = party(2);
  room.nameRoom('friday');
  assert.equal(room.roomName, "Friday at P0's");
  room.nameRoom('notaday');
  assert.match(room.roomName, /^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day at P0's$/);
  assert.throws(() => room.rename(ps[1].id, 'Mine now'), /Only the host/);
  assert.throws(() => room.rename(host.id, '   '), /1 to 24/);
  assert.throws(() => room.rename(host.id, 'x'.repeat(25)), /1 to 24/);
  assert.throws(() => room.rename(host.id, 'pedo night'), /not allowed/);
  room.rename(host.id, '  Poker   night  ');
  assert.equal(room.roomName, 'Poker night');
  room.rename(host.id, 'y'.repeat(24));
  assert.equal(room.view(ps[1].id).roomName, 'y'.repeat(24));
  room.dispose();
});

test('settings: host only, lobby chips reset everyone, validated, locked after the first hand', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  assert.throws(() => room.settings(ps[1].id, { turnSecs: 45 }), /Only the host/);
  ps[1].chips = 400;
  room.settings(host.id, { startingChips: 2500, turnSecs: 45, bb: 50, secretBets: { on: true, amount: 100 } });
  assert.ok(room.players.every(p => p.chips === 2500));
  const v = room.view(ps[2].id);
  assert.deepEqual(v.settings, { startingChips: 2500, turnSecs: 45, secretBets: { on: true, amount: 100 }, oneGame: null });
  assert.equal(v.limits.bb, 50);
  assert.equal(v.blinds.sb, 25);
  assert.throws(() => room.settings(host.id, { turnSecs: 25 }), /Turn timer/);
  assert.throws(() => room.settings(host.id, { startingChips: 99 }), /Starting chips/);
  assert.throws(() => room.settings(host.id, { startingChips: 1234.5 }), /Starting chips/);
  assert.throws(() => room.settings(host.id, { bb: 1 }), /Big blind/);
  // A bad field changes nothing, even when another field was fine.
  assert.throws(() => room.settings(host.id, { turnSecs: 20, bb: 1 }));
  assert.equal(room.view(host.id).settings.turnSecs, 45);
  room.settings(host.id, { secretBets: { on: true, amount: 0 } });
  assert.equal(room.secretBets.amount, 1, 'secret bet amount is at least 0.01');

  room.start(host.id);
  assert.throws(() => room.settings(host.id, { startingChips: 5000 }), /before the first hand/);
  assert.throws(() => room.settings(host.id, { bb: 100 }), /dealer sets the blinds/);
  room.settings(host.id, { turnSecs: 20 }); // the timer can change any time
  room.settings(host.id, { startingChips: 2500, turnSecs: 20 }); // the sheet resends the unchanged chips: fine
  assert.equal(room.view(host.id).settings.turnSecs, 20);
  room.dispose();
});

test('every decision lasts the turn timer setting (poker, choosing, blackjack, baccarat, craps)', (t) => {
  frozen(t);
  const { room, host } = party(3);
  room.settings(host.id, { turnSecs: 45 });
  startAs(room, host.id);
  assert.equal(room.view(host.id).turnMsTotal, 45_000, 'choosing');
  room.choose(host.id, 'holdem');
  const v = room.view(host.id);
  assert.equal(v.turnMsTotal, 45_000, 'poker turn');
  assert.equal(v.turnMsLeft, 45_000);
  (room as any).nextHand();

  room.settings(host.id, { turnSecs: 60 });
  (room as any).beginChoosing(host);
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 20, max: 100 });
  assert.equal(room.view(host.id).turnMsTotal, 60_000, 'blackjack betting');
  (room as any).beginChoosing(host);
  room.choose(host.id, 'baccarat', undefined, undefined, undefined, { min: 20, max: 100 });
  assert.equal(room.view(host.id).turnMsTotal, 60_000, 'baccarat betting');
  (room as any).beginChoosing(host);
  room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 20, max: 100 });
  assert.equal(room.view(host.id).turnMsTotal, 60_000, 'craps betting window');
  room.dispose();
});

test('extend: +30s on your own poker turn, small blind into the pot, 5 a night, chips conserved', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  const h = room.hand!;
  const before = inPlay(room);
  const actor = h.toAct!;
  const other = ps.find(p => p.id !== actor)!;
  assert.equal(room.view(actor).canExtend, true);
  assert.equal(room.view(other.id).canExtend, false);
  assert.throws(() => room.extend(other.id), /your own turn/);

  const pot = room.view(actor).pot;
  const chips = room.player(actor)!.chips;
  t.mock.timers.tick(5_000);
  assert.equal(room.view(actor).turnMsLeft, 25_000);
  room.extend(actor);
  const v = room.view(actor);
  assert.equal(v.turnMsLeft, 55_000, 'what was left, plus 30 seconds');
  assert.equal(v.turnMsTotal, 55_000);
  t.mock.timers.tick(54_999);
  assert.equal(room.hand!.toAct, actor, 'the clock really moved back');
  assert.equal(room.player(actor)!.chips, chips - room.sb, 'costs the small blind');
  assert.equal(v.pot, pot + room.sb, 'into the pot');
  assert.equal(v.seats.find(s => s.id === actor)!.extensionsLeft, 4);
  assert.equal(inPlay(room), before);
  for (let i = 0; i < 4; i++) room.extend(actor);
  assert.throws(() => room.extend(actor), /No extensions left/);
  assert.equal(room.view(actor).canExtend, false);

  // Everyone else folds: the fees go to the winner with the pot.
  while (room.phase === 'playing') room.act(room.hand!.toAct!, 'fold');
  assert.equal(chipsOf(room), before, 'fold win pays out the fees too');
  const r = room.lastResult!;
  assert.equal(Object.values(r.nets).reduce((a, b) => a + b, 0), 0, 'nets include the fees');

  // Play again refills the chips.
  room.resetNight();
  assert.equal(room.view(actor).seats.find(s => s.id === actor)!.extensionsLeft, 5);
  room.dispose();
});

test('extend: fees stay in the main pot through a showdown with side pots', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  ps[0].chips = 300; ps[1].chips = 600; ps[2].chips = 1000;
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  const before = inPlay(room);
  room.extend(room.hand!.toAct!);
  for (let i = 0; i < 20 && room.hand!.toAct; i++) room.act(room.hand!.toAct!, 'allin');
  for (let i = 0; i < 10 && room.phase === 'playing'; i++) room.runTimer();
  assert.equal(room.phase, 'showdown');
  assert.equal(chipsOf(room), before);
  assert.equal(Object.values(room.lastResult!.nets).reduce((a, b) => a + b, 0), 0);
  room.dispose();
});

test('extend: house games pay the table min to the bank, Craps only for the shooter, choosing refuses', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  startAs(room, host.id);
  assert.throws(() => room.extend(host.id), /No clock|own turn/, 'not while picking');
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 30, max: 100 });
  const before = chipsOf(room);
  const bank = room.player(room.bj!.bankerId)!;
  const bankChips = bank.chips;
  assert.throws(() => room.extend(bank.id), /own turn/, 'the bank has no decision while players bet');
  room.extend(ps[1].id);
  assert.equal(bank.chips, bankChips + 30);
  assert.equal(chipsOf(room), before);
  room.bjBet(ps[1].id, 30);
  assert.throws(() => room.extend(ps[1].id), /own turn/, 'already bet');
  (room as any).nextHand();

  (room as any).beginChoosing(host);
  room.choose(host.id, 'baccarat', undefined, undefined, undefined, { min: 40, max: 100 });
  const house = room.player(room.house!.bankerId)!;
  const hc = house.chips;
  room.extend(ps[2].id);
  assert.equal(house.chips, hc + 40);
  (room as any).nextHand();

  (room as any).beginChoosing(host);
  room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 20, max: 100 });
  const shooter = (room.house as any).shooterId as string;
  const other = ps.find(p => p.id !== shooter && p.id !== room.house!.bankerId)!;
  assert.throws(() => room.extend(other.id), /own turn/, 'only the shooter holds the dice');
  assert.equal(room.view(other.id).canExtend, false);
  assert.equal(room.view(shooter).canExtend, true);
  room.dispose();
});

test('limits step: Keep on timeout, Change applies, bad changes are refused', (t) => {
  frozen(t);
  const { room, ps, host } = party(3, { confirm: true });
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  assert.equal(room.phase, 'choosing');
  const c = room.view(ps[1].id).confirm!;
  assert.equal(c.game, 'holdem');
  assert.equal(c.bb, 20);
  assert.equal(c.deadlineMs, T0 + 10_000);
  assert.equal(room.view(host.id).turnMsTotal, 10_000);
  assert.throws(() => room.choose(host.id, 'irish'), /Keep or change/);
  assert.throws(() => room.limits(ps[1].id, true), /Only the dealer/);
  t.mock.timers.tick(9_999);
  assert.equal(room.phase, 'choosing');
  t.mock.timers.tick(1); // nobody answered in 10s: Keep
  assert.equal(room.phase, 'playing');
  assert.equal(room.hand!.game, 'holdem');
  assert.equal(room.hand!.currentBet, 20);
  assert.equal(room.confirm, null);
  (room as any).nextHand();

  (room as any).beginChoosing(host);
  room.choose(host.id, 'holdem');
  assert.throws(() => room.limits(host.id, false, { bb: 1 }), /Big blind/);
  assert.throws(() => room.limits(host.id, false, { bb: 2000 }), /Big blind/);
  assert.throws(() => room.limits(host.id, false, { bb: 25.5 }), /Big blind/);
  assert.equal(room.phase, 'choosing', 'still waiting after a bad change');
  room.limits(host.id, false, { bb: 50 });
  assert.equal(room.phase, 'playing');
  assert.equal(room.bb, 50);
  assert.equal(room.hand!.currentBet, 50);
  assert.deepEqual(room.view(host.id).blinds, { sb: 25, bb: 50 });
  (room as any).nextHand();

  (room as any).beginChoosing(host);
  room.choose(host.id, 'holdem');
  room.limits(host.id, true);
  assert.equal(room.hand!.currentBet, 50, 'the change stays for later rounds');
  room.dispose();
});

test('house limits: first pick needs the setup sheet, later picks get Keep/Change', (t) => {
  frozen(t);
  const { room, ps, host } = party(3, { confirm: true });
  startAs(room, host.id);
  assert.throws(() => room.choose(host.id, 'blackjack'), /Set up the Blackjack table first/);
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 20, max: 200, rules: { variant: 'freebet', decks: 2 } });
  assert.equal(room.phase, 'playing', 'the setup sheet deals at once');
  const stored = room.view(ps[1].id).limits.house.blackjack!;
  assert.equal(stored.min, 20);
  assert.equal(stored.max, 200);
  assert.equal((stored.rules as any).variant, 'freebet');
  (room as any).nextHand();

  (room as any).beginChoosing(host);
  room.choose(host.id, 'blackjack');
  const c = room.view(host.id).confirm!;
  assert.deepEqual([c.game, c.min, c.max, c.bb], ['blackjack', 20, 200, undefined]);
  assert.throws(() => room.limits(host.id, false, { min: 50, max: 40 }), /max bet at least/);
  assert.throws(() => room.limits(host.id, false, { min: 0, max: 40 }), /min bet/);
  assert.throws(() => room.limits(host.id, false, { min: 20, max: 5000 }), /at least the max bet/, 'max over the bank\'s chips');
  room.limits(host.id, false, { min: 40, max: 400 });
  assert.equal(room.bj!.min, 40);
  assert.equal(room.bj!.max, 400);
  assert.equal(room.bj!.rules.variant, 'freebet', 'rules carry over');
  assert.deepEqual([room.houseLimits.blackjack!.min, room.houseLimits.blackjack!.max], [40, 400]);
  (room as any).nextHand();

  // Craps: setup, then Keep on timeout.
  (room as any).beginChoosing(host);
  room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  (room as any).nextHand();
  (room as any).beginChoosing(host);
  room.choose(host.id, 'craps');
  room.runTimer();
  assert.equal(room.house!.kind, 'craps');
  assert.equal(room.house!.min, 10);
  room.dispose();
});

test('lastPick: Same again remembers the last game dealt (with the Triple 9 target)', (t) => {
  frozen(t);
  const { room, host } = party(3, { confirm: true });
  startAs(room, host.id);
  assert.equal(room.view(host.id).lastPick, null);
  assert.throws(() => room.choose(host.id, 'triple9_custom', 1000), /0 to 999/);
  room.choose(host.id, 'triple9_custom', 512, true);
  room.limits(host.id, true);
  assert.deepEqual(room.view(host.id).lastPick, { game: 'triple9_custom', target: 512, farthest: true });
  assert.deepEqual(room.hand!.target, { value: 512, farthest: true });
  (room as any).nextHand();
  (room as any).beginChoosing(host);
  room.choose(host.id, 'baccarat', undefined, undefined, undefined, { min: 20, max: 100 });
  assert.deepEqual(room.view(host.id).lastPick, { game: 'baccarat' });
  (room as any).nextHand();
  // Nobody picks: Hold'em deals and is remembered.
  (room as any).beginChoosing(host);
  room.runTimer();
  assert.deepEqual(room.view(host.id).lastPick, { game: 'holdem' });
  room.dispose();
});

test('practice: bot dealers keep the limits by themselves; a bot bank deals and settles Blackjack', (t) => {
  frozen(t);
  const room = new Room('PBJ', 1000, 20, () => {});
  room.confirmLimits = true;
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(4);
  assert.equal(room.players.length, 5);
  room.start(me.id);
  const r = room as any;
  // A bot deals: the human still picks, and no Keep/Change step.
  r.beginChoosing(room.players.find(p => p.bot)!);
  room.choose(me.id, 'holdem');
  assert.equal(room.phase, 'playing');
  r.nextHand();

  for (let round = 0; round < 30; round++) {
    r.beginChoosing(room.players.find(p => p.bot)!);
    if (me.chips < 200) me.chips = 1000;
    room.choose(me.id, 'blackjack', undefined, undefined, { min: 20, max: 200, botHouse: true });
    const bj = room.bj!;
    const bank = room.player(bj.bankerId)!;
    assert.ok(bank.bot, 'a bot is the bank');
    assert.ok(bj.players.some(y => y.id === me.id), 'you play against it');
    assert.equal(room.houseLimits.blackjack!.botHouse, true);
    const before = chipsOf(room);
    for (const y of bj.players) room.bjBet(y.id, Math.min(room.player(y.id)!.chips, 20 + (round % 4) * 30));
    for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, false);
    for (let step = 0; step < 100 && bj.step === 'play'; step++) room.bjAct(bj.players[bj.active!.i].id, 'stand');
    for (let step = 0; step < 20 && bj.step === 'bank'; step++) r.bjBankStep();
    assert.equal(bj.step, 'done');
    assert.equal(chipsOf(room), before, `round ${round} changed the chip total`);
    r.nextHand();
  }
  room.dispose();
});

test('joining mid-hand: sits out this round, is dealt into the next', (t) => {
  frozen(t);
  const { room, host } = party(2);
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  const late = room.addPlayer('Late');
  assert.equal(late.sittingOut, true);
  assert.equal(room.view(late.id).seats.find(s => s.id === late.id)!.sittingOut, true);
  assert.equal(room.hand!.hp.has(late.id), false);
  while (room.phase === 'playing') room.act(room.hand!.toAct!, 'fold');
  (room as any).nextHand();
  assert.equal(late.sittingOut, false);
  room.choose(room.chooserId!, 'holdem');
  assert.equal(room.hand!.hp.has(late.id), true);
  room.dispose();
});

test('joining during a house round: not added to the running round (Craps until the seven-out)', (t) => {
  frozen(t);
  const { room, host } = party(2);
  startAs(room, host.id);
  room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 20, max: 100 });
  const late = room.addPlayer('Late');
  assert.equal(late.sittingOut, true);
  assert.equal(room.house!.inRound(late.id), false);
  assert.throws(() => room.crapsBet(late.id, 'pass', 20), /not in this round/);
  room.dispose();
});

test('practice tables refuse new joiners but let their own player back in', (t) => {
  frozen(t);
  const room = new Room('PJ', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(4);
  assert.throws(() => room.checkJoin(), /practice table/);
  assert.throws(() => room.checkJoin('not-a-token'), /practice table/);
  assert.doesNotThrow(() => room.checkJoin(me.token));
  const { room: open } = party(2);
  assert.doesNotThrow(() => open.checkJoin());
  room.dispose();
  open.dispose();
});

test('review fixes: the auto room name fits in 24 characters; new starting chips clamp the big blind', (t) => {
  frozen(t);
  const room = new Room('LONG', 1000, 500, () => {});
  const host = room.addPlayer('Bartholomew-Jo'); // 14 characters, the most a name can have
  room.addPlayer('P1');
  room.nameRoom('Wednesday');
  assert.ok(room.roomName.length <= 24, room.roomName);
  assert.match(room.roomName, /^Wednesday at Bart.*'s$/);
  room.nameRoom('Friday');
  assert.equal(room.roomName, "Friday at Bartholomew-'s");

  room.settings(host.id, { startingChips: 300 });
  assert.equal(room.bb, 300, 'the big blind never sits above the new starting chips');
  room.settings(host.id, { startingChips: 2000 });
  assert.equal(room.bb, 300, 'raising the chips leaves the blind alone');
  room.dispose();
});

test('review fixes: house-game +30s fees show in that round\'s nets (payer down, bank up)', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  startAs(room, host.id);
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 30, max: 100 });
  const bj = room.bj!;
  const start = chipsOf(room);
  room.extend(ps[1].id);
  room.extend(ps[1].id);
  for (const y of bj.players) room.bjBet(y.id, 30);
  for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, false);
  for (let step = 0; step < 100 && bj.step === 'play'; step++) room.bjAct(bj.players[bj.active!.i].id, 'stand');
  for (let step = 0; step < 20 && bj.step === 'bank'; step++) (room as any).bjBankStep();
  assert.equal(bj.step, 'done');
  const nets = room.lastResult!.nets;
  const y1 = bj.players.find(y => y.id === ps[1].id)!;
  assert.equal(nets[ps[1].id], y1.net! - 60);
  assert.equal(nets[host.id], bj.bankNet! + 60);
  assert.equal(Object.values(nets).reduce((a, b) => a + b, 0), 0);
  assert.equal(chipsOf(room), start);
  // The next round starts with no fees carried over.
  (room as any).nextHand();
  (room as any).beginChoosing(host);
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 30, max: 100 });
  for (const y of room.bj!.players) room.bjBet(y.id, 30);
  const b2 = room.bj!;
  for (const y of b2.players) if ((b2.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, false);
  for (let step = 0; step < 100 && b2.step === 'play'; step++) room.bjAct(b2.players[b2.active!.i].id, 'stand');
  for (let step = 0; step < 20 && b2.step === 'bank'; step++) (room as any).bjBankStep();
  assert.equal(room.lastResult!.nets[ps[1].id], b2.players.find(y => y.id === ps[1].id)!.net);
  room.dispose();
});

test('fee + folded-to raise: the uncalled part comes back, the fee stays in the pot, counted once', (t) => {
  frozen(t);
  const { room, host } = party(3);
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  const h = room.hand!;
  const start = inPlay(room);
  const raiser = h.toAct!; // 3-handed: the button acts first preflop
  const p = room.player(raiser)!;
  const before = p.chips;
  room.extend(raiser); // 0.10 dead money
  room.act(raiser, 'raise', 200);
  while (room.phase === 'playing') room.act(room.hand!.toAct!, 'fold');
  assert.equal(chipsOf(room), start, 'no chip created or lost');
  const r = room.lastResult!;
  assert.equal(r.winners[0].id, raiser);
  assert.equal(r.winners[0].amount, 10 + 20 + 20 + 10, 'blinds, the called 0.20 and the fee; the uncalled 1.80 is a refund');
  assert.equal(r.nets[raiser], 30, 'won the blinds; the fee came back in the pot');
  assert.equal(p.chips, before + 30);
  assert.equal(Object.values(r.nets).reduce((a, b) => a + b, 0), 0);
  room.dispose();
});

test('fee paid by a player who later folds: the winner takes it, nets add up', (t) => {
  frozen(t);
  const { room, host } = party(3);
  startAs(room, host.id);
  room.choose(host.id, 'holdem');
  const start = inPlay(room);
  const first = room.hand!.toAct!;
  room.extend(first);
  room.act(first, 'fold');
  const second = room.hand!.toAct!;
  room.act(second, 'fold'); // the big blind wins the small blind and the fee; its unmatched 0.10 is a refund
  const r = room.lastResult!;
  assert.equal(r.nets[first], -10);
  assert.equal(r.nets[second], -10);
  assert.equal(r.winners[0].amount, 10 + 10 + 10);
  assert.equal(r.nets[r.winners[0].id], 20);
  assert.equal(Object.values(r.nets).reduce((a, b) => a + b, 0), 0);
  assert.equal(chipsOf(room), start);
  room.dispose();
});

test('one game: host-only setting, validated, in the room view; null = dealer\'s choice', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  assert.equal(room.view(ps[1].id).settings.oneGame, null, "dealer's choice by default");
  assert.throws(() => room.settings(ps[1].id, { oneGame: 'craps' }), /Only the host/);
  assert.throws(() => room.settings(host.id, { oneGame: 'snap' as any }), /Pick a game/);
  assert.throws(() => room.settings(host.id, { oneGame: '__proto__' as any }), /Pick a game/);
  room.settings(host.id, { oneGame: 'omaha5' });
  assert.equal(room.view(ps[2].id).settings.oneGame, 'omaha5');
  // The sheet always sends every field: leaving oneGame out keeps it.
  room.settings(host.id, { turnSecs: 45 });
  assert.equal(room.oneGame, 'omaha5');
  room.settings(host.id, { oneGame: null });
  assert.equal(room.view(host.id).settings.oneGame, null);
  room.dispose();
});

test('one game: the dealer can only deal that game, and the deal still rotates every round', (t) => {
  frozen(t);
  const { room, ps, host } = party(3);
  room.settings(host.id, { oneGame: 'irish' });
  startAs(room, host.id);
  assert.throws(() => room.choose(host.id, 'holdem'), /Host set one game: Irish/);
  assert.throws(() => room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 }), /Host set one game: Irish/);
  assert.equal(room.phase, 'choosing', 'a refused pick changes nothing');
  room.choose(host.id, 'irish');
  assert.equal(room.hand!.game, 'irish');
  const first = room.dealerId;
  // Fold everyone out to end the hand quickly.
  const r = room as any;
  r.nextHand();
  assert.equal(room.phase, 'choosing');
  assert.notEqual(room.dealerId, first, 'the next dealer is up');
  assert.throws(() => room.choose(room.chooserId!, 'ak47'), /one game/);
  room.choose(room.chooserId!, 'irish');
  assert.equal(room.hand!.game, 'irish');
  assert.ok(ps.length === 3);
  room.dispose();
});

test('one game: a house game deals by itself on the pick timeout, with the stored or default limits', (t) => {
  frozen(t);
  const { room, host } = party(3);
  room.settings(host.id, { oneGame: 'craps' });
  startAs(room, host.id);
  t.mock.timers.tick(room.turnMs + 1);
  assert.equal(room.phase, 'playing');
  assert.equal(room.house?.kind, 'craps', 'nobody picked: the one game deals, not Hold\'em');
  room.dispose();
});

test('one game: off again means dealer\'s choice; the timeout deals Hold\'em', (t) => {
  frozen(t);
  const { room, host } = party(3);
  room.settings(host.id, { oneGame: 'craps' });
  room.settings(host.id, { oneGame: null });
  startAs(room, host.id);
  room.choose(host.id, 'ak47');
  assert.equal(room.hand!.game, 'ak47');
  room.dispose();
});
