// Leagues: a friend group's season across nights.
//
// No accounts: joining a league gives this phone a private key (token). The server keeps only its
// SHA-256, so a leaked league file can't be used to act as anyone. A season is a calendar month.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LeagueNightView, LeagueRecap, LeagueRow, LeagueView } from '../shared/types';
import { GameError } from './errors';
import { isBlocked } from './safety';

export const LEAGUE_NAME_MAX = 24;
export const MEMBERS_MAX = 40;
/** Nights kept per league (about two years of weekly nights each for a big group). */
export const NIGHTS_KEPT = 500;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LEN = 6;

export interface LeagueMember { id: string; name: string; tokenHash: string; joinedAt: number }
export interface LeagueNight {
  id: string;
  at: number;
  month: string; // "2026-12", in the host's time zone
  roomName: string;
  tournament: boolean;
  results: { memberId: string; net: number; place: number }[];
}
export interface LeagueDoc {
  v: 1;
  code: string;
  name: string;
  createdAt: number;
  members: LeagueMember[];
  nights: LeagueNight[];
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const cleanName = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** "2026-12" for a moment, as the clock reads where tz is (Date.getTimezoneOffset(): minutes, UTC − local). */
export function monthOf(at: number, tz = 0): string {
  const d = new Date(at - tz * 60_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
export const validTz = (tz: unknown) => (Number.isInteger(tz) && Math.abs(tz as number) <= 14 * 60 ? (tz as number) : 0);

// ---------- standings ----------

/** Season table: net first (cash nights), then trophies, then wins; ties keep the order people joined. */
export function seasonRows(doc: LeagueDoc, month: string): LeagueRow[] {
  const rows = new Map<string, LeagueRow & { i: number }>();
  doc.members.forEach((m, i) => rows.set(m.id, { memberId: m.id, name: m.name, nights: 0, net: 0, wins: 0, trophies: 0, best: 0, i }));
  const played = new Set<string>();
  const hadCash = new Set<string>();
  for (const n of doc.nights) {
    if (n.month !== month) continue;
    for (const r of n.results) {
      const row = rows.get(r.memberId);
      if (!row) continue;
      played.add(r.memberId);
      row.nights++;
      if (n.tournament) { if (r.place === 1) row.trophies++; continue; }
      row.net += r.net;
      if (r.place === 1) row.wins++;
      row.best = hadCash.has(r.memberId) ? Math.max(row.best, r.net) : r.net;
      hadCash.add(r.memberId);
    }
  }
  return [...rows.values()]
    .filter(r => played.has(r.memberId))
    .sort((a, b) => b.net - a.net || b.trophies - a.trophies || b.wins - a.wins || a.i - b.i)
    .map(({ i: _i, ...r }) => r);
}

export function recap(doc: LeagueDoc, month: string): LeagueRecap {
  const rows = seasonRows(doc, month);
  const name = (id: string) => doc.members.find(m => m.id === id)?.name ?? 'Someone';
  let biggest: LeagueRecap['biggestNight'] = null;
  for (const n of doc.nights) {
    if (n.month !== month || n.tournament) continue;
    for (const r of n.results) if (r.net > 0 && (!biggest || r.net > biggest.net)) biggest = { name: name(r.memberId), net: r.net, roomName: n.roomName };
  }
  const most = rows.reduce<LeagueRow | null>((a, r) => (!a || r.nights > a.nights ? r : a), null);
  const top = rows[0];
  return {
    month,
    label: monthLabel(month),
    rows,
    champion: top && (top.net > 0 || top.trophies > 0) ? { name: top.name, net: top.net } : null,
    biggestNight: biggest,
    mostNights: most ? { name: most.name, nights: most.nights } : null,
    trophies: rows.filter(r => r.trophies > 0).sort((a, b) => b.trophies - a.trophies).map(r => ({ name: r.name, count: r.trophies })),
  };
}

export function trophyCase(doc: LeagueDoc): { name: string; count: number }[] {
  const count = new Map<string, number>();
  for (const n of doc.nights) if (n.tournament) for (const r of n.results) if (r.place === 1) count.set(r.memberId, (count.get(r.memberId) ?? 0) + 1);
  return [...count].map(([id, c]) => ({ name: doc.members.find(m => m.id === id)?.name ?? 'Someone', count: c })).sort((a, b) => b.count - a.count);
}

export function leagueView(doc: LeagueDoc, memberId: string, now = Date.now(), tz = 0): LeagueView {
  const month = monthOf(now, tz);
  const last = prevMonth(month);
  const lastSeason = recap(doc, last);
  const name = (id: string) => doc.members.find(m => m.id === id)?.name ?? 'Someone';
  const nights: LeagueNightView[] = doc.nights.slice(-15).reverse().map(n => ({
    id: n.id, at: n.at, roomName: n.roomName, tournament: n.tournament,
    results: n.results.map(r => ({ memberId: r.memberId, name: name(r.memberId), net: r.net, place: r.place })),
  }));
  return {
    code: doc.code,
    name: doc.name,
    you: memberId,
    members: doc.members.map(m => ({ id: m.id, name: m.name })),
    season: recap(doc, month),
    lastSeason: lastSeason.rows.length ? lastSeason : null,
    trophyCase: trophyCase(doc),
    nights,
  };
}

// ---------- storage ----------

export interface LeagueStore {
  readonly name: string;
  load(code: string): Promise<LeagueDoc | null>;
  save(doc: LeagueDoc): Promise<void>;
}

/** Supabase REST with the service-role key; the table has row-level security on and no policies. */
class SupabaseLeagueStore implements LeagueStore {
  readonly name = 'Supabase';
  private base: string;
  private headers: Record<string, string>;
  constructor(url: string, key: string) {
    this.base = `${url.replace(/\/$/, '')}/rest/v1/casino_leagues`;
    this.headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  }
  async load(code: string) {
    const res = await fetch(`${this.base}?code=eq.${encodeURIComponent(code)}&select=data`, { headers: this.headers });
    if (!res.ok) throw new Error(`Supabase load failed: ${res.status} ${await res.text()}`);
    const rows = (await res.json()) as { data: LeagueDoc }[];
    return rows[0]?.data ?? null;
  }
  async save(doc: LeagueDoc) {
    const res = await fetch(this.base, {
      method: 'POST',
      headers: { ...this.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ code: doc.code, data: doc, updated_at: new Date().toISOString() }]),
    });
    if (!res.ok) throw new Error(`Supabase save failed: ${res.status} ${await res.text()}`);
  }
}

/** One JSON file per league. For a laptop; Render's free disk is wiped whenever the server stops. */
export class FileLeagueStore implements LeagueStore {
  readonly name: string;
  constructor(private dir: string) { this.name = `files in ${dir}`; }
  private file(code: string) { return path.join(this.dir, `${code.replace(/[^A-Z]/g, '')}.json`); }
  async load(code: string) {
    try { return JSON.parse(fs.readFileSync(this.file(code), 'utf8')) as LeagueDoc; } catch { return null; }
  }
  async save(doc: LeagueDoc) {
    fs.mkdirSync(this.dir, { recursive: true });
    const f = this.file(doc.code);
    fs.writeFileSync(`${f}.tmp`, JSON.stringify(doc));
    fs.renameSync(`${f}.tmp`, f);
  }
}

export class MemoryLeagueStore implements LeagueStore {
  readonly name = 'memory';
  docs = new Map<string, LeagueDoc>();
  async load(code: string) { const d = this.docs.get(code); return d ? structuredClone(d) : null; }
  async save(doc: LeagueDoc) { this.docs.set(doc.code, structuredClone(doc)); }
}

export function makeLeagueStore(env = process.env): LeagueStore {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return new SupabaseLeagueStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  if (env.NODE_ENV === 'production') {
    console.warn('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set: leagues are kept on local disk and lost when the server restarts.');
  }
  return new FileLeagueStore(env.LEAGUE_DIR ?? path.resolve(process.cwd(), '.data', 'leagues'));
}

// ---------- the service index.ts talks to ----------

export interface NightRecord {
  roomName: string;
  endedAt: number;
  tz: number;
  tournament: boolean;
  /** Members who played, best first: net for a cash night, finishing place for a tournament. */
  results: { memberId: string; net: number; place: number }[];
}

/**
 * Loads and saves league files, one change at a time per league (so two nights ending together
 * can't overwrite each other), and keeps recent ones in memory.
 */
export class Leagues {
  private cache = new Map<string, LeagueDoc>();
  private queue = new Map<string, Promise<unknown>>();
  constructor(private store: LeagueStore) {}

