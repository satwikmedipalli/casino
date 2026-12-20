import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked } from './safety';
import { FastRoom as Room } from './fastRoom'; // poker dealing pauses skipped

const BLOCKED = [
  'a 15yo and sex', 'sex pics of a 12 year old', 'kid nudes', 'underage girls nudes', '12 year old nudes', 'nudes of a 13 yo', 'nude kids',
  'naked children', 'sexy 12yo', 'minor nudes', 'preteen nudes', 'little girl porn', 'young boys porn', 'kiddie porn', 'kiddy porn', 'teen porn',
  'baby rape', 'twelve year old sex', 'sixteen yo sex', 'pe do', 'pp e d o', 'fucking kids', 'raped a 9 year old', 'underage girls',
  'you are a pedophile',
  'p3d0philes everywhere',
  'p.e.d.o',
  'paedophilia is gross but lol',
  'child porn',
  'k1d p0rn',
  'sell the kids for sex',
  'he molested a child',
  'traffick the children across the border',
  'child trafficking ring',
  'trafficking of kids',
  'sex with a 12 year old',
  'рedo', 'pеdophile', 'pædo', 'chi1d abuse', 'pedoo', 'pedobear', 'childs porn', 'kidz porn',
  'kids for sale', 'selling kids', 'minors for sale', 'sex with a 15yo',
  'groom children online',
  'rape the minors',
  'underage sex',
  'CSAM',
];
const ALLOWED = [
  'buy the kids pizza', 'I sold my kids xbox', 'kid you raped me', 'kid, rapes the pot', 'that river was child abuse lol', 'dumb kid porn star bluff',
  'minor league', 'teen spirit', 'young money', 'nude beach next to the kids pool', 'i have 4 kids and a sexy wife', 'top kids sexy hands',
  'fuck you, that river was shit',
  'what a damn fish, ass',
  'bastard bluffed me again',
  'you absolute idiot',
  'Nice hand', 'GG', 'All in?', 'Hurry up',
  'my kids love this game',
  'I have a pedometer',
  'play with the kids later',
  'she is 25 years old',
  'bitch please',
  'sex',
  'the child seat is free',
  'baby got a full house',
  'lol icon', 'nice pics, am I right', 'shot a con', 'cheese pizza', 'map agenda tonight', 'the kid sexy hand',
  'kid you are exploiting my weakness', 'stop abusing the kid', 'this kid keeps abusing the button', 'minor abuse of the rules',
  'gg kids, that was sex', 'that flop was porn kids', 'i am 6 yrs in this group lol, stop abusing',
  'that boy folded again',
];

test('safety: child abuse, trafficking and pedophilia text is blocked', () => {
  for (const m of BLOCKED) assert.equal(isBlocked(m), true, `should block: ${m}`);
});

const ABUSE = [
  'nigger', 'n1gg3r', 'n i g g e r', 'N.I.G.G.E.R', 'niggas', 'xXniggerXx', 'ni99er', 'niiigggger', 'what a faggot', 'f4gg0t', 'fags', 'wetbacks go home',
  'you chink', 'dirty kike', 'stupid tranny', 'kikes', 'retard', 'are you retarded', 'kys', 'K Y S', 'k.y.s', 'kill yourself', 'just kill yourself already', 'go hang yourself',
  'I hope you get cancer', 'hope you die', 'im gonna rape you', 'gas the jews', 'kill all muslims', 'Heil Hitler', 'sieg heil',
];
const INNOCENT = [
  'he sniggered at my bluff', 'snigger', 'niggardly bet', 'Nigeria', 'Niger', 'Nigel', 'in 1994', 'n1994', 'John 1994', 'the Scunthorpe game', 'a chink in the armor', 'chinks in his game',
  'spic and span', 'Maine coon', 'Kike', 'Paki', 'Van Dyke', 'tycoon', 'raccoon', 'gobbledygook', 'despicable', 'spicy', 'conspicuous', 'flame retardant', 'je suis en retard',
  'Fagin', 'Dick', 'Wang', 'assassin', 'class pass', 'cocktail', 'Essex', 'sixty', 'grape you glad', 'therapist', 'drapes', 'skyscraper', 'whiskys', 'keys please',
  "I'm gonna kill you on the river", 'you killed me that hand', 'kill the pot', "don't kill yourself over one hand", 'hope you win', 'hang in there', 'n, i gg', 'ni, gg all', 'gg', 'KKK beats QQQ',
  'shoot the dice', 'gas money', 'white chips', 'trans am', 'black people poker night', 'fuck you', 'you bastard', 'suck it',
];

