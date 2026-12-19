import { Room } from './table';

/**
 * Tests only: a room where nobody waits for cards. After every move it runs the real poker dealing
 * steps (hole cards, board, showdown, runout) back to back until someone has to act or the round is over,
 * so rules and chip tests can read like a conversation. Pacing itself is tested in pokerPace.test.ts.
 */
export class FastRoom extends Room {
  private skip() {
    for (let i = 0; i < 500 && this.hand && this.phase === 'playing' && !this.hand.toAct && !this.hand.pending; i++) super.runTimer();
  }
  choose(...a: Parameters<Room['choose']>) { super.choose(...a); this.skip(); }
  limits(...a: Parameters<Room['limits']>) { super.limits(...a); this.skip(); }
  act(...a: Parameters<Room['act']>) { super.act(...a); this.skip(); }
  discard(...a: Parameters<Room['discard']>) { super.discard(...a); this.skip(); }
  arrange(...a: Parameters<Room['arrange']>) { super.arrange(...a); this.skip(); }
  leave(...a: Parameters<Room['leave']>) { super.leave(...a); this.skip(); }
  runTimer() { super.runTimer(); this.skip(); }
}
