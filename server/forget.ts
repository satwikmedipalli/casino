import type { Room } from './table';

export const EMPTY_MS = 60 * 60_000;

/** Forget tables nobody has been connected to for an hour. Called every minute. */
export function forgetEmpty(rooms: Map<string, Room>, lastSeen: Map<string, number>, now: number) {
  for (const [code, room] of rooms) {
    if (room.occupied || !lastSeen.has(code)) lastSeen.set(code, now);
    else if (now - lastSeen.get(code)! > EMPTY_MS) { room.dispose(); rooms.delete(code); }
  }
  for (const code of lastSeen.keys()) if (!rooms.has(code)) lastSeen.delete(code);
}
