import test from 'node:test';
import assert from 'node:assert/strict';
import { BaccaratRound } from './baccarat';
import type { Host } from './baccarat';
import { CrapsRound } from './craps';
import { chipSizes } from '../src/common/chips';

const names = new Map([['h', 'House'], ['a', 'Ann'], ['b', 'Bo'], ['c', 'Cy']]);
function host(): Host {
  return {
    player: id => (names.has(id) ? ({ id, name: names.get(id)!, chips: 100000, bot: false } as any) : undefined),
    say() {}, timed() {}, schedule() {}, timeLeft: () => 0, bot() {}, finish() {}, chipStep: 25, turnMs: 30_000,
    event() {}, clearEvents() {}, result() {}, shooterStreak() {},
  } as Host;
}
const rules = { variant: 'classic', sides: { pairs: false, dragon: false, bigsmall: false }, mini: false } as const;

test('chipSizes', () => {
  assert.deepEqual(chipSizes(100, 100000, 100000), [100, 200, 500, 1000]);
  assert.deepEqual(chipSizes(100, 300, 100000), [100, 200, 300]);
  assert.deepEqual(chipSizes(100, 100000, 350), [100, 200, 350]);
  assert.deepEqual(chipSizes(100, 100000, 100), [100]);
  assert.deepEqual(chipSizes(100, 100000, 99), []);
  assert.deepEqual(chipSizes(0, 10, 10), []);
});

test('baccarat turn(): null while betting, squeezer while squeezing, decider in chemmy draw', () => {
  const r = new BaccaratRound(host(), 'h', 100, 10000, rules as any, ['a', 'b'], []);
  assert.equal(r.turn(), null);
  r.squeezer = { player: 'a', banker: 'b' };
  r.step = 'squeeze'; r.focus = { side: 'player', i: 0, by: 'a', open: false, edge: 's', amt: 0 };
  assert.equal(r.turn(), 'a');
  r.focus = { side: 'banker', i: 0, by: 'b', open: false, edge: 's', amt: 0 };
  assert.equal(r.turn(), 'b');
  r.step = 'deal'; r.focus = { side: 'banker', i: 1, by: null, open: false, edge: 's', amt: 0 };
  assert.equal(r.turn(), null, 'the table turning a card waits on nobody');
  r.step = 'draw'; r.decider = 'c';
  assert.equal(r.turn(), 'c');
});

test('baccarat and craps views expose every seat bets by spot (5.6)', () => {
  const bac = new BaccaratRound(host(), 'h', 100, 10000, rules as any, ['a', 'b'], []);
  bac.bet('a', { player: 200 });
  bac.bet('b', { banker: 300 });
  const v = bac.view('a');
  assert.deepEqual(v.seats.find(y => y.id === 'b')!.bets, { banker: 300 });
  assert.deepEqual(v.seats.find(y => y.id === 'a')!.bets, { player: 200 });

  const cr = new CrapsRound(host(), 'h', 100, 10000, ['a', 'b']);
  assert.equal(cr.turn(), cr.shooterId);
  cr.bet('b', 'pass', 200);
  const cv = cr.view();
  assert.deepEqual(cv.seats.find(y => y.id === 'b')!.bets.pass, 200);
});
