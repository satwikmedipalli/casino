import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped

/** +30s in the house games must push the round's real timer, not only the countdown. */
const T0 = 1_800_000_000_000;
function frozen(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 });
}
const chipsOf = (room: Room) => room.players.reduce((n, p) => n + p.chips, 0);

function table(t: TestContext) {
  frozen(t);
  const room = new Room('XTND', 1000, 20, () => {});
  const ps = Array.from({ length: 3 }, (_, i) => room.addPlayer(`P${i}`));
  room.confirmLimits = false;
  room.start(ps[0].id);
  const r = room as any;
  if (room.chooserId !== ps[0].id) r.beginChoosing(room.player(ps[0].id));
  return { room, ps, host: ps[0] };
}

/** Spend 5s, buy +30s, then check the step is still open 1ms before the new end and closes right after. */
function checkPushed(t: TestContext, room: Room, id: string, still: () => boolean) {
  const before = chipsOf(room);
  t.mock.timers.tick(5_000);
  const left = room.view(id).turnMsLeft!;
  room.extend(id);
  assert.equal(room.view(id).turnMsLeft, left + 30_000, 'the countdown moved');
  assert.equal(chipsOf(room), before, 'the fee only moves chips to the house');
  t.mock.timers.tick(left + 30_000 - 1);
  assert.ok(still(), 'the round really waits the extra 30 seconds');
  t.mock.timers.tick(2);
  assert.ok(!still(), 'and then moves on');
}

test('extend: Blackjack bet window really waits +30s', (t) => {
  const { room, ps, host } = table(t);
  room.choose(host.id, 'blackjack', undefined, undefined, { min: 20, max: 100 });
  const bj = room.bj!;
  const id = ps.find(p => p.id !== bj.bankerId)!.id;
  checkPushed(t, room, id, () => room.bj === bj && bj.step === 'bet');
  room.dispose();
});

test('extend: Baccarat bet window really waits +30s', (t) => {
  const { room, ps, host } = table(t);
  room.choose(host.id, 'baccarat', undefined, undefined, undefined, { min: 20, max: 100 });
  const h = room.house as any;
  const id = ps.find(p => p.id !== h.bankerId)!.id;
  checkPushed(t, room, id, () => room.house === h && h.step === 'bet');
  room.dispose();
});

test('extend: Craps shooter pushes the auto-roll back +30s', (t) => {
  const { room, ps, host } = table(t);
  room.choose(host.id, 'craps', undefined, undefined, undefined, undefined, { min: 20, max: 100 });
  const h = room.house as any;
  const shooter = h.shooterId as string;
  const other = ps.find(p => p.id !== shooter && p.id !== h.bankerId);
  if (other) assert.throws(() => room.extend(other.id), /own turn/);
  checkPushed(t, room, shooter, () => room.house === h && h.step === 'bet' && h.rollNo === 0);
  room.dispose();
});
