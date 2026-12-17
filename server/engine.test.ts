import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestHand, bestUsing, bestWild, eval5, triple9Number, worstHand } from './evaluate';
import { isAK47Wild } from '../shared/types';
import { Room } from './table';
import { bankDraws, botMove, busterPay, isBlackjack, perfectPairs, settleHand, total, twentyOnePlus3 } from './blackjack';

const score = (s: string) => eval5(s.split(' ')).score;

test('hand ranking order', () => {
  const ladder = [
    'As Ks Qs Js Ts', // royal
    '9h 8h 7h 6h 5h', // straight flush
    '5d 4d 3d 2d Ad', // steel wheel
    'Qc Qd Qh Qs 2c', // quads
    'Kc Kd Kh 2s 2c', // full house
    'Ah 9h 7h 4h 2h', // flush
    'Tc 9d 8h 7s 6c', // straight
    '5c 4d 3h 2s Ac', // wheel
    '7c 7d 7h Ks 2c', // trips
    'Jc Jd 4h 4s Ac', // two pair, ace kicker
    'Jc Jd 4h 4s Kc', // two pair, king kicker
    'Ac Ad 9h 5s 2c', // pair
    'Ac Qd 9h 5s 2c', // high card
  ];
  for (let i = 1; i < ladder.length; i++) {
    assert.ok(score(ladder[i - 1]) > score(ladder[i]), `${ladder[i - 1]} should beat ${ladder[i]}`);
  }
  assert.equal(score('Ah Kd 9c 5s 2h'), score('As Kc 9d 5h 2s'));
});

test('best of seven and names', () => {
  assert.equal(bestHand('As Ks Qs Js Ts 2c 3d'.split(' ')).name, 'Royal Flush');
  assert.equal(bestHand('Kh Kd 2c 2s 2h 9d 4c'.split(' ')).name, 'Full House, Twos full of Kings');
  assert.equal(bestHand('Ac 2d 3h 4s 5c Kd Qc'.split(' ')).name, 'Straight, Five high');
});

function table(stacks: number[], bb = 20) {
  const room = new Room('TEST', 1000, bb, () => {});
  const ps = stacks.map((c, i) => { const p = room.addPlayer(`P${i}`); p.chips = c; return p; });
  return { room, ps };
}

test('heads up: dealer posts small blind and acts first preflop, BB acts first after', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  assert.equal(h.sbId, room.dealerId);
  assert.equal(h.toAct, room.dealerId);
  room.act(room.dealerId!, 'call');
  assert.equal(h.toAct, h.bbId);
  room.act(h.bbId, 'check');
  assert.equal(h.board.length, 3);
  assert.equal(h.toAct, h.bbId);
  room.dispose();
});

