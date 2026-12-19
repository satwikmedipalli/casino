import type { CrapsRound } from './craps';
import type { Room } from './table';

/** Tests: run the timers until both dice are down (they land one at a time) and the roll has settled. */
export function landDice(room: Room) {
  while ((room.house as CrapsRound | null)?.step === 'rolling') room.runTimer();
}
