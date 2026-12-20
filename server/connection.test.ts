// The app's connection (src/connection.ts) against the real server.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { WebSocket as WS } from 'ws';
import type { ClientMsg, ServerMsg, TableView } from '../shared/types';
import { openConnection, STALE_MS } from '../src/connection';
import { EMPTY_MS, forgetEmpty } from './forget';
import { Room } from './table';

// Node's own WebSocket does not report a failed connection as closed, as every browser does.
class Socket extends WS { constructor(url: string) { super(url); this.on('error', () => {}); } }
globalThis.WebSocket = Socket as unknown as typeof WebSocket;

const PORT = 3177;
let server: ChildProcess;
before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((ok, bad) => {
    server.stdout!.on('data', d => { if (/Poker server/.test(String(d))) ok(); });
    server.on('exit', c => bad(new Error(`server stopped: ${c}`)));
  });
});
const all: { close: () => void }[] = [];
after(() => { all.forEach(c => c.close()); server.removeAllListeners('exit'); server.kill(); });

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(what: string, f: () => unknown, ms = 40_000) {
  for (const end = Date.now() + ms; !f(); await wait(20)) if (Date.now() > end) throw new Error(`never: ${what}`);
}

/** A player in the app, with the bookkeeping src/net.ts does. `url` can be pointed at nothing to lose the network. */
function player(name: string) {
  const p = {
    s: null as TableView | null, seat: null as { code: string; token: string } | null,
    url: `ws://localhost:${PORT}/ws`, states: [] as TableView[], lost: [] as ClientMsg[], joined: 0, errors: [] as string[], drop: false,
  };
  const c = openConnection({
    url: () => p.url, native: true,
    rejoin: () => p.seat && { t: 'join', name, ...p.seat },
    onConnected: () => {},
    onLost: m => p.lost.push(m),
    onMessage: (m: ServerMsg) => {
      if (m.t === 'joined') { p.seat = { code: m.code, token: m.token }; p.joined++; }
      if (m.t === 'state') { p.s = m.state; p.states.push(m.state); }
      if (m.t === 'error') p.errors.push(m.message);
      if (m.t === 'left') p.seat = p.s = null;
    },
  });
  all.push(c);
  return Object.assign(p, { c, name });
}
type P = ReturnType<typeof player>;
async function party() {
  const a = player('Ann'), b = player('Bob');
  a.c.send({ t: 'create', name: 'Ann', startingChips: 10_000, bb: 20 });
  await until('party', () => a.s);
  b.c.send({ t: 'join', code: a.s!.code, name: 'Bob' });
  await until('both in', () => a.s!.seats.length === 2 && b.s);
  return [a, b];
}
const dealer = (ps: P[]) => ps.find(p => p.s!.chooserId === p.s!.you)!;
const left = (p: P) => p.s!.turnMsLeft!;

/** Comes back to the app: nobody sees the player away and the clock keeps running from where it was. */
async function renewed(me: P, other: P) {
  const before = left(me);
  assert.ok(before > 15_000, `a full turn to begin with, ${before}`);
  other.states = [];
  const n = me.joined;
  me.c.renew();
  await until('back', () => me.joined > n);
  await wait(300);
  assert.ok(other.states.length > 0);
  assert.ok(other.states.every(s => s.seats.every(x => x.connected)), 'never shown as away');
  assert.ok(left(me) > 12_000 && left(me) <= before, `${left(me)} left of ${before}`);
}
async function gone(me: P, other: P) {
  me.c.close();
  await until('seen as away', () => other.s!.seats.some(x => !x.connected), 3000);
  assert.ok(left(other) <= 10_000, `really leaving cuts the turn: ${left(other)}`);
}

test("Hold'em: coming back to the app keeps the turn, leaving cuts it", async () => {
  const ps = await party();
  ps[0].c.send({ t: 'start' });
  await until('pick', () => ps[0].s!.phase === 'choosing');
  dealer(ps).c.send({ t: 'choose', game: 'holdem' });
  await until('a turn', () => ps.every(p => p.s!.toAct));
  const me = ps.find(p => p.s!.toAct === p.s!.you)!, other = ps.find(p => p !== me)!;
  await renewed(me, other);
  await gone(me, other);
  other.c.close();
});

test('Blackjack: the same for a turn', async () => {
  for (let tries = 0; tries < 5; tries++) { // a natural ends a hand with no turn
    const ps = await party();
    ps[0].c.send({ t: 'start' });
    await until('pick', () => ps[0].s!.phase === 'choosing');
    dealer(ps).c.send({ t: 'choose', game: 'blackjack', bj: { min: 20, max: 200, noDealer: true } });
    await until('bets', () => ps.every(p => p.s!.bj?.step === 'bet'));
    for (const p of ps) p.c.send({ t: 'bj_bet', amount: 20 });
    const turn = (p: P) => { const bj = p.s!.bj!; return bj.step === 'play' && !bj.turn && bj.active != null && left(p) > 15_000; };
    await until('a turn or the end', () => {
      for (const p of ps) if (p.s!.bj?.step === 'insurance') p.c.send({ t: 'bj_insure', take: false });
      return turn(ps[0]) || ps[0].s!.bj?.step === 'done' || ps[0].s!.phase !== 'playing';
    });
    if (!turn(ps[0])) { ps.forEach(p => p.c.close()); continue; }
    const me = ps.find(p => p.s!.bj!.active!.id === p.s!.you)!, other = ps.find(p => p !== me)!;
    await renewed(me, other);
    await gone(me, other);
    other.c.close();
    return;
  }
  assert.fail('five naturals in a row');
});