test('side pots with three all-ins of different sizes', () => {
  const { room, ps } = table([100, 300, 600]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  // Rig the cards: P0 best, P1 second, P2 worst.
  h.hp.get(ps[0].id)!.hole = ['As', 'Ad'];
  h.hp.get(ps[1].id)!.hole = ['Ks', 'Kd'];
  h.hp.get(ps[2].id)!.hole = ['7c', '2d'];
  // Cards come off the end: burn, 3h 8c 9s, burn, Jd, burn, 4c.
  h.deck = ['4c', '2s', 'Jd', '2h', '9s', '8c', '3h', '2c'];
  while (room.phase === 'playing' && h.toAct) room.act(h.toAct, 'allin');
  // Run out the board synchronously.
  while (room.phase === 'playing') (room as any).endStreet();
  assert.equal(room.phase, 'showdown');
  const chips = Object.fromEntries(ps.map(p => [p.name, p.chips]));
  assert.deepEqual(chips, { P0: 300, P1: 400, P2: 300 });
  room.dispose();
});

test('fold to a raise awards the pot and keeps chips conserved', () => {
  const { room, ps } = table([1000, 1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  const first = h.toAct!;
  room.act(first, 'raise', 60);
  room.act(h.toAct!, 'fold');
  room.act(h.toAct!, 'fold');
  assert.equal(room.phase, 'showdown');
  assert.equal(room.player(first)!.chips, 1030);
  assert.equal(room.players.reduce((s, p) => s + p.chips, 0), 3000);
  room.dispose();
});

test('cannot raise below the minimum, short all-in call is allowed', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'holdem');
  const h = room.hand!;
  const sb = h.sbId;
  room.player(h.bbId)!.chips = 15; // BB has 15 behind after posting 20
  assert.throws(() => room.act(sb, 'raise', 30), /Minimum is 0.40/);
  room.act(sb, 'raise', 100);
  room.act(h.bbId, 'allin');
  while (room.phase === 'playing') (room as any).endStreet();
  assert.equal(room.players.reduce((s, p) => s + p.chips, 0), 1035);
  room.dispose();
});

test('AK47 wild cards', () => {
  const w = (s: string) => bestWild(s.split(' '), isAK47Wild).name;
  assert.equal(w('Qs Qd 9c 8h 2s 3d 5c'), 'Pair of Queens'); // no wilds
  assert.equal(w('As Qd 9c 8h 2s 3d 5c'), 'Pair of Queens'); // wild ace pairs the queen
  assert.equal(w('Ah 4d Qs Qd 9c 8h 2s'), 'Four Queens'); // two wilds + pair, no five of a kind
  assert.equal(w('Kh Ts Js Qs 2c 3d 5c'), 'Pair of Queens'); // one wild can't finish T-J-Q
  assert.equal(w('Kh Ts Js Qs 9s 3d 5c'), 'Straight Flush, King high'); // wild becomes the K of spades
  assert.equal(w('Kh Ad Js Qs Ts 3d 5c'), 'Royal Flush'); // two wilds fill A and K of spades
  assert.equal(w('Ah Ks 4d 7c Qs 2d 3c'), 'Royal Flush'); // four wilds + Q
  assert.equal(w('Ah Ks 4d 7c 9s 2d 3c'), 'Straight Flush, King high'); // 9 natural + 4 wilds: 9-K spades
  assert.equal(w('As Kd 4h 7c Ac Kh 4s'), 'Royal Flush'); // seven wilds
  assert.equal(w('7s 9h 8d Tc 2s 3h 5c'), 'Pair of Tens'); // 8-9-T plus one wild is only 4 to a straight
  assert.equal(w('7s 9h 8d Tc Js 3h 2c'), 'Straight, Queen high'); // wild 7 becomes the Q
});

test('3 Card plays the best 2 of 3', () => {
  // 8-9-T in hand with J-Q on board is a straight in Hold'em, but only 2 of the 3 may play.
  const board = ['Jd', 'Qs', '2c', '3d', '5h'];
  assert.equal(bestHand(['8h', '9h', 'Tc', ...board]).name, 'Straight, Queen high');
  assert.equal(bestUsing(['8h', '9h', 'Tc'], board, 2).name, 'Queen High');
});

function playTo(room: Room, until: (r: Room) => boolean) {
  for (let i = 0; i < 200 && !until(room); i++) {
    const h = room.hand!;
    if (h.pending) {
      for (const x of h.hp.values()) {
        if (x.folded || x.ready) continue;
        if (h.pending.kind === 'arrange') room.arrange(x.id, [...x.hole]);
        else if (h.pending.kind === 'drop_pair') room.discard(x.id, x.hole.slice(0, 2));
        else room.discard(x.id, x.hole.slice(0, h.pending.count));
      }
    } else if (h.toAct) room.act(h.toAct, 'call');
    else break;
  }
}

test('5 Card Omaha drops one before each board street, 2 left for the river', () => {
  const { room, ps } = table([1000, 1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'omaha5');
  const h = room.hand!;
  assert.equal([...h.hp.values()][0].hole.length, 5);
  assert.equal(h.pending?.kind, 'drop');
  assert.equal(h.toAct, null);
  assert.throws(() => room.act(h.bbId, 'check'));
  const counts: Record<string, number> = {};
  for (let i = 0; i < 100 && room.phase === 'playing'; i++) {
    if (h.pending) {
      for (const x of h.hp.values()) if (!x.ready) room.discard(x.id, x.hole.slice(0, 1));
    } else {
      counts[h.street] = [...h.hp.values()][0].hole.length; // cards held while betting
      room.act(h.toAct!, 'call');
    }
  }
  assert.deepEqual(counts, { preflop: 4, flop: 3, turn: 2, river: 2 });
  assert.equal(room.phase, 'showdown');
  assert.equal(room.players.reduce((s, p) => s + p.chips, 0), 3000);
  room.dispose();
});

test('6 Card Omaha locks pairs and drops whole pairs', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'omaha6');
  const h = room.hand!;
  assert.equal(h.pending?.kind, 'arrange');
  const x = h.hp.get(ps[0].id)!;
  const order = [...x.hole].reverse();
  room.arrange(ps[0].id, order);
  assert.deepEqual(x.hole, order);
  assert.throws(() => room.arrange(ps[0].id, order), /Already done/);
  room.arrange(ps[1].id, [...h.hp.get(ps[1].id)!.hole]);
  assert.equal(h.pending, null);
  playTo(room, r => r.hand!.street === 'flop' && !!r.hand!.pending);
  assert.equal(room.hand!.pending?.kind, 'drop_pair');
  assert.throws(() => room.discard(ps[0].id, [x.hole[1], x.hole[2]]), /pairs/);
  const keep = x.hole.slice(2);
  room.discard(ps[0].id, x.hole.slice(0, 2));
  assert.deepEqual(x.hole, keep);
  playTo(room, r => r.phase !== 'playing');
  assert.equal(x.hole.length, 2);
  room.dispose();
});

test('Irish: 3 cards, drop 1 before preflop betting', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'irish');
  const h = room.hand!;
  assert.equal(h.pending?.kind, 'drop');
  assert.equal(h.pending?.count, 1);
  playTo(room, r => !r.hand!.pending);
  assert.ok([...h.hp.values()].every(x => x.hole.length === 2));
  assert.equal(h.street, 'preflop');
  assert.ok(h.toAct);
  room.dispose();
});

test('Triple 9 numbers', () => {
  assert.equal(triple9Number(['9s', '9d', '9h'], 999, false).value, 999);
  assert.equal(triple9Number(['Ks', '9d', 'Ah'], 999, false).value, 910); // K=0, A=1 -> best is 910
  assert.equal(triple9Number(['8s', '2d', '5h'], 500, false).value, 528);
  assert.equal(triple9Number(['8s', '2d', '5h'], 500, true).value, 852); // farthest from 500 (352 away)
  assert.equal(triple9Number(['Ts', 'Jd', '3h'], 999, false).text, '300');
});

test('Low hand: worst poker hand wins, straights and flushes count against you', () => {
  const low = (s: string) => worstHand(s.split(' '));
  assert.equal(low('7s 5d 4h 3c 2s Kd Kc').name, '7-5-4-3-2');
  assert.ok(low('7s 5d 4h 3c 2s').score > low('8s 5d 4h 3c 2s').score);
  assert.ok(low('8s 5d 4h 3c 2s').score > low('6s 5d 4h 3c 2s').score); // 6-high straight is a bad low
  assert.ok(low('9h 7h 5h 3h 2h').score < low('9h 7d 5h 3h 2h').score); // flush is worse than 9-high
});

function rigSplit(room: Room, holes: Record<string, string>, board: string, board2?: string) {
  const h = room.hand!;
  for (const [name, cards] of Object.entries(holes)) h.hp.get(room.players.find(p => p.name === name)!.id)!.hole = cards.split(' ');
  // Deck pops from the end: per street burn + board cards, then (two boards) burn + board2 cards.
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

test('Triple 9 splits the pot between closest number and best poker hand', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'triple9');
  // P0: 9 9 8 for the number (998), junk poker. P1: weak number, aces for poker.
  rigSplit(room, { P0: '9s 9d 8h 2c 3d', P1: '5s 5d 6h Ac Ad' }, 'Ah Kc Qs 7d 4c');
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) room.act(room.hand!.toAct!, 'call');
  assert.equal(room.phase, 'showdown');
  const w = Object.fromEntries(room.hand!.winners.map(x => [room.player(x.id)!.name, x.amount]));
  assert.deepEqual(w, { P0: 20, P1: 20 });
  assert.match(room.hand!.winners.find(x => room.player(x.id)!.name === 'P1')!.handName!, /Poker: Three Aces/);
  room.dispose();
});

