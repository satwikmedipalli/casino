import type { NightAwards, NightRank, NightSummary } from '../shared/types';
import { SessionStats } from './session';
import type { PlayerStats } from './session';
import { netsToSettle, settleUp } from './settle';

/**
 * Session stats that also remember *when* each player reached their current streak and
 * hand count, so award ties go to whoever got there first.
 */
export class NightStats extends SessionStats {
  private seq = 0;
  /** id -> order in which the player reached their current `played` count. */
  playedSeq = new Map<string, number>();
  /** id -> order in which the player reached their current `streak`. */
  streakSeq = new Map<string, number>();

  override roundPlayed(ids: string[]) {
    super.roundPlayed(ids);
    const at = ++this.seq;
    for (const id of new Set(ids)) if (this.players.has(id)) this.playedSeq.set(id, at);
  }

  override shooterStreak(id: string, rolls: number) {
    const before = this.players.get(id)?.streak ?? 0;
    super.shooterStreak(id, rolls);
    if ((this.players.get(id)?.streak ?? 0) > before) this.streakSeq.set(id, ++this.seq);
  }

  override reset(seated: { id: string; name: string }[], chips: number) {
    super.reset(seated, chips);
    this.seq = 0;
    this.playedSeq.clear();
    this.streakSeq.clear();
  }
}

/**
 * Ids whose best hand was set in hand `handNo` and is now the night's best (same rule as the
 * Best hand award: highest score, a tie goes to the earlier hand). Players tied within this hand all count.
 */
export function bestTonight(stats: SessionStats, handNo: number): string[] {
  let top: { score: number; handNo: number } | null = null;
  for (const s of stats.players.values()) {
    const b = s.best;
    if (b && (!top || b.score > top.score || (b.score === top.score && b.handNo < top.handNo))) top = { score: b.score, handNo: b.handNo };
  }
  if (!top || top.handNo !== handNo) return [];
  return [...stats.players.values()].filter(s => s.best?.handNo === handNo && s.best.score === top!.score).map(s => s.id);
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * "Friday at Satwik's". `tz` is the client's Date.getTimezoneOffset() (minutes, UTC − local),
 * so the weekday is the host's, not the server's.
 */
export function roomName(hostName: string, startedAt: number, tz = 0): string {
  const day = WEEKDAYS[new Date(startedAt - tz * 60_000).getUTCDay()];
  return `${day} at ${hostName}'s`;
}

export interface SummaryInput {
  stats: NightStats;
  /** Chips of everyone still seated; anyone in stats but not here has left. */
  chipsNow: Map<string, number>;
  hostName: string;
  endedAt: number;
  tz?: number;
}

/** Highest value wins; a tie goes to the lower `at` (got there first), then join order. */
function pick<T>(rows: { s: PlayerStats; i: number; v: number; at: number; out: T }[]): T | null {
  let best: (typeof rows)[number] | null = null;
  for (const r of rows) {
    if (!best || r.v > best.v || (r.v === best.v && (r.at < best.at || (r.at === best.at && r.i < best.i)))) best = r;
  }
  return best ? best.out : null;
}

export function awards(stats: NightStats): NightAwards {
  const all = [...stats.players.values()];
  return {
    best: pick(all.flatMap((s, i) => (s.best ? [{
      s, i, v: s.best.score, at: s.best.handNo,
      out: { id: s.id, name: s.name, handName: s.best.name, cards: [...s.best.cards], handNo: s.best.handNo },
    }] : []))),
    hotDice: pick(all.flatMap((s, i) => (s.streak > 0 ? [{
      s, i, v: s.streak, at: stats.streakSeq.get(s.id) ?? Infinity, out: { id: s.id, name: s.name, rolls: s.streak },
    }] : []))),
    mostHands: pick(all.flatMap((s, i) => (s.played > 0 ? [{
      s, i, v: s.played, at: stats.playedSeq.get(s.id) ?? Infinity, out: { id: s.id, name: s.name, hands: s.played },
    }] : []))),
  };
}

/** Everyone ranked by net (best first); ties keep the order they sat down in. Leavers stay in. */
export function ranking(stats: NightStats, chipsNow: Map<string, number>): NightRank[] {
  return [...stats.players.values()]
    .map((s, i) => {
      const left = !chipsNow.has(s.id);
      const chips = chipsNow.get(s.id) ?? s.chipsAtLeave ?? 0;
      return { i, row: { id: s.id, name: s.name, net: chips - s.buyIn, chips, buyIn: s.buyIn, left, vsHouse: s.vsHouse } };
    })
    .sort((a, b) => b.row.net - a.row.net || a.i - b.i)
    .map(x => x.row);
}

export function buildSummary({ stats, chipsNow, hostName, endedAt, tz }: SummaryInput): NightSummary {
  const startedAt = stats.startedAt ?? endedAt;
  const rank = ranking(stats, chipsNow);
  const names = new Map(rank.map(r => [r.id, r.name]));
  const transfers = settleUp(netsToSettle(
    Object.fromEntries(rank.map(r => [r.id, r.net])),
    Object.fromEntries(rank.map(r => [r.id, r.vsHouse])),
  )).map(t => ({
    from: t.from, fromName: names.get(t.from) ?? '?', to: t.to, toName: names.get(t.to) ?? '?', amount: t.amount,
  }));
  return {
    roomName: roomName(hostName, startedAt, tz),
    hostName,
    startedAt,
    endedAt,
    ms: Math.max(0, endedAt - startedAt),
    hands: stats.hands,
    ranking: rank,
    transfers,
    house: stats.houseBanked ? { net: stats.houseNet() } : null,
    awards: awards(stats),
  };
}
