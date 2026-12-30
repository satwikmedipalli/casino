import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FastRoom as Room } from './fastRoom';
import { Leagues, MemoryLeagueStore, leagueView, monthOf, prevMonth, recap, seasonRows } from './league';
import type { LeagueDoc } from './league';
import type { NightSummary } from '../shared/types';

// ---------- season math ----------

const DEC = Date.UTC(2026, 11, 12, 3); // Sat 12 Dec 2026 03:00 UTC
const NOV = Date.UTC(2026, 10, 20, 3);

function doc(): LeagueDoc {
  const m = (id: string, name: string) => ({ id, name, tokenHash: 'x', joinedAt: 0 });
  return {
    v: 1, code: 'ABCDEF', name: 'Friday Club', createdAt: 0,
    members: [m('a', 'Ann'), m('b', 'Ben'), m('c', 'Cat'), m('d', 'Dev')],
    nights: [
      { id: '1', at: NOV, month: '2026-11', roomName: "Friday at Ann's", tournament: false, results: [
        { memberId: 'a', net: 900, place: 1 }, { memberId: 'b', net: -100, place: 2 }, { memberId: 'c', net: -800, place: 3 }] },
      { id: '2', at: DEC, month: '2026-12', roomName: "Friday at Ben's", tournament: false, results: [
        { memberId: 'b', net: 1500, place: 1 }, { memberId: 'a', net: 200, place: 2 }, { memberId: 'c', net: -1700, place: 3 }] },
      { id: '3', at: DEC, month: '2026-12', roomName: "Saturday at Cat's", tournament: false, results: [
        { memberId: 'c', net: 600, place: 1 }, { memberId: 'a', net: 100, place: 2 }, { memberId: 'b', net: -700, place: 3 }] },
      { id: '4', at: DEC, month: '2026-12', roomName: "Sunday at Ann's", tournament: true, results: [
        { memberId: 'c', net: 0, place: 1 }, { memberId: 'a', net: 0, place: 2 }, { memberId: 'b', net: 0, place: 3 }] },
    ],
  };
}

test('season table: cash nights add up net, tournaments give trophies, only who played is listed', () => {
  const rows = seasonRows(doc(), '2026-12');
  assert.deepEqual(rows.map(r => [r.name, r.nights, r.net, r.wins, r.trophies, r.best]), [
    ['Ben', 3, 800, 1, 0, 1500],
    ['Ann', 3, 300, 0, 0, 200],
    ['Cat', 3, -1100, 1, 1, 600],
  ]);
  assert.ok(!rows.some(r => r.name === 'Dev'), 'Dev never played');
});

test('recap: champion, biggest night, most nights and trophies', () => {
  const r = recap(doc(), '2026-12');
  assert.equal(r.label, 'December 2026');
  assert.deepEqual(r.champion, { name: 'Ben', net: 800 });
  assert.deepEqual(r.biggestNight, { name: 'Ben', net: 1500, roomName: "Friday at Ben's" });
  assert.deepEqual(r.mostNights, { name: 'Ben', nights: 3 });
  assert.deepEqual(r.trophies, [{ name: 'Cat', count: 1 }]);
  const empty = recap(doc(), '2026-06');
  assert.equal(empty.champion, null);
  assert.equal(empty.rows.length, 0);
});

test('view: this month is the season, last month is the recap, in the viewer\'s time zone', () => {
  const v = leagueView(doc(), 'a', DEC);
  assert.equal(v.season.month, '2026-12');
  assert.equal(v.lastSeason?.month, '2026-11');
  assert.deepEqual(v.lastSeason?.champion, { name: 'Ann', net: 900 });
  assert.deepEqual(v.trophyCase, [{ name: 'Cat', count: 1 }]);
  assert.equal(v.nights[0].roomName, "Sunday at Ann's", 'most recent first');
  assert.equal(v.you, 'a');
  // 1 Dec 02:00 UTC is still 30 Nov in New York (tz +300).
  assert.equal(monthOf(Date.UTC(2026, 11, 1, 2), 300), '2026-11');
  assert.equal(monthOf(Date.UTC(2026, 11, 1, 2)), '2026-12');
  assert.equal(prevMonth('2027-01'), '2026-12');
});

// ---------- the league service ----------

