import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBlocked } from './safety';
import { Room } from './table';

const BLOCKED = [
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
