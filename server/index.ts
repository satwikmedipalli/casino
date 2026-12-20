import express from 'express';
import { createServer } from 'node:http';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import type { ClientMsg, ReactKind, ServerMsg } from '../shared/types';
import { GameError, Room } from './table';
import { forgetEmpty } from './forget';
import { isBlocked } from './safety';
import { appSiteAssociation } from './appLinks';

const PORT = Number(process.env.PORT ?? 3001);
const rooms = new Map<string, Room>();
const sockets = new Map<WebSocket, { code: string; playerId: string }>();
/** Seats given out, by the ref of the create or join that asked: a phone that lost the answer asks again and gets the same seat. */
const answered = new Map<string, { code: string; playerId: string }>();

const app = express();
const dist = path.resolve(process.cwd(), 'dist');
app.get('/.well-known/apple-app-site-association', (_req, res) => {
  const links = appSiteAssociation();
  if (links) res.json(links); else res.sendStatus(404);
});
app.use(express.static(dist));
// App Store pages: plain files built from public/.
app.get('/privacy', (_req, res) => res.sendFile(path.join(dist, 'privacy.html')));
app.get('/support', (_req, res) => res.sendFile(path.join(dist, 'support.html')));
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function send(ws: WebSocket, msg: ServerMsg) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room: Room) {
  for (const [ws, s] of sockets) {
    if (s.code !== room.code) continue;
    if (room.player(s.playerId)) send(ws, { t: 'state', state: room.view(s.playerId) });
    else { send(ws, { t: 'left' }); sockets.delete(ws); }
  }
}

/** A reaction pops for everyone in the room (except who blocked the sender), right away (the state follows). */
function fanOutReaction(room: Room, r: { from: string; kind: ReactKind; at: number }) {
  for (const [ws, s] of sockets) if (s.code === room.code && !room.hasBlocked(s.playerId, r.from)) send(ws, { t: 'reaction', ...r });
}

function newCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code: string;
  do code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  while (rooms.has(code));
  return code;
}

function attach(ws: WebSocket, room: Room, playerId: string) {
  // One socket per player: drop any older connection for the same seat.
  for (const [other, s] of sockets) if (other !== ws && s.playerId === playerId) { sockets.delete(other); other.close(); }
  sockets.set(ws, { code: room.code, playerId });
  room.setConnected(playerId, true);
}

function remember(ref: unknown, code: string, playerId: string) {
  if (typeof ref === 'string' && ref.length >= 16 && ref.length <= 64) answered.set(ref, { code, playerId });
}