test('Baccarat: the same while peeling a card', async () => {
  const ps = await party();
  ps[0].c.send({ t: 'start' });
  await until('pick', () => ps[0].s!.phase === 'choosing');
  dealer(ps).c.send({ t: 'choose', game: 'baccarat', bac: { min: 20, max: 200, rules: { variant: 'squeeze' }, noDealer: true } });
  await until('bets', () => ps.every(p => p.s!.bac?.step === 'bet'));
  for (const p of ps) p.c.send({ t: 'bac_bet', bets: { player: 20 } });
  await until('a peel', () => ps.every(p => p.s!.bac?.step === 'squeeze' && p.s!.bac.focus?.by));
  const me = ps.find(p => p.s!.bac!.focus!.by === p.s!.you)!, other = ps.find(p => p !== me)!;
  await renewed(me, other);
  await gone(me, other);
  other.c.close();
});

test('a create whose answer never came makes one party, not two', async () => {
  const a = player('Ann');
  await wait(200);
  a.c.send({ t: 'create', name: 'Ann', startingChips: 1000, bb: 20 });
  a.c.send({ t: 'create', name: 'Ann', startingChips: 1000, bb: 20 }); // a double tap
  a.c.renew(); // before any answer
  await until('party', () => a.s);
  await wait(300);
  const { code } = a.seat!;
  assert.equal(a.s!.seats.length, 1);
  // The same request again, as a phone that heard nothing would send it.
  const ask = JSON.stringify({ t: 'create', name: 'Ann', startingChips: 1000, bb: 20, ref: 'r'.repeat(32) });
  const codes: string[] = [];
  for (let i = 0; i < 2; i++) {
    const w = new WebSocket(a.url);
    await new Promise(r => { w.onopen = r; });
    codes.push(await new Promise<string>(ok => { w.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.t === 'joined') ok(m.code); }; w.send(ask); }));
    w.close();
  }
  assert.equal(codes[0], codes[1]);
  assert.notEqual(codes[0], code);
  // And a join: one seat.
  const join = JSON.stringify({ t: 'join', code, name: 'Bob', ref: 'b'.repeat(32) });
  for (let i = 0; i < 2; i++) {
    const w = new WebSocket(a.url);
    await new Promise(r => { w.onopen = r; });
    await new Promise<void>(ok => { w.onmessage = e => { if (JSON.parse(String(e.data)).t === 'joined') ok(); }; w.send(join); });
    w.close();
  }
  await wait(200);
  assert.equal(a.s!.seats.length, 2);
  a.c.close();
});

test('offline taps: late ones are reported, quick ones and Leave still arrive', async () => {
  const [a, b] = await party();
  const good = a.url;
  a.url = 'ws://localhost:3178/ws'; // nobody there
  a.c.lost();
  a.c.send({ t: 'chat', text: 'too late' });
  await wait(STALE_MS + 200);
  assert.deepEqual(a.lost, [{ t: 'chat', text: 'too late' }], 'told at once, not when the network is back');
  a.url = good;
  a.c.send({ t: 'chat', text: 'in time' });
  await until('back', () => b.s!.chat.some(m => m.text === 'in time'), 5000);
  assert.ok(!b.s!.chat.some(m => m.text === 'too late'));
  a.url = 'ws://localhost:3178/ws';
  a.c.lost();
  a.c.send({ t: 'leave' });
  await wait(STALE_MS + 200);
  assert.ok(a.s, 'still at the table until the server hears it');
  a.url = good;
  await until('left', () => !a.seat && b.s!.seats.length === 1, 5000);
  assert.equal(a.lost.length, 1);
  b.c.close();
});

test('a practice table is forgotten an hour after its player disappears', () => {
  const room = new Room('PRAC', 1000, 20, () => {});
  room.practice = true;
  const me = room.addPlayer('Ann');
  room.addBots(4);
  const rooms = new Map([['PRAC', room]]), seen = new Map<string, number>();
  forgetEmpty(rooms, seen, 0);
  forgetEmpty(rooms, seen, EMPTY_MS * 2);
  assert.ok(rooms.has('PRAC'), 'kept while the player is here');
  room.setConnected(me.id, false);
  forgetEmpty(rooms, seen, EMPTY_MS * 3);
  assert.ok(rooms.has('PRAC'), 'the hour starts when the player goes');
  forgetEmpty(rooms, seen, EMPTY_MS * 3 + 1);
  assert.ok(!rooms.has('PRAC'));
  forgetEmpty(rooms, seen, EMPTY_MS * 3 + 2);
  assert.equal(seen.size, 0);
});