test('Triple 9 Custom validates the number and supports farthest mode', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  assert.throws(() => room.choose(room.dealerId!, 'triple9_custom', 1200), /0 to 999/);
  room.choose(room.dealerId!, 'triple9_custom', 500, true);
  assert.deepEqual(room.hand!.target, { value: 500, farthest: true });
  room.dispose();
});

test('Double Board deals two boards and players can rearrange until showdown', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'double_board');
  // P0 plays KK on board 1 and 22 on board 2 by default; swaps so 22 hits a set on board 1... then swaps back.
  rigSplit(room, { P0: 'Ks Kd 2s 2d', P1: 'Qs Qd Js Jd' }, '2h 7c 8d 9s 3c', 'Kh 4c 5d 6s Th');
  const p0 = ps[0].id;
  room.arrange(p0, ['2s', '2d', 'Ks', 'Kd']); // 22 -> board 1 (set of twos), KK -> board 2 (set of kings)
  assert.throws(() => room.arrange(p0, ['2s', '2d', 'Ks', 'Ks']), /each of your cards/);
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) room.act(room.hand!.toAct!, 'call');
  assert.equal(room.hand!.board.length, 5);
  assert.equal(room.hand!.board2.length, 5);
  assert.deepEqual(room.hand!.winners.map(x => [room.player(x.id)!.name, x.amount]), [['P0', 40]]);
  assert.throws(() => room.arrange(p0, ['Ks', 'Kd', '2s', '2d']), /Too late/);
  room.dispose();
});

test('High-Low pays the best High hand and the worst Low hand', () => {
  const { room, ps } = table([1000, 1000]);
  room.start(ps[0].id);
  room.choose(room.dealerId!, 'high_low');
  rigSplit(room, { P0: 'As Ad 7c 2d', P1: 'Ks Kd 9c 8d' }, 'Ah 5c Jd Qs 3h', 'Kc 4h 5s Th 3d');
  room.arrange(ps[0].id, ['As', 'Ad', '7c', '2d']);
  room.arrange(ps[1].id, ['Ks', 'Kd', '9c', '8d']);
  for (let i = 0; i < 20 && room.phase === 'playing'; i++) room.act(room.hand!.toAct!, 'call');
  // P0: three aces on High; low 7-5-4-3-2 beats P1's 9-8-5-4-3.
  assert.deepEqual(room.hand!.winners.map(x => [room.player(x.id)!.name, x.amount]), [['P0', 40]]);
  room.dispose();
});

test('practice: bots play 200 hands of every game without losing or creating chips', () => {
  const room = new Room('PRAC', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(5);
  room.start(me.id);
  const games = ['holdem', 'irish', 'three_card', 'ak47', 'triple9', 'triple9_custom', 'omaha5', 'omaha6', 'double_board', 'high_low'] as const;
  const r = room as any;
  for (let hand = 0; hand < 200; hand++) {
    assert.equal(room.phase, 'choosing');
    assert.equal(room.chooserId, me.id); // the human always picks in practice
    const game = games[hand % games.length];
    const before = room.players.reduce((t, p) => t + p.chips, 0);
    room.choose(me.id, game, game === 'triple9_custom' ? 300 : undefined, hand % 2 === 0);
    for (let step = 0; step < 300 && (room.phase as string) === 'playing'; step++) {
      const h = room.hand!;
      if (h.pending) {
        for (const x of h.hp.values()) if (!x.folded && !x.ready) r.autoPending(x);
        r.finishPending();
      } else if (h.toAct === me.id) {
        room.act(me.id, 'call');
      } else if (h.toAct) {
        const d = r.botDecide(h.toAct);
        try { room.act(h.toAct, d.action, d.amount); } catch { room.act(h.toAct, 'call'); }
      } else {
        r.endStreet(); // all-in runout
      }
    }
    assert.equal(room.phase, 'showdown', `hand ${hand} (${game}) did not finish`);
    assert.equal(room.players.reduce((t, p) => t + p.chips, 0), before, `hand ${hand} (${game}) changed the chip total`);
    r.nextHand();
    if (me.chips === 0) me.chips = 1000;
  }
  room.dispose();
});

test('table chat: trims, caps length and history, rate limits, checks emotes', t => {
  const room = new Room('CHAT', 1000, 20, () => {});
  t.after(() => room.dispose());
  const a = room.addPlayer('Satwik');
  const now = Date.now();
  let clock = now;
  t.mock.method(Date, 'now', () => clock);
  room.sendChat(a.id, '  hello   there  ');
  assert.deepEqual(room.chat.at(-1), { id: 1, from: a.id, name: 'Satwik', text: 'hello there' });
  assert.throws(() => room.sendChat(a.id, 'too fast'), /Slow down/);
  clock += 600;
  room.sendChat(a.id, 'x'.repeat(300));
  assert.equal(room.chat.at(-1)!.text!.length, 200);
  clock += 600;
  assert.throws(() => room.sendChat(a.id, undefined, 'bogus'), /Unknown emote/);
  room.sendChat(a.id, undefined, 'clown');
  assert.equal(room.chat.at(-1)!.emote, 'clown');
  clock += 600;
  room.sendChat(a.id, '   ');
  assert.equal(room.chat.length, 3, 'blank messages are dropped');
  for (let i = 0; i < 60; i++) { clock += 600; room.sendChat(a.id, `m${i}`); }
  assert.equal(room.chat.length, 50);
  assert.equal(room.chat.at(-1)!.text, 'm59');
  assert.equal(room.view(a.id).chat.length, 50);
});

// ---------- Blackjack ----------

test('blackjack totals, soft hands and payouts', () => {
  assert.deepEqual(total(['As', 'Kd']), { total: 21, soft: true });
  assert.deepEqual(total(['As', 'Ad', '9c']), { total: 21, soft: true });
  assert.deepEqual(total(['As', 'Kd', '5c']), { total: 16, soft: false });
  assert.ok(isBlackjack(['Ah', 'Qs']) && !isBlackjack(['7h', '7s', '7c']));
  assert.equal(bankDraws(['As', '6d']), false, 'bank stands on soft 17');
  assert.equal(bankDraws(['Ts', '6d']), true);
  assert.deepEqual(settleHand(['Ah', 'Kd'], 20, true, ['Ts', '9d']), { result: 'blackjack', back: 50 });
  assert.deepEqual(settleHand(['Ah', 'Kd'], 15, true, ['Ts', '9d']), { result: 'blackjack', back: 37 }, '3:2 rounds down');
  assert.deepEqual(settleHand(['Ah', 'Kd'], 20, true, ['As', 'Jd']), { result: 'push', back: 20 });
  assert.deepEqual(settleHand(['7h', '7d', '7c'], 20, false, ['As', 'Jd']), { result: 'lose', back: 0 }, '21 loses to a blackjack');
  assert.deepEqual(settleHand(['Th', '6d', '9c'], 20, false, ['Ts', '6c', 'Kd']), { result: 'bust', back: 0 }, 'you bust first');
  assert.deepEqual(settleHand(['Th', '6d'], 20, false, ['Ts', '6c', 'Kd']), { result: 'win', back: 40 });
  assert.deepEqual(settleHand(['Th', '8d'], 20, false, ['Ts', '8c']), { result: 'push', back: 20 });
});

/** A 3-seat table where `bank` has just picked Blackjack; `deal` is the order cards come off the shoe. */
function bjTable(deal: string[], limits = { min: 20, max: 200 }, bankChips = 1000) {
  const room = new Room('BJ', 1000, 20, () => {});
  const bank = room.addPlayer('Bank');
  const b = room.addPlayer('B');
  const c = room.addPlayer('C');
  bank.chips = bankChips;
  room.start(bank.id);
  room.chooserId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, limits);
  room.bj!.deck = [...deal].reverse();
  return { room, bank, b, c, r: room as any };
}