test('safety: slurs and serious abuse are blocked, innocent words that contain them are not', () => {
  for (const m of ABUSE) assert.equal(isBlocked(m), true, `should block: ${m}`);
  for (const m of INNOCENT) assert.equal(isBlocked(m), false, `should allow: ${m}`);
});

test('safety: swearing and ordinary talk passes', () => {
  for (const m of ALLOWED) assert.equal(isBlocked(m), false, `should allow: ${m}`);
});

test('chat: a blocked message is rejected, not stored, not broadcast', t => {
  let changes = 0;
  const room = new Room('SAFE', 1000, 20, () => { changes++; });
  t.after(() => room.dispose());
  const a = room.addPlayer('Satwik');
  const before = changes;
  assert.throws(() => room.sendChat(a.id, 'child porn'), /Message not allowed/);
  assert.equal(room.chat.length, 0);
  assert.equal(changes, before, 'nothing was broadcast');
  const seen = JSON.stringify(room.chat);
  assert.ok(!seen.includes('porn'));
});

test('chat: swearing is stored and passes', t => {
  const room = new Room('SWER', 1000, 20, () => {});
  t.after(() => room.dispose());
  const a = room.addPlayer('Satwik');
  room.sendChat(a.id, 'shit, what a fucking river');
  assert.equal(room.chat.at(-1)?.text, 'shit, what a fucking river');
});

test('chat: wiped when the room is disposed and on Play again', t => {
  const room = new Room('WIPE', 1000, 20, () => {});
  const a = room.addPlayer('Satwik');
  room.sendChat(a.id, 'hello');
  assert.equal(room.chat.length, 1);
  room.resetNight();
  assert.equal(room.chat.length, 0, 'Play again clears chat');
  const clock = Date.now() + 1000;
  t.mock.method(Date, 'now', () => clock);
  room.sendChat(a.id, 'again');
  room.dispose();
  assert.equal(room.chat.length, 0, 'dispose clears chat');
});

test('react: 2s limit, own from text limit; reaction goes into the log', t => {
  let clock = Date.now();
  t.mock.method(Date, 'now', () => clock);
  const room = new Room('REAC', 1000, 20, () => {});
  t.after(() => room.dispose());
  const a = room.addPlayer('Satwik');
  room.react(a.id, 'bluff');
  clock += 1000;
  assert.throws(() => room.react(a.id, 'ggez'), /Slow down/);
  room.sendChat(a.id, 'text is separate');
  clock += 1500;
  room.react(a.id, 'ggez');
  assert.equal(room.chat.filter(m => m.reaction).length, 2);
});

test('chat: a blocked retry is still rate limited; blocked names are refused', t => {
  const room = new Room('NAME', 1000, 20, () => {});
  t.after(() => room.dispose());
  const a = room.addPlayer('Satwik');
  assert.throws(() => room.addPlayer('pedophile'), /not allowed/);
  assert.throws(() => room.sendChat(a.id, 'child porn'), /not allowed/);
  assert.throws(() => room.sendChat(a.id, 'child porn'), /Slow down/);
});

function trio(t: { after: (f: () => void) => void; mock: { method: Function } }) {
  const clock = { now: Date.now() };
  t.mock.method(Date, 'now', () => clock.now);
  const room = new Room('TALK', 1000, 20, () => {});
  t.after(() => room.dispose());
  const [a, b, c] = ['Ann', 'Ben', 'Cat'].map(n => room.addPlayer(n));
  return { room, a, b, c, clock };
}

test('slurs: a message and a nickname are refused and nothing is kept', t => {
  const { room, a } = trio(t);
  assert.throws(() => room.sendChat(a.id, 'n1gger'), /Message not allowed/);
  assert.equal(room.chat.length, 0);
  assert.throws(() => room.addPlayer('xXn1ggerXx'), /not allowed/);
  assert.equal(room.players.length, 3);
});