function handle(ws: WebSocket, msg: ClientMsg) {
  if ((msg.t === 'create' || msg.t === 'join') && typeof msg.ref === 'string') {
    const a = answered.get(msg.ref);
    const room = a && rooms.get(a.code);
    const p = room?.player(a!.playerId);
    if (room && p && !p.leaving) {
      attach(ws, room, p.id);
      send(ws, { t: 'joined', code: room.code, token: p.token });
      broadcast(room);
      return;
    }
  }
  if (msg.t === 'create') {
    const startingChips = Math.max(1, Math.min(1_000_000, Math.floor(msg.startingChips)));
    const bb = Math.max(2, Math.min(startingChips, Math.floor(msg.bb)));
    if (isBlocked(String(msg.name ?? ''))) return send(ws, { t: 'error', message: 'That name is not allowed' });
    const code = newCode();
    const room: Room = new Room(code, startingChips, bb, () => broadcast(room));
    room.onReaction = r => fanOutReaction(room, r);
    room.onSecret = hit => { for (const [ws, s] of sockets) if (s.code === room.code) send(ws, { t: 'secret', hit }); };
    rooms.set(code, room);
    room.confirmLimits = true;
    const p = room.addPlayer(msg.name);
    room.nameRoom(msg.weekday);
    if (msg.bots) {
      // Practice is always 4 bots.
      room.practice = true;
      room.addBots(4);
    }
    attach(ws, room, p.id);
    remember(msg.ref, code, p.id);
    send(ws, { t: 'joined', code, token: p.token });
    if (room.practice) room.start(p.id);
    broadcast(room);
    return;
  }
  if (msg.t === 'join') {
    const room = rooms.get(String(msg.code).toUpperCase());
    if (!room) return send(ws, { t: 'error', message: 'Table not found', fatal: true });
    room.checkJoin(msg.token);
    const existing = msg.token ? room.byToken(msg.token) : undefined;
    const p = existing ?? room.addPlayer(msg.name);
    attach(ws, room, p.id);
    remember(msg.ref, room.code, p.id);
    send(ws, { t: 'joined', code: room.code, token: p.token });
    broadcast(room);
    return;
  }

  const s = sockets.get(ws);
  const room = s && rooms.get(s.code);
  if (!s || !room) return send(ws, { t: 'error', message: 'Not at a table', fatal: true });
  switch (msg.t) {
    case 'start': room.start(s.playerId); break;
    case 'rename': room.rename(s.playerId, msg.name); break;
    case 'settings': room.settings(s.playerId, msg); break;
    case 'limits': room.limits(s.playerId, msg.keep === true, msg.keep === true ? undefined : msg); break;
    case 'extend': room.extend(s.playerId); break;
    case 'choose': room.choose(s.playerId, msg.game, msg.target, msg.farthest, msg.bj, msg.bac, msg.craps); break;
    case 'craps_bet': room.crapsBet(s.playerId, msg.key, msg.amount); break;
    case 'craps_remove': room.crapsRemove(s.playerId, msg.key); break;
    case 'craps_roll': room.crapsRoll(s.playerId); break;
    case 'craps_stop': room.crapsStop(s.playerId); break;
    case 'bac_bet': room.bacBet(s.playerId, msg.bets); break;
    case 'bac_add': room.bacAdd(s.playerId, msg.spot, msg.amount); break;
    case 'bac_take': room.bacTake(s.playerId, msg.spot); break;
    case 'bac_done': room.bacDone(s.playerId); break;
    case 'bac_open': room.bacOpen(s.playerId, msg.side, msg.i); break;
    case 'bac_peel': {
      // Many a second, so only this small message goes out (to the others), not the whole state.
      const peel = room.bacPeel(s.playerId, msg.edge, msg.amt);
      if (peel) for (const [other, o] of sockets) if (o.code === room.code && o.playerId !== s.playerId) send(other, { t: 'peel', ...peel });
      return;
    }
    case 'bac_draw': room.bacDraw(s.playerId, msg.draw); break;
    case 'act': room.act(s.playerId, msg.action, msg.amount); break;
    case 'discard': room.discard(s.playerId, msg.cards); break;
    case 'arrange': room.arrange(s.playerId, msg.cards); break;
    case 'show_cards': room.showCards(s.playerId); break;
    case 'rebuy': room.rebuy(s.playerId); break;
    case 'bj_bet': room.bjBet(s.playerId, msg.amount, msg.sides); break;
    case 'bj_insure': room.bjInsure(s.playerId, !!msg.take); break;
    case 'bj_act': room.bjAct(s.playerId, msg.action); break;
    case 'bj_turn': room.bjTurnCard(s.playerId, Number(msg.n)); break;
    case 'chat': room.sendChat(s.playerId, msg.text); break;
    case 'react': fanOutReaction(room, room.react(s.playerId, msg.kind)); break;
    // One line in the host's log, as JSON so a message can't fake or split a line.
    case 'report': console.log(`REPORT ${JSON.stringify(room.report(s.playerId, msg.id, msg.reason))}`); break;
    case 'block': room.block(s.playerId, String(msg.id), msg.on === true); break;
    case 'end_night': room.endNight(s.playerId, msg.tz); break;
    case 'play_again': room.playAgain(s.playerId); break;
    case 'leave':
      room.leave(s.playerId);
      sockets.delete(ws);
      send(ws, { t: 'left' });
      // Practice tables, and parties whose last player just left, are gone (and their chat with them).
      if (room.practice || !room.players.some(p => !p.leaving && !p.bot)) { room.dispose(); rooms.delete(room.code); return; }
      break;
  }
  broadcast(room);
}

wss.on('connection', ws => {
  ws.on('message', data => {
    let msg: ClientMsg;
    try { msg = JSON.parse(String(data)); } catch { return; }
    try { handle(ws, msg); }
    catch (e) {
      if (e instanceof GameError) send(ws, { t: 'error', message: e.message });
      else { console.error(e); send(ws, { t: 'error', message: 'Something went wrong' }); }
    }
  });
  ws.on('close', () => {
    const s = sockets.get(ws);
    sockets.delete(ws);
    const room = s && rooms.get(s.code);
    if (!s || !room) return;
    if (![...sockets.values()].some(o => o.playerId === s.playerId)) room.setConnected(s.playerId, false);
    broadcast(room);
  });
});

const lastSeen = new Map<string, number>();
setInterval(() => {
  forgetEmpty(rooms, lastSeen, Date.now());
  for (const [ref, a] of answered) if (!rooms.has(a.code)) answered.delete(ref);
}, 60_000);

server.listen(PORT, () => console.log(`Poker server on http://localhost:${PORT}`));
