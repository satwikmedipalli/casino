// Lobby logic shared by the web and phone front ends: Home (name, start/join), the dealer's Picker,
// the house setup sheets (Blackjack, Baccarat, Craps) and the Keep / Change limits step. No layout here.
import { useMemo, useState } from 'react';
import { BJ_SIDES, CATEGORIES, GAMES, categoryOf, fmt } from '../../shared/types';
import type { BacRules, BankChoice, BJRules, ClientMsg, GameCategory, GameId, HouseLimits, TableView } from '../../shared/types';
import type { IconName } from '../ui/Icon';
import { okCents, toCents } from './money';

// ---------- Home ----------
const NAME_KEY = 'poker.name';
export const readName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
export const saveName = (n: string) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode */ } };
/** A party code from ?code=ABCD in the link, or ''. */
export const codeFromLink = () => cleanCode(new URLSearchParams(location.search).get('code') ?? '');
export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const START_CHIPS = 1000; // 10.00, the default; the host changes it in Settings
export const START_BB = 20;
export const PRACTICE_BOTS = 4;
export const MAX_PLAYERS = 9;
export const startOver = () => { localStorage.removeItem('poker.session'); location.reload(); };

// ---------- Picker ----------
export type House = 'blackjack' | 'baccarat' | 'craps';
export const CATEGORY_ICON: Record<GameCategory, IconName> = { poker: 'spade', blackjack: 'blackjack', baccarat: 'baccarat', craps: 'dice' };
export const HOUSE_ROLE: Record<House, string> = { blackjack: 'bank', baccarat: 'house', craps: 'house' };
export const gameName = (id: GameId) => GAMES.find(g => g.id === id)?.name ?? id;
export const POKER_VARIANTS = GAMES.filter(g => categoryOf(g.id) === 'poker');
/** Hole cards dealt per poker variant and how many boards (mirrors the server's RULES table in server/table.ts). */
export const VARIANT_DEAL: Partial<Record<GameId, { hole: number; boards: number }>> = {
  holdem: { hole: 2, boards: 1 }, irish: { hole: 3, boards: 1 }, three_card: { hole: 3, boards: 1 }, ak47: { hole: 2, boards: 1 },
  triple9: { hole: 5, boards: 1 }, triple9_custom: { hole: 5, boards: 1 }, omaha5: { hole: 5, boards: 1 }, omaha6: { hole: 6, boards: 1 },
  double_board: { hole: 4, boards: 2 }, high_low: { hole: 4, boards: 1 },
};
export { CATEGORIES };

/** Who the bank is: the player who picks ("I'm the dealer"), nobody (the table itself), or a bot (practice). */
export type Bank = 'me' | 'none' | 'bot';
export const bankOf = (b: BankChoice | undefined | null): Bank => (b?.noDealer ? 'none' : b?.botHouse ? 'bot' : 'me');
const bankMsg = (b: Bank): Required<BankChoice> => ({ noDealer: b === 'none', botHouse: b === 'bot' });
export const bankOptions = (practice: boolean): { value: Bank; label: string }[] => [
  { value: 'me', label: "I'm the dealer" }, { value: 'none', label: 'No dealer' },
  ...(practice ? [{ value: 'bot' as const, label: 'A bot' }] : []),
];

export type PickerView = 'tiles' | 'poker' | 'custom' | House;