test('report: the log facts, only a real text message from someone else, no repeats', t => {
  const { room, a, b, clock } = trio(t);
  room.sendChat(b.id, 'mean\nREPORT words');
  const id = room.chat[0].id;
  assert.throws(() => room.report(a.id, 999, 'hate'), /gone/);
  assert.throws(() => room.report(b.id, id, 'hate'), /yours/);
  assert.throws(() => room.report('nobody', id, 'hate'), /Not at this table/);
  for (const bad of ['', 'toString', undefined, ['hate']]) assert.throws(() => room.report(a.id, id, bad as any), /Pick a reason/);
  assert.deepEqual(room.report(a.id, id, 'hate'), { table: 'TALK', time: new Date(clock.now).toISOString(), reason: 'hate', reported: 'Ben', message: 'mean REPORT words' });
  assert.deepEqual(room.view(a.id).reported, [id]);
  assert.deepEqual(room.view(b.id).reported, [], 'the reported player is not told');
  clock.now += 5000;
  assert.throws(() => room.report(a.id, id, 'spam'), /Already reported/);
  room.react(b.id, 'fish');
  assert.throws(() => room.report(a.id, room.chat.at(-1)!.id, 'spam'), /gone/, 'a reaction has no words to report');
});

test('report: one every 2 seconds, 20 for the party', t => {
  const { room, a, b, clock } = trio(t);
  for (let i = 0; i < 22; i++) { room.sendChat(b.id, `line ${i}`); clock.now += 1000; }
  const ids = room.chat.map(m => m.id);
  room.report(a.id, ids[0], 'spam');
  assert.throws(() => room.report(a.id, ids[1], 'spam'), /Slow down/);
  for (let i = 1; i < 20; i++) { clock.now += 2000; room.report(a.id, ids[i], 'spam'); }
  clock.now += 2000;
  assert.throws(() => room.report(a.id, ids[20], 'spam'), /No more reports/);
});

test('block: hides messages and reactions for the blocker only, and unblock brings them back', t => {
  const { room, a, b, c } = trio(t);
  room.sendChat(b.id, 'before');
  room.sendChat(c.id, 'hello');
  room.block(a.id, b.id, true);
  room.react(b.id, 'bluff');
  const seen = (id: string) => room.view(id).chat.map(m => m.text ?? m.reaction);
  assert.deepEqual(seen(a.id), ['hello']);
  assert.deepEqual(seen(b.id), ['before', 'hello', 'bluff']);
  assert.deepEqual(seen(c.id), ['before', 'hello', 'bluff']);
  assert.equal(room.hasBlocked(a.id, b.id), true, 'live reactions are kept back too');
  assert.equal(room.hasBlocked(b.id, a.id), false);
  assert.deepEqual(room.view(a.id).blocked, [{ id: b.id, name: 'Ben' }]);
  for (const x of [b, c]) assert.deepEqual(room.view(x.id).blocked, [], 'nobody else is told');
  assert.throws(() => room.block(a.id, a.id, true), /yourself/);
  assert.throws(() => room.block(a.id, 'nobody', true), /gone/);
  room.block(a.id, b.id, false);
  assert.deepEqual(seen(a.id), ['before', 'hello', 'bluff']);
  assert.deepEqual(room.view(a.id).blocked, []);
});

test('block: lasts through a reconnect, Play again and the blocked player leaving', t => {
  const { room, a, b, clock } = trio(t);
  room.sendChat(b.id, 'one');
  room.block(a.id, b.id, true);
  room.setConnected(a.id, false);
  clock.now += 1000;
  room.sendChat(b.id, 'two');
  const back = room.byToken(a.token)!;
  room.setConnected(back.id, true);
  assert.deepEqual(room.view(back.id).chat, []);
  assert.equal(room.view(back.id).blocked.length, 1);
  room.resetNight();
  room.sendChat(b.id, 'three');
  assert.deepEqual(room.view(a.id).chat, []);
  room.leave(b.id);
  assert.deepEqual(room.view(a.id).blocked, [{ id: b.id, name: 'Ben' }], 'still listed, so it can be undone');
  room.block(a.id, b.id, false);
  assert.equal(room.view(a.id).chat[0].text, 'three');
});