  private async get(code: string): Promise<LeagueDoc> {
    const c = String(code ?? '').trim().toUpperCase();
    if (!/^[A-Z]{6}$/.test(c)) throw new GameError('League codes are 6 letters');
    const hit = this.cache.get(c);
    if (hit) return hit;
    const doc = await this.store.load(c);
    if (!doc) throw new GameError('League not found');
    this.cache.set(c, doc);
    return doc;
  }

  /** Run one change to a league after any change already under way, then save it. */
  private change<T>(code: string, fn: (doc: LeagueDoc) => T): Promise<T> {
    const prev = this.queue.get(code) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(async () => {
      const doc = await this.get(code);
      const before = structuredClone(doc);
      try {
        const out = fn(doc);
        await this.store.save(doc);
        return out;
      } catch (e) {
        this.cache.set(doc.code, before); // a failed change leaves nothing half-done
        throw e;
      }
    });
    this.queue.set(code, next);
    return next;
  }

  private newCode(): string {
    return Array.from(randomBytes(CODE_LEN), b => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
  }

  private addMember(doc: LeagueDoc, you: unknown) {
    const name = cleanName(you, 14);
    if (!name) throw new GameError('Pick a name first');
    if (isBlocked(name)) throw new GameError('That name is not allowed');
    if (doc.members.length >= MEMBERS_MAX) throw new GameError(`A league fits ${MEMBERS_MAX} people`);
    if (doc.members.some(m => m.name.toLowerCase() === name.toLowerCase())) throw new GameError(`Someone in ${doc.name} is already called ${name}: pick another name`);
    const token = randomBytes(24).toString('base64url');
    const member: LeagueMember = { id: randomUUID(), name, tokenHash: hash(token), joinedAt: Date.now() };
    doc.members.push(member);
    return { member, token };
  }

  async create(name: unknown, you: unknown, tz = 0): Promise<{ view: LeagueView; token: string }> {
    const clean = cleanName(name, LEAGUE_NAME_MAX);
    if (!clean) throw new GameError('Give the league a name');
    if (isBlocked(clean)) throw new GameError('That name is not allowed');
    let code = this.newCode();
    for (let i = 0; i < 5 && (this.cache.has(code) || (await this.store.load(code))); i++) code = this.newCode();
    const doc: LeagueDoc = { v: 1, code, name: clean, createdAt: Date.now(), members: [], nights: [] };
    const { member, token } = this.addMember(doc, you);
    await this.store.save(doc);
    this.cache.set(code, doc);
    return { view: leagueView(doc, member.id, Date.now(), tz), token };
  }

  async join(code: unknown, you: unknown, tz = 0): Promise<{ view: LeagueView; token: string }> {
    const c = String(code ?? '').trim().toUpperCase();
    return this.change(c, doc => {
      const { member, token } = this.addMember(doc, you);
      return { view: leagueView(doc, member.id, Date.now(), tz), token };
    });
  }

  /** The member this phone's key belongs to, or an error. */
  async member(code: unknown, token: unknown): Promise<{ doc: LeagueDoc; member: LeagueMember }> {
    const doc = await this.get(String(code ?? ''));
    const h = hash(String(token ?? ''));
    const member = doc.members.find(m => m.tokenHash === h);
    if (!member) throw new GameError(`You're not in ${doc.name} on this phone`);
    return { doc, member };
  }

  async view(code: unknown, token: unknown, tz = 0): Promise<LeagueView> {
    const { doc, member } = await this.member(code, token);
    return leagueView(doc, member.id, Date.now(), tz);
  }

  /** Save a finished night. Members who are no longer in the league are left out. */
  async record(code: string, night: NightRecord): Promise<void> {
    await this.change(code, doc => {
      const results = night.results.filter(r => doc.members.some(m => m.id === r.memberId));
      if (results.length < 2) throw new GameError('A league night needs at least 2 members');
      doc.nights.push({
        id: randomUUID(), at: night.endedAt, month: monthOf(night.endedAt, night.tz),
        roomName: cleanName(night.roomName, 40) || 'League night', tournament: night.tournament, results,
      });
      if (doc.nights.length > NIGHTS_KEPT) doc.nights.splice(0, doc.nights.length - NIGHTS_KEPT);
    });
  }
}