test('blackjack: split, double after split, bank stands on 17', () => {
  // B 8s C Th bank Tc, B 8d C 9h bank 7c, then B's split hands get 3c and Td, the double gets Kh.
  const { room, bank, b, c } = bjTable(['8s', 'Th', 'Tc', '8d', '9h', '7c', '3c', 'Td', 'Kh']);
  assert.throws(() => room.bjBet(b.id, 5), /Bet from/);
  room.bjBet(b.id, 20);
  room.bjBet(c.id, 20);
  assert.equal(room.bj!.step, 'play');
  assert.deepEqual(room.view(c.id).bj!.dealer, ['Tc', null], 'hole card stays hidden');
  assert.throws(() => room.bjAct(c.id, 'stand'), /not your turn/);
  room.bjAct(b.id, 'split');
  assert.equal(room.view(b.id).bj!.canDouble, true);
  room.bjAct(b.id, 'double'); // 8 + 3 + K = 21
  room.bjAct(b.id, 'stand');  // 8 + T = 18
  room.bjAct(c.id, 'stand');  // 19
  assert.equal(room.bj!.step, 'bank');
  (room as any).bjBankStep();
  assert.equal(room.bj!.step, 'done');
  assert.deepEqual(room.bj!.players.map(y => y.net), [60, 20]);
  assert.equal(b.chips, 1060);
  assert.equal(c.chips, 1020);
  assert.equal(bank.chips, 920);
  room.dispose();
});

test('blackjack: insurance pays 2:1 when the bank has blackjack, naturals push', () => {
  // B 9s C Th bank As, B 9d C Ah bank Kc.
  const { room, bank, b, c } = bjTable(['9s', 'Th', 'As', '9d', 'Ah', 'Kc']);
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 40);
  assert.equal(room.bj!.step, 'insurance');
  assert.equal(room.view(b.id).bj!.insuranceCost, 50);
  room.bjInsure(b.id, true);
  room.bjInsure(c.id, false);
  assert.equal(room.bj!.step, 'done', 'bank blackjack ends the round');
  assert.deepEqual(room.bj!.players.map(y => [y.net, y.hands[0].result]), [[0, 'lose'], [0, 'push']]);
  assert.equal(bank.chips, 1000);
  assert.equal(b.chips + c.chips, 2000);
  room.dispose();
});

test('blackjack: a bank that runs dry pays winners from its left first', () => {
  // B Ts C Tc bank Td, B 8s C 9c bank 6d, bank draws Kh and busts.
  const { room, bank, b, c } = bjTable(['Ts', 'Tc', 'Td', '8s', '9c', '6d', 'Kh'], { min: 100, max: 100 }, 100);
  assert.throws(() => bjTable([], { min: 20, max: 500 }, 100), /at least the max bet/);
  room.bjBet(b.id, 100);
  room.bjBet(c.id, 100);
  room.bjAct(b.id, 'stand');
  room.bjAct(c.id, 'stand');
  (room as any).bjBankStep();
  (room as any).bjBankStep();
  assert.equal(room.bj!.step, 'done');
  assert.deepEqual([bank.chips, b.chips, c.chips], [0, 1100, 1000]);
  room.dispose();
});

test('games that need too many cards are refused at a full table', () => {
  const room = new Room('FULL', 1000, 20, () => {});
  const ps = Array.from({ length: 9 }, (_, i) => room.addPlayer(`P${i}`));
  room.start(ps[0].id);
  const by = room.chooserId!;
  assert.throws(() => room.choose(by, 'omaha6'), /at most 7 players/);
  assert.throws(() => room.choose(by, 'triple9'), /at most 8 players/);
  room.choose(by, 'high_low');
  assert.equal(room.phase, 'playing');
  room.dispose();
});