/** Everything the dealer's Picker decides, for either layout. */
export function usePicker(s: TableView, send: (m: ClientMsg) => void) {
  const [view, setView] = useState<PickerView>('tiles');
  const [banks, setBanks] = useState<Record<House, Bank>>(() => ({
    blackjack: bankOf(s.limits.house.blackjack), baccarat: bankOf(s.limits.house.baccarat), craps: bankOf(s.limits.house.craps),
  }));
  const seated = s.seats.filter(x => x.chips > 0).length;
  const myChips = s.seats.find(x => x.id === s.you)?.chips ?? 0;
  const mine = s.chooserId === s.you;
  const chooser = s.seats.find(x => x.id === s.chooserId)?.name ?? 'Someone';
  // Server times are relative (turnMsLeft); this turns them into a clock time.
  const deadline = useMemo(() => Date.now() + (s.turnMsLeft ?? 0), [s.turnMsLeft]);
  const auto = !s.practice && s.turnMsLeft != null;
  const pick = (id: GameId) => {
    if (id === 'triple9_custom') return setView('custom');
    const cat = categoryOf(id);
    // Stored limits mean the server asks Keep or Change. In practice the setup sheet also carries the house choice, so it always opens.
    if (cat !== 'poker' && (s.practice || !s.limits.house[cat as House])) return setView(cat as House);
    send({ t: 'choose', game: id });
  };
  const openCategory = (c: GameCategory) => (c === 'poker' ? setView('poker') : pick(c));
  // Host's "One game" setting: only that game can be dealt; the deal still rotates.
  const one = s.settings.oneGame ?? null;
  // A tournament is poker only: the house games are locked.
  const oneNote = one ? `Host set one game: ${gameName(one)}` : s.tournament ? 'Tournament: poker only' : null;
  const catLocked = (c: GameCategory) => (!!one && categoryOf(one) !== c) || (!!s.tournament && c !== 'poker');
  const gameLocked = (id: GameId) => !!one && id !== one;
  /** What deals by itself if nobody picks in time. */
  const autoName = gameName(one ?? 'holdem');
  const again = s.lastPick && !gameLocked(s.lastPick.game) ? s.lastPick : null;
  const againLabel = again ? `${gameName(again.game)}${again.target != null ? ` · ${again.farthest ? 'farthest from' : 'closest to'} ${again.target}` : ''}` : '';
  const doAgain = () => again && send({ t: 'choose', game: again.game, ...(again.target != null ? { target: again.target, farthest: !!again.farthest } : {}) });
  const setBank = (h: House) => (v: Bank) => setBanks(b => ({ ...b, [h]: v }));
  const tooMany = (maxPlayers: number) => seated > maxPlayers;
  return { view, setView, banks, setBank, seated, myChips, mine, chooser, deadline, auto, pick, openCategory, again, againLabel, doAgain, tooMany, one, oneNote, catLocked, gameLocked, autoName };
}

/** Triple 9 Custom: target number and closest/farthest. */
export function useCustomTarget(send: (m: ClientMsg) => void) {
  const [target, setTarget] = useState('500');
  const [farthest, setFarthest] = useState(false);
  const value = Number(target);
  const valid = target.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 999;
  return {
    target, setTarget: (v: string) => setTarget(v.replace(/\D/g, '').slice(0, 3)), farthest, setFarthest, valid,
    deal: () => valid && send({ t: 'choose', game: 'triple9_custom', target: value, farthest }),
  };
}

// ---------- House setup ----------
/** Stored limits for a house game, or the sensible first-time ones. */
export function startLimits(s: TableView, stored: HouseLimits | undefined, myChips: number) {
  return {
    min: fmt(stored?.min ?? s.limits.bb),
    max: fmt(stored?.max ?? Math.min(s.limits.bb * 10, myChips)),
  };
}

export function limitsProblem(min: string, max: string, myChips: number, bank: Bank, role: string): string | null {
  const lo = toCents(min), hi = toCents(max);
  return !okCents(min) ? 'Set a min bet'
    : !(hi >= lo) ? 'Max bet must be at least the min bet'
    : bank === 'me' && hi > myChips ? `As the ${role} you need the max bet in chips (you have ${fmt(myChips)})`
    : null;
}

export const BJ_DEFAULT_RULES: BJRules = { variant: 'classic', decks: 2, h17: false, das: true, surrender: false, sides: { pp: false, t213: false, buster: false } };
export const BAC_DEFAULT_RULES: BacRules = { variant: 'classic', sides: { pairs: false, dragon: false, bigsmall: false }, mini: false };
export { BJ_SIDES };

/** Min/max fields shared by all three setups. */
function useLimitsFields(s: TableView, house: House, myChips: number, bank: Bank) {
  const init = startLimits(s, s.limits.house[house], myChips);
  const [min, setMin] = useState(init.min);
  const [max, setMax] = useState(init.max);
  const problem = limitsProblem(min, max, myChips, bank, HOUSE_ROLE[house]);
  return { min, max, setMin, setMax, problem };
}

export function useBlackjackSetup(s: TableView, send: (m: ClientMsg) => void, myChips: number, bank: Bank) {
  const f = useLimitsFields(s, 'blackjack', myChips, bank);
  const stored = s.limits.house.blackjack?.rules as Partial<BJRules> | undefined;
  const [rules, setRules] = useState<BJRules>({ ...BJ_DEFAULT_RULES, ...(stored ?? {}) });
  const set = (r: Partial<BJRules>) => setRules(v => ({ ...v, ...r }));
  const setVariant = (variant: BJRules['variant']) => set({ variant, surrender: variant === 'freebet' ? false : rules.surrender });
  const intro = bank === 'bot' ? 'A bot is the bank: you play against it. Set the table limits.'
    : bank === 'none' ? 'No dealer: everyone plays against the table, you too. Set the table limits.'
    : "You're the bank: everyone else plays against your chips. Set the table limits.";
  const note = `Blackjack pays 3 to 2. The bank draws to 16 and ${rules.h17 ? 'hits' : 'stands on'} soft 17.${bank === 'me' ? ' You pay winning side bets from the bank too.' : ''}`;
  const deal = () => send({ t: 'choose', game: 'blackjack', bj: { min: toCents(f.min), max: toCents(f.max), rules, ...bankMsg(bank) } });
  return { ...f, rules, set, setVariant, freebet: rules.variant === 'freebet', intro, note, deal };
}

