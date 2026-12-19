import type { Room } from './table';

/** Tests: run Blackjack's deal, reveal and payout timers until someone has to decide, the round is over, or it reaches `until`. */
export function drain(room: Room, until?: string) {
  for (let i = 0; i < 1000; i++) {
    const bj = room.bj;
    if (!bj || bj.step === until || bj.step === 'bet' || bj.step === 'insurance' || bj.step === 'done' || (bj.step === 'play' && !bj.busy)) return;
    room.runTimer();
  }
  throw new Error(`Blackjack stuck in ${room.bj?.step}`);
}