test('practice blackjack: 200 rounds with bots never create or lose chips', () => {
  const room = new Room('BJP', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(5);
  room.start(me.id);
  const r = room as any;
  for (let round = 0; round < 200; round++) {
    if (me.chips < 200) me.chips = 1000;
    const before = room.players.reduce((t, p) => t + p.chips, 0);
    room.choose(me.id, 'blackjack', undefined, undefined, { min: 20, max: 200 });
    const bj = room.bj!;
    for (const y of bj.players) {
      const p = room.player(y.id)!;
      room.bjBet(y.id, round % 7 === 0 && y === bj.players[0] ? 0 : Math.min(p.chips, 20 + (round % 5) * 40));
    }
    for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, round % 2 === 0);
    for (let step = 0; step < 100 && bj.step === 'play'; step++) {
      const a = bj.active!;
      const y = bj.players[a.i];
      const hand = y.hands[a.hand];
      const can = r.bjCan(y, hand);
      room.bjAct(y.id, botMove(hand.cards, bj.dealer[0], can.double, can.split));
    }
    for (let step = 0; step < 20 && bj.step === 'bank'; step++) r.bjBankStep();
    assert.equal(bj.step, 'done', `round ${round} did not finish`);
    assert.equal(room.players.reduce((t, p) => t + p.chips, 0), before, `round ${round} changed the chip total`);
    const nets = bj.players.reduce((t, y) => t + (y.net ?? 0), 0) + bj.bankNet!;
    assert.equal(nets, 0, `round ${round}: winnings and losses should cancel out`);
    r.nextHand();
  }
  room.dispose();
});

test('blackjack side bets: Perfect Pairs, 21+3 and Buster pay tables', () => {
  assert.deepEqual(perfectPairs('8h', '8h'), { name: 'Perfect pair', mult: 25 });
  assert.deepEqual(perfectPairs('8h', '8d'), { name: 'Coloured pair', mult: 12 });
  assert.deepEqual(perfectPairs('8h', '8s'), { name: 'Mixed pair', mult: 6 });
  assert.equal(perfectPairs('8h', '9h'), null);
  assert.equal(twentyOnePlus3('7h', '7h', '7h')!.mult, 100, 'suited trips');
  assert.equal(twentyOnePlus3('9s', 'Ts', 'Js')!.mult, 40, 'straight flush');
  assert.equal(twentyOnePlus3('7h', '7d', '7c')!.mult, 30, 'trips');
  assert.equal(twentyOnePlus3('Ah', '2d', '3c')!.mult, 10, 'A-2-3 straight');
  assert.equal(twentyOnePlus3('Qh', 'Kd', 'Ac')!.mult, 10, 'Q-K-A straight');
  assert.equal(twentyOnePlus3('Kh', 'Ad', '2c'), null, 'no wraparound');
  assert.equal(twentyOnePlus3('2h', '9h', 'Kh')!.mult, 5, 'flush');
  assert.deepEqual([3, 4, 5, 6, 7, 9].map(busterPay), [1, 2, 9, 50, 100, 250]);
  assert.equal(bankDraws(['Ah', '6d']), false, 'stands on soft 17 by default');
  assert.equal(bankDraws(['Ah', '6d'], true), true, 'H17 hits soft 17');
  assert.equal(bankDraws(['Th', '7d'], true), false, 'hard 17 always stands');
  assert.deepEqual(settleHand(['Th', '8d'], 20, false, ['Ts', '6d', '6c'], true), { result: 'push', back: 20 }, 'Free Bet: bank 22 pushes');
  assert.deepEqual(settleHand(['Th', '8d'], 20, false, ['Ts', '6d', '7c'], true), { result: 'win', back: 40 }, 'bank 23 still busts');
});

function bjRoom(rules: object) {
  const room = new Room('BJF', 1000, 20, () => {});
  const bank = room.addPlayer('Bank');
  const p = room.addPlayer('P');
  room.start(bank.id);
  const r = room as any;
  r.chooserId = bank.id;
  r.dealerId = bank.id;
  room.choose(bank.id, 'blackjack', undefined, undefined, { min: 20, max: 200, rules } as any);
  return { room, bank, p, r };
}

test('Free Bet: free double on hard 10 is the bank\'s money, and pays only on a win', () => {
  const { room, bank, p, r } = bjRoom({ variant: 'freebet' });
  const bj = room.bj!;
  // P gets 6+4 = 10, bank shows 9 with a 7 underneath, then P draws a K (20) and the bank draws a 2 (18).
  bj.deck = ['2c', 'Kd', '7s', '4h', '9c', '6d'];
  room.bjBet(p.id, 100);
  assert.equal(bj.step, 'play');
  const view = r.bjView(p.id);
  assert.ok(view.freeDouble && view.canDouble, 'hard 10 offers a free double');
  room.bjAct(p.id, 'double');
  assert.equal(p.chips, 900, 'a free double costs the player nothing');
  for (let i = 0; i < 10 && (bj.step as string) === 'bank'; i++) r.bjBankStep();
  assert.equal(bj.step, 'done');
  assert.equal(p.chips, 900 + 100 + 200, 'stake back + 1:1 on the bet and on the free double');
  assert.equal(bank.chips, 1000 - 200);
  room.dispose();
});

test('Free Bet: free split of eights, and the bank on 22 pushes', () => {
  const { room, p, r } = bjRoom({ variant: 'freebet' });
  const bj = room.bj!;
  // P: 8,8. Bank: T up, 6 down. Split hands get 9 and T, then the bank draws a 6 -> 22.
  bj.deck = ['6c', 'Th', '9s', '6d', '8h', 'Tc', '8d'];
  room.bjBet(p.id, 50);
  assert.ok(r.bjView(p.id).freeSplit);
  room.bjAct(p.id, 'split');
  assert.equal(p.chips, 950, 'free split costs nothing');
  while (bj.step === 'play') room.bjAct(p.id, 'stand');
  for (let i = 0; i < 10 && (bj.step as string) === 'bank'; i++) r.bjBankStep();
  assert.equal(total(bj.dealer).total, 22);
  assert.deepEqual(bj.players[0].hands.map(h => h.result), ['push', 'push']);
  assert.equal(p.chips, 1000, 'paid hand gets its stake back, the free one just disappears');
  room.dispose();
});