const houseIntro = (bank: Bank) => bank === 'bot' ? 'A bot is the house: you bet against it.'
  : bank === 'none' ? 'No dealer: everyone bets against the table, you too.'
  : "You're the house: everyone else bets against your chips.";

export function useBaccaratSetup(s: TableView, send: (m: ClientMsg) => void, myChips: number, bank: Bank) {
  const f = useLimitsFields(s, 'baccarat', myChips, bank);
  const stored = s.limits.house.baccarat?.rules as Partial<BacRules> | undefined;
  const [rules, setRules] = useState<BacRules>({ ...BAC_DEFAULT_RULES, ...(stored ?? {}) });
  const intro = `${houseIntro(bank)} No commission at this table.`;
  const deal = () => send({ t: 'choose', game: 'baccarat', bac: { min: toCents(f.min), max: toCents(f.max), rules, ...bankMsg(bank) } });
  return { ...f, rules, setRules, intro, deal };
}

export function useCrapsSetup(s: TableView, send: (m: ClientMsg) => void, myChips: number, bank: Bank) {
  const f = useLimitsFields(s, 'craps', myChips, bank);
  const intro = `${houseIntro(bank)} ${bank === 'none' ? 'The player on your left' : "The player on the house's left"} shoots one round: a come-out decision, or the point made or a seven.`;
  const note = 'Odds go behind line and come bets: 3x on 4 and 10, 4x on 5 and 9, 5x on 6 and 8 (6x laying). No commission bets.';
  const deal = () => send({ t: 'choose', game: 'craps', craps: { min: toCents(f.min), max: toCents(f.max), ...bankMsg(bank) } });
  return { ...f, intro, note, deal };
}

// ---------- Keep / Change limits ----------
export const LIMITS_MS = 10_000;

/** The Keep / Change step after a game is picked and its limits are already stored. */
export function useLimitsPrompt(s: TableView, send: (m: ClientMsg) => void) {
  const c = s.confirm;
  const [changing, setChanging] = useState(false);
  // The server keeps turnMsLeft/turnMsTotal in step with the confirm step, so no clock skew.
  const deadline = useMemo(() => Date.now() + (s.turnMsLeft ?? LIMITS_MS), [s.turnMsLeft]);
  const house = !!c && c.bb === undefined;
  const [bb, setBb] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [bank, setBank] = useState<Bank>('me');
  const myChips = s.seats.find(x => x.id === s.you)?.chips ?? 0;
  const name = GAMES.find(g => g.id === c?.game)?.name ?? '';
  const mine = s.chooserId === s.you;
  const who = s.seats.find(x => x.id === s.chooserId)?.name ?? 'The dealer';
  const line = !c ? '' : house
    ? `${name} · bets ${fmt(c.min ?? 0)} to ${fmt(c.max ?? 0)} · ${{ me: "you're the dealer", none: 'no dealer', bot: 'a bot is the dealer' }[bankOf(c)]}`
    : `${name} · blinds ${fmt(Math.round((c.bb ?? 0) / 2))}/${fmt(c.bb ?? 0)}`;
  const open = () => {
    if (!c) return;
    setBb(((c.bb ?? 0) / 100).toString()); setMin(((c.min ?? 0) / 100).toString()); setMax(((c.max ?? 0) / 100).toString());
    setBank(bankOf(c));
    setChanging(true);
  };
  const problem = changing ? (house
    ? limitsProblem(min, max, myChips, bank, HOUSE_ROLE[c!.game as House])
    : (!okCents(bb) ? 'Big blind must be more than 0' : null)) : null;
  const keep = () => send({ t: 'limits', keep: true });
  const deal = () => {
    if (problem) return;
    send(house ? { t: 'limits', keep: false, min: toCents(min), max: toCents(max), ...bankMsg(bank) } : { t: 'limits', keep: false, bb: toCents(bb) });
  };
  const sbHint = okCents(bb) ? `Small blind ${fmt(Math.round(toCents(bb) / 2))}` : undefined;
  return { c, name, mine, who, line, house, changing, setChanging, open, bb, setBb, min, setMin, max, setMax, bank, setBank, problem, keep, deal, deadline, sbHint };
}