test('create, join, view: a private key per phone, names unique in a league', async () => {
  const store = new MemoryLeagueStore();
  const L = new Leagues(store);
  const made = await L.create('  Friday   Club ', 'Satwik');
  assert.match(made.view.code, /^[A-Z]{6}$/);
  assert.equal(made.view.name, 'Friday Club');
  assert.ok(made.token.length >= 30);
  const saved = store.docs.get(made.view.code)!;
  assert.ok(!JSON.stringify(saved).includes(made.token), 'only a hash of the key is stored');

  const joined = await L.join(made.view.code.toLowerCase(), 'Ravi');
  assert.equal(joined.view.members.length, 2);
  await assert.rejects(L.join(made.view.code, 'satwik'), /already called/);
  await assert.rejects(L.join('NOPE', 'X'), /6 letters/);
  await assert.rejects(L.join('ZZZZZZ', 'X'), /not found/);
  await assert.rejects(L.create('', 'X'), /name/);
  await assert.rejects(L.create('Club', ''), /Pick a name/);

  const v = await L.view(made.view.code, joined.token);
  assert.equal(v.you, joined.view.you);
  await assert.rejects(L.view(made.view.code, 'wrong-key'), /not in Friday Club/);
});

test('record: needs 2 members, leaves out strangers, and nights saved together never overwrite each other', async () => {
  const store = new MemoryLeagueStore();
  const L = new Leagues(store);
  const a = await L.create('Club', 'Ann');
  const b = await L.join(a.view.code, 'Ben');
  const code = a.view.code;
  const night = (net: number) => ({ roomName: 'Night', endedAt: DEC, tz: 0, tournament: false, results: [
    { memberId: a.view.you, net, place: 1 }, { memberId: b.view.you, net: -net, place: 2 }, { memberId: 'stranger', net: 5, place: 3 }] });
  await Promise.all([L.record(code, night(100)), L.record(code, night(200)), L.record(code, night(300))]);
  const d = store.docs.get(code)!;
  assert.equal(d.nights.length, 3);
  assert.ok(d.nights.every(n => n.results.length === 2), 'the stranger is left out');
  await assert.rejects(L.record(code, { ...night(1), results: [{ memberId: a.view.you, net: 1, place: 1 }] }), /at least 2 members/);
  assert.equal(store.docs.get(code)!.nights.length, 3, 'a failed save changes nothing');
  // A fresh server (empty cache) reads the same league back.
  const again = new Leagues(store);
  const v = await again.view(code, b.token, 0);
  assert.equal(v.nights.length, 3);
});

// ---------- the table ----------

function party(n = 3) {
  const room = new Room('LEAG', 1000, 20, () => {});
  const ps = Array.from({ length: n }, (_, i) => room.addPlayer(`P${i}`));
  return { room, ps, r: room as any };
}

test('league night: host picks it in the lobby, members are linked once, results are members only, best first', () => {
  const { room, ps, r } = party(3);
  const nights: NightSummary[] = [];
  room.onNightOver = sm => nights.push(sm);
  assert.throws(() => room.setLeague(ps[1].id, { code: 'ABCDEF', name: 'Club' }), /Only the host/);
  room.setLeague(ps[0].id, { code: 'ABCDEF', name: 'Club' });
  room.linkLeague(ps[0].id, 'ABCDEF', 'm0');
  room.linkLeague(ps[1].id, 'ABCDEF', 'm1');
  assert.throws(() => room.linkLeague(ps[2].id, 'ABCDEF', 'm1'), /already at this table/);
  assert.throws(() => room.linkLeague(ps[2].id, 'OTHERS', 'm2'), /not playing for that league/);
  const v = room.view(ps[1].id);
  assert.deepEqual(v.league, { code: 'ABCDEF', name: 'Club', linked: true, members: 2, saved: null });
  assert.equal(room.view(ps[2].id).league?.linked, false);

  room.start(ps[0].id);
  assert.throws(() => room.setLeague(ps[0].id, null), /before the first hand/);
  room.choose(room.chooserId!, 'holdem');
  while (room.phase === 'playing' && room.hand?.toAct) room.act(room.hand.toAct, 'fold');
  r.runTimer();
  room.endNight(ps[0].id);
  assert.equal(nights.length, 1, 'saved once, when the night froze');
  const res = room.leagueResults(nights[0]);
  assert.equal(res.length, 2, 'P2 is not a member');
  assert.deepEqual(res.map(x => x.place), [1, 2]);
  const byPlayer = new Map(nights[0].ranking.map(x => [x.id, x.net]));
  assert.equal(res[0].net, Math.max(byPlayer.get(ps[0].id)!, byPlayer.get(ps[1].id)!));
  room.dispose();
});