test('surrender returns half the bet; side bets settle from the bank', () => {
  const { room, bank, p, r } = bjRoom({ surrender: true, sides: { pp: true, t213: true, buster: true } });
  bank.chips = 10000;
  const bj = room.bj!;
  // P: 8h 8h (perfect pair), bank up 8h -> 21+3 suited trips. P surrenders 16; bank T,8h = 18 stands (no bust).
  bj.deck = ['Td', 'Tc', '8h', '8h', '8h'];
  room.bjBet(p.id, 40, { pp: 20, t213: 20, buster: 20 });
  assert.equal(p.chips, 1000 - 100);
  assert.ok(r.bjView(p.id).canSurrender);
  room.bjAct(p.id, 'surrender');
  for (let i = 0; i < 10 && (bj.step as string) === 'bank'; i++) r.bjBankStep();
  assert.equal(bj.step, 'done');
  // Back: 20 (half bet) + 20 + 20 (pp, t213 stakes) + 25*20 + 100*20 winnings. Buster lost.
  assert.equal(p.chips, 900 + 20 + 40 + 500 + 2000);
  assert.equal(bank.chips + p.chips, 11000, 'nothing created or lost');
  room.dispose();
});

test('practice Free Bet blackjack with every side bet: 200 rounds never create or lose chips', () => {
  for (const rules of [{ variant: 'freebet', decks: 6, h17: true, sides: { pp: true, t213: true, buster: true } }, { variant: 'classic', surrender: true, das: false, sides: { pp: true, t213: true, buster: true } }]) {
    const room = new Room('BJS', 1000, 20, () => {});
    const me = room.addPlayer('Me');
    room.practice = true;
    room.addBots(5);
    room.start(me.id);
    const r = room as any;
    for (let round = 0; round < 200; round++) {
      if (me.chips < 400) me.chips = 5000;
      const before = room.players.reduce((t, p) => t + p.chips, 0);
      room.choose(me.id, 'blackjack', undefined, undefined, { min: 20, max: 200, rules } as any);
      const bj = room.bj!;
      for (const y of bj.players) {
        const p = room.player(y.id)!;
        if (p.chips < 80) { room.bjBet(y.id, 0); continue; }
        const bet = Math.min(p.chips - 60, 20 + (round % 5) * 20);
        room.bjBet(y.id, bet, round % 3 ? { pp: 20, t213: 20, buster: 20 } : {});
      }
      for (const y of bj.players) if ((bj.step as string) === 'insurance' && y.insurance === null) room.bjInsure(y.id, round % 2 === 0);
      for (let step = 0; step < 100 && bj.step === 'play'; step++) {
        const a = bj.active!;
        const y = bj.players[a.i];
        const can = r.bjCan(y, y.hands[a.hand]);
        room.bjAct(y.id, botMove(y.hands[a.hand].cards, bj.dealer[0], can.double, can.split, { freeDouble: can.freeDouble, freeSplit: can.freeSplit, surrender: can.surrender }));
      }
      for (let step = 0; step < 30 && bj.step === 'bank'; step++) r.bjBankStep();
      assert.equal(bj.step, 'done', `round ${round} did not finish`);
      assert.equal(room.players.reduce((t, p) => t + p.chips, 0), before, `round ${round} changed the chip total`);
      assert.equal(bj.players.reduce((t, y) => t + (y.net ?? 0), 0) + (bj.bankNet ?? 0), 0, `round ${round}: nets must cancel`);
      r.nextHand();
    }
    room.dispose();
  }
});

// ---------- Baccarat ----------
import { bacValue, bankerDraws, playerDraws, points, spotResult } from './baccarat';

test('baccarat: card values, last-digit totals and the third-card tableau', () => {
  assert.deepEqual(['As', 'Td', 'Kc', '9h', '5s'].map(bacValue), [1, 0, 0, 9, 5]);
  assert.equal(points(['7h', '8d']), 5, '7 + 8 = 15 counts as 5');
  assert.equal(points(['Kh', 'Qd']), 0);
  assert.equal(playerDraws(['2h', '3d']), true, 'player draws on 5');
  assert.equal(playerDraws(['3h', '3d']), false, 'player stands on 6');
  // Banker, player stood: draws on 0-5.
  assert.equal(bankerDraws(['2h', '3d'], null), true);
  assert.equal(bankerDraws(['3h', '3d'], null), false);
  // Banker with the player's third card.
  assert.equal(bankerDraws(['Kh', '2d'], '9c'), true, '0-2 always draw');
  assert.equal(bankerDraws(['Kh', '3d'], '8c'), false, '3 stands on an 8');
  assert.equal(bankerDraws(['Kh', '3d'], '9c'), true, '3 draws on a 9');
  assert.equal(bankerDraws(['Kh', '4d'], '1c'.replace('1', 'A')), false, '4 stands on an Ace');
  assert.equal(bankerDraws(['Kh', '4d'], '2c'), true);
  assert.equal(bankerDraws(['Kh', '5d'], '3c'), false);
  assert.equal(bankerDraws(['Kh', '5d'], '4c'), true);
  assert.equal(bankerDraws(['Kh', '6d'], '6c'), true);
  assert.equal(bankerDraws(['Kh', '6d'], '8c'), false);
  assert.equal(bankerDraws(['Kh', '7d'], '7c'), false, '7 always stands');
});

test('baccarat payouts: no commission, EZ push on 3-card 7, Super 6 half, ties push Player/Banker', () => {
  const bankerWins = { player: ['Kh', '5d', 'Kc'], banker: ['Kd', '7s'] }; // 5 v 7
  assert.equal(spotResult('banker', 100, bankerWins, 'classic'), 100, 'Banker pays 1:1, no commission');
  assert.equal(spotResult('player', 100, bankerWins, 'classic'), -100);
  const tie = { player: ['Kh', '7d'], banker: ['Kd', '7s'] };
  assert.equal(spotResult('player', 100, tie, 'classic'), 0, 'ties push Player');
  assert.equal(spotResult('banker', 100, tie, 'classic'), 0, 'ties push Banker');
  assert.equal(spotResult('tie', 100, tie, 'classic'), 800);
  const b7three = { player: ['Kh', '2d', 'Kc'], banker: ['3d', '2s', '2c'] }; // 2 v 7 with three cards
  assert.equal(spotResult('banker', 100, b7three, 'ez'), 0, 'EZ: Banker 3-card 7 pushes');
  assert.equal(spotResult('dragon7', 20, b7three, 'ez'), 800, 'Dragon 7 pays 40:1');
  const p8three = { player: ['3h', '2d', '3c'], banker: ['Kd', '6s'] };
  assert.equal(spotResult('panda8', 20, p8three, 'ez'), 500, 'Panda 8 pays 25:1');
  const b6 = { player: ['Kh', '5d', 'Kc'], banker: ['Kd', '6s'] };
  assert.equal(spotResult('banker', 100, b6, 'super6'), 50, 'Super 6: Banker on 6 pays half');
  assert.equal(spotResult('ppair', 10, { player: ['8h', '8s'], banker: ['Kd', '6s'] }, 'classic'), 110);
  assert.equal(spotResult('perfect', 10, { player: ['8h', '8h'], banker: ['Kd', '6s'] }, 'classic'), 250);
  assert.equal(spotResult('dragonP', 10, { player: ['9h', 'Kd'], banker: ['Kd', '7s'] }, 'classic'), 10, 'natural win 1:1');
  assert.equal(spotResult('dragonP', 10, { player: ['4h', '5d', 'Kc'], banker: ['Kd', 'Ks', 'Kc'] }, 'classic'), 300, 'win by 9: 30:1');
  assert.equal(spotResult('dragonB', 10, { player: ['4h', '2d', 'Kc'], banker: ['Kd', '3s', '2c'] }, 'classic'), -10, 'win by 1 loses');
  assert.equal(spotResult('small', 10, { player: ['9h', 'Kd'], banker: ['Kd', '7s'] }, 'classic'), 15);
  assert.equal(spotResult('big', 100, bankerWins, 'classic'), 54);
});

test('practice baccarat: every variant with every side bet, 200 coups each, never creates or loses chips', () => {
  for (const variant of ['classic', 'ez', 'super6', 'chemmy', 'squeeze']) {
    const room = new Room('BAC', 1000, 20, () => {});
    const me = room.addPlayer('Me');
    room.practice = true;
    room.addBots(5);
    room.start(me.id);
    const r = room as any;
    for (let coup = 0; coup < 200; coup++) {
      for (const p of room.players) if (p.chips < 200) p.chips = 2000;
      const before = room.players.reduce((t, p) => t + p.chips, 0);
      room.choose(me.id, 'baccarat', undefined, undefined, undefined,
        { min: 20, max: 200, botHouse: coup % 2 === 1, rules: { variant: variant as any, sides: { pairs: true, dragon: true, bigsmall: true } } });
      const bac = room.house as import('./baccarat').BaccaratRound;
      for (const y of bac.seats) {
        const k = coup % 4;
        const bets: any = variant === 'chemmy' ? { player: 40 } : k === 0 ? { banker: 60 } : k === 1 ? { player: 40, tie: 20 } : k === 2 ? { banker: 20, ppair: 20, dragonB: 20, big: 20 } : {};
        if (variant === 'ez' && k === 2) { bets.dragon7 = 20; bets.panda8 = 20; }
        if (variant === 'chemmy' && k === 3) bets.perfect = 20;
        bac.bet(y.id, bets);
      }
      for (let i = 0; i < 20 && bac.step !== 'done'; i++) {
        if (bac.step === 'squeeze') { if (bac.squeezer.player && !bac.open.player) bac.openHand(bac.squeezer.player); if (bac.squeezer.banker && !bac.open.banker) bac.openHand(bac.squeezer.banker); }
        else if (bac.step === 'draw') bac.decide(bac.decider!, coup % 2 === 0);
        else room.runTimer();
      }
      assert.equal(bac.step, 'done', `${variant} coup ${coup} did not finish`);
      assert.equal(room.players.reduce((t, p) => t + p.chips, 0), before, `${variant} coup ${coup} changed the chip total`);
      const nets = bac.seats.reduce((t, y) => t + (y.net ?? 0), 0) + (bac.bankNet ?? 0);
      assert.equal(nets, 0, `${variant} coup ${coup}: nets must cancel`);
      if (bac.player.length) assert.ok(bac.player.length >= 2 && bac.player.length <= 3 && bac.banker.length >= 2 && bac.banker.length <= 3);
      r.nextHand();
    }
    assert.equal(r.bacRoad.length, 72, 'the road keeps the last 72 coups');
    room.dispose();
  }
});

// ---------- Craps ----------
import { layOdds, oddsCap, placePay, resolve, trueOdds } from './craps';
import type { CrapsRound } from './craps';