test('tournament: set up in the lobby, poker only, no rebuys, no new players once it starts', () => {
  const { room, ps } = party(3);
  assert.throws(() => room.setTournament(ps[1].id, true), /Only the host/);
  assert.throws(() => room.setTournament(ps[0].id, true, 7), /every 5, 10, 15, 20/);
  room.settings(ps[0].id, { oneGame: 'blackjack' });
  room.setTournament(ps[0].id, true, 5);
  assert.equal(room.oneGame, null, 'a house game as one game goes back to dealer\'s choice');
  assert.throws(() => room.settings(ps[0].id, { oneGame: 'craps' }), /poker only/);
  const lobby = room.view(ps[0].id).tournament!;
  assert.equal(lobby.running, false);
  assert.equal(lobby.levelMins, 5);

  room.start(ps[0].id);
  assert.throws(() => room.choose(room.chooserId!, 'blackjack'), /poker only/);
  assert.throws(() => room.checkJoin(), /tournament is under way/);
  room.checkJoin(ps[1].token); // a player coming back is fine
  assert.throws(() => room.setTournament(ps[0].id, false), /before the first hand/);
  ps[2].chips = 0;
  assert.throws(() => room.rebuy(ps[2].id), /No rebuys/);
  room.dispose();
});

test('tournament: blinds go up 1.5x per level on the clock, never above the starting stack', () => {
  const { room, ps, r } = party(2);
  room.setTournament(ps[0].id, true, 10);
  room.start(ps[0].id);
  assert.equal(room.view(ps[0].id).tournament!.level, 1);
  r.tStartedAt = Date.now() - 25 * 60_000; // two levels in
  room.choose(room.chooserId!, 'holdem');
  assert.equal(room.bb, 45, '20 → 30 → 45');
  const t = room.view(ps[0].id).tournament!;
  assert.equal(t.level, 3);
  assert.equal(t.nextBb, 68);
  assert.ok(t.nextInMs! > 4 * 60_000 && t.nextInMs! <= 5 * 60_000);
  assert.ok(room.log.some((l: string) => /Blinds up: 0.22\/0.45/.test(l)));
  r.tStartedAt = Date.now() - 500 * 60_000;
  assert.equal(r.tBb(r.tLevel()), 1000, 'capped at the starting chips');
  room.dispose();
});

test('tournament: players go out, the last one standing wins the trophy, places run backwards from the winner', () => {
  const { room, ps, r } = party(3);
  const nights: NightSummary[] = [];
  room.onNightOver = sm => nights.push(sm);
  room.setLeague(ps[0].id, { code: 'ABCDEF', name: 'Club' });
  ps.forEach((p, i) => room.linkLeague(p.id, 'ABCDEF', `m${i}`));
  room.setTournament(ps[0].id, true, 20);
  room.start(ps[0].id);
  for (let hand = 0; hand < 60 && room.phase !== 'night_over'; hand++) {
    if (room.phase === 'choosing') room.choose(room.chooserId!, 'holdem');
    while (room.phase === 'playing' && room.hand?.toAct) {
      const id = room.hand.toAct;
      room.act(id, 'allin');
    }
    if (room.phase === 'showdown') r.runTimer();
  }
  assert.equal(room.phase, 'night_over');
  const sm = nights[0];
  assert.ok(sm?.tournament?.winner, 'someone won');
  const winner = room.players.find(p => p.chips > 0)!;
  assert.equal(sm.tournament!.winner!.id, winner.id);
  assert.equal(winner.chips, 3000, 'the winner holds every chip');
  assert.deepEqual(sm.tournament!.places.map(p => p.place), [1, 2, 3]);
  assert.equal(sm.tournament!.places[0].id, winner.id);
  const res = room.leagueResults(sm);
  assert.deepEqual(res.map(x => x.place), [1, 2, 3]);
  assert.equal(res[0].memberId, `m${ps.findIndex(p => p.id === winner.id)}`);

  room.playAgain(ps[0].id);
  assert.equal(room.bb, 20, 'blinds back to the start for the next night');
  assert.equal(room.view(ps[0].id).tournament!.running, false);
  assert.ok(room.players.every(p => p.chips === 1000));
  room.dispose();
});

test('tournament ended early by the host: no winner, so nobody gets the trophy', () => {
  const { room, ps, r } = party(3);
  const nights: NightSummary[] = [];
  room.onNightOver = sm => nights.push(sm);
  room.setLeague(ps[0].id, { code: 'ABCDEF', name: 'Club' });
  ps.forEach((p, i) => room.linkLeague(p.id, 'ABCDEF', `m${i}`));
  room.setTournament(ps[0].id, true, 20);
  room.start(ps[0].id);
  room.choose(room.chooserId!, 'holdem');
  while (room.phase === 'playing' && room.hand?.toAct) room.act(room.hand.toAct, 'fold');
  r.runTimer();
  room.endNight(ps[0].id);
  const t = nights[0].tournament!;
  assert.equal(t.winner, null);
  assert.equal(t.places.length, 3);
  assert.deepEqual(room.leagueResults(nights[0]).map(x => x.place), [2, 3, 4]);
  room.dispose();
});