test('craps: line bets, come bets, field, place, hardways and props', () => {
  const r = (key: string, d: [number, number], point: number | null, stake = 10) => resolve(key, stake, d, point);
  assert.deepEqual(r('pass', [3, 4], null), { win: 10, back: true, stays: false }, 'come-out 7 wins');
  assert.equal(r('pass', [1, 1], null).win, -10, 'come-out 2 loses');
  assert.equal(r('pass', [2, 2], null).stays, true, 'a 4 becomes the point');
  assert.equal(r('pass', [3, 1], 4).win, 10, 'point made');
  assert.equal(r('pass', [3, 4], 4).win, -10, 'seven out');
  assert.equal(r('dontpass', [6, 6], null).stays, true, 'bar 12');
  assert.equal(r('dontpass', [1, 2], null).win, 10);
  assert.equal(r('dontpass', [3, 4], 9).win, 10);
  assert.equal(r('passodds', [5, 5], 10, 10).win, 20, '10 pays 2:1');
  assert.equal(r('passodds', [3, 3], 6, 10).win, 12, '6 pays 6:5');
  assert.equal(r('passodds', [4, 5], 9, 10).win, 15, '9 pays 3:2');
  assert.equal(r('dontodds', [3, 4], 4, 20).win, 10, 'lay 4 pays 1:2');
  assert.deepEqual(r('come', [4, 4], 5), { win: 0, back: false, stays: false, moveTo: 'come8' });
  assert.deepEqual(r('dontcome', [2, 3], 8), { win: 0, back: false, stays: false, moveTo: 'dc5' });
  assert.equal(r('come8', [5, 3], 5).win, 10);
  assert.equal(r('dc5', [6, 1], 8).win, 10);
  assert.deepEqual(r('comeodds8', [3, 4], null), { win: 0, back: true, stays: false }, 'come odds are off on the come-out');
  assert.equal(r('field', [1, 1], 6).win, 20, 'field 2 pays double');
  assert.equal(r('field', [6, 6], 6).win, 30, 'field 12 pays triple');
  assert.equal(r('field', [4, 4], 6).win, -10);
  assert.deepEqual(r('place6', [4, 2], 5, 12), { win: 14, back: false, stays: true }, 'place 6 pays 7:6 and stays up');
  assert.equal(r('place6', [3, 4], null, 12).stays, true, 'place bets are off on the come-out');
  assert.equal(r('hard8', [4, 4], 5).win, 90, 'hard 8 pays 9:1');
  assert.equal(r('hard8', [5, 3], 5).win, -10, 'easy 8 loses the hardway');
  assert.equal(r('horn', [1, 1], null, 4).win, 27);
  assert.equal(r('horn', [5, 6], null, 4).win, 12);
  assert.equal(r('yo', [5, 6], null).win, 150);
  assert.equal(r('anycraps', [1, 2], null).win, 70);
  assert.equal(r('any7', [1, 6], null).win, 40);
  assert.deepEqual([trueOdds(5, 10), layOdds(9, 30), placePay(4, 5), oddsCap(6, 10, false), oddsCap(4, 10, true)], [15, 20, 9, 50, 60]);
});

test('practice craps: 100 shooters of random bets never create or lose chips', () => {
  const room = new Room('CRP', 1000, 20, () => {});
  const me = room.addPlayer('Me');
  room.practice = true;
  room.addBots(5);
  room.start(me.id);
  const r = room as any;
  const keys = ['pass', 'dontpass', 'passodds', 'dontodds', 'come', 'dontcome', 'field', 'any7', 'anycraps', 'yo', 'horn',
    'place4', 'place5', 'place6', 'place8', 'place9', 'place10', 'hard4', 'hard6', 'hard8', 'hard10',
    'comeodds5', 'comeodds6', 'comeodds8', 'dcodds4', 'dcodds9'];
  let rolls = 0;
  for (let shooter = 0; shooter < 100; shooter++) {
    for (const p of room.players) if (p.chips < 2000) p.chips = 5000;
    const before = room.players.reduce((t, p) => t + p.chips, 0);
    room.choose(me.id, 'craps', undefined, undefined, undefined, undefined, { min: 20, max: 400, botHouse: shooter % 2 === 1 });
    const c = room.house as CrapsRound;
    for (let i = 0; i < 200 && c.step !== 'done'; i++) {
      for (const y of c.seats) {
        for (let k = 0; k < 3; k++) {
          const key = keys[Math.floor(Math.random() * keys.length)];
          try { c.bet(y.id, key, 20 + Math.floor(Math.random() * 5) * 20); } catch { /* not allowed right now */ }
        }
        if (Math.random() < 0.1) { const key = Object.keys(c.seats[0].bets)[0]; if (key) try { c.remove(c.seats[0].id, key); } catch { /* contract bet */ } }
      }
      c.roll(c.shooterId);
      rolls++;
      room.runTimer();
      const table = room.players.reduce((t, p) => t + p.chips, 0) + c.seats.reduce((t, y) => t + Object.values(y.bets).reduce((u, v) => u + v, 0), 0);
      assert.equal(table, before, `shooter ${shooter} roll ${i}: chips on the table plus in stacks must stay the same`);
    }
    assert.equal(c.step, 'done', `shooter ${shooter} never finished`);
    assert.equal(room.players.reduce((t, p) => t + p.chips, 0), before, `shooter ${shooter} changed the chip total`);
    assert.equal(c.seats.reduce((t, y) => t + y.net, 0) + c.bankNet, 0, `shooter ${shooter}: nets must cancel`);
    r.nextHand();
  }
  assert.ok(rolls > 300);
  room.dispose();
});

test('craps: a pass line bet with odds through a point, and the dice pass on', () => {
  const room = new Room('CR2', 1000, 20, () => {});
  const house = room.addPlayer('House');
  const a = room.addPlayer('A');
  const b = room.addPlayer('B');
  room.start(house.id);
  const r = room as any;
  r.chooserId = house.id;
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  const c = room.house as CrapsRound;
  assert.equal(c.shooterId, a.id, 'first shooter is on the house\'s left');
  c.rig = [[3, 3], [4, 2], [2, 2], [5, 2]];
  room.crapsBet(a.id, 'pass', 10);
  assert.throws(() => room.crapsBet(a.id, 'passodds', 10), /point/);
  room.crapsRoll(a.id); room.runTimer();
  assert.equal(c.point, 6);
  room.crapsBet(a.id, 'passodds', 50);
  assert.throws(() => room.crapsBet(a.id, 'passodds', 10), /Max/, 'odds capped at 5x on 6');
  assert.throws(() => room.crapsRemove(a.id, 'pass'), /stay up/);
  room.crapsBet(b.id, 'place8', 12);
  room.crapsRoll(a.id); room.runTimer();
  assert.equal(a.chips, 1000 + 10 + 60, 'pass 1:1 plus odds 6:5 on 50');
  assert.equal(c.point, null);
  room.crapsBet(a.id, 'pass', 10);
  room.crapsRoll(a.id); room.runTimer();
  assert.equal(c.point, 4);
  room.crapsRoll(a.id); room.runTimer();
  assert.equal(c.step, 'done', 'seven out ends the turn');
  assert.equal(b.chips, 1000 - 12, 'place 8 lost on the seven');
  r.nextHand();
  r.chooserId = house.id;
  r.phase = 'choosing';
  room.choose(house.id, 'craps', undefined, undefined, undefined, undefined, { min: 10, max: 100 });
  assert.equal((room.house as CrapsRound).shooterId, b.id, 'the dice pass to the next player');
  room.dispose();
});
