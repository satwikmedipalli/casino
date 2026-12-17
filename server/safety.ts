/**
 * Chat safety block. Best effort, no profanity filter: swearing is fine.
 * Rejects text about child sexual abuse, child trafficking or pedophilia.
 * Blocked text is never stored, logged or broadcast (the caller just throws).
 */

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i', '+': 't' };

/** Lowercase, undo leetspeak, drop accents, and collapse repeated letters. Keeps word gaps as single spaces. */
function normalize(text: string, joined: boolean): string {
  let t = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  t = [...t].map(c => LEET[c] ?? c).join('');
  // separators between letters ("p.e.d.o") are removed in the joined form; otherwise they become spaces
  t = joined ? t.replace(/[^a-z]/g, '') : t.replace(/[^a-z]+/g, ' ').trim();
  return t.replace(/(.)\1{2,}/g, '$1$1');
}

// Terms that are blocked on their own (matched on the joined, separator-free text so "p e d o" is caught).
const TERMS = [
  'pedophil', 'paedophil', 'pedofil', 'paedofil', 'pedoph', 'paedoph', 'pedo',
  'childporn', 'kidporn', 'childsex', 'kidsex', 'childrape', 'kidrape', 'childabuse', 'childmolest', 'molestchild', 'molestkid',
  'childtraffick', 'kidtraffick', 'traffickchild', 'traffickkid', 'traffickingchild', 'traffickingkid', 'traffickingofchild',
  'sextraffickchild', 'childsextraffick', 'humantraffickchild', 'childprostitut', 'kidprostitut',
  'cheesepizza', 'underagesex', 'sexwithminor', 'sexwithchild', 'sexwithkid', 'minorattracted', 'mapagenda',
  'groomchild', 'groomkid', 'groomingchild', 'groomingkid', 'lolicon', 'shotacon', 'csam',
];
// "pedo" is also the start of words like "pedometer" or "pedocal"; allow those on the joined form is impossible,
// so "pedo" is checked on word boundaries instead of the joined text.
const JOINED_TERMS = TERMS.filter(t => t !== 'pedo' && t !== 'pedoph' && t !== 'paedoph');
const WORD_TERMS = /\b(pedo|pedos|paedo|paedos|pedophile|pedophiles|pedophilia|kiddie ?porn|kiddy ?porn|loli|lolis)\b/;

const MINOR_WORD = /^(child|children|kid|kids|kiddo|kiddos|minor|minors|underage|toddler|toddlers|infant|infants|preteen|preteens|schoolgirl|schoolgirls|schoolboy|schoolboys|juvenile|juveniles)$/;
const ABUSE_WORD = /^(rape|rapes|raped|raping|rapist|molest|molests|molested|molesting|molestation|molester|groom|grooms|groomed|grooming|groomer|traffick|trafficks|trafficked|trafficking|trafficker|traffickers|sexual|sexually|sex|porn|porno|nude|nudes|prostitute|prostitutes|prostitution|exploit|exploiting|exploitation|abuse|abused|abusing|abuser)$/;
// "10 year old", "12yo", "15 yrs": an explicit age under 18 counts as a minor term. Checked on the raw text (digits are leetspeak later).
const AGE = /\b(?:[0-9]|1[0-7]) ?-?(?:yo|y\.o\.?|yr|yrs|year|years)(?:[ -]?olds?)?\b/;

const WINDOW = 6; // words between a minor term and an abuse term

/** True when the message should be rejected. */
export function isBlocked(text: string): boolean {
  if (!text) return false;
  const spaced = normalize(text, false);
  const joined = normalize(text, true);
  if (JOINED_TERMS.some(t => joined.includes(t))) return true;
  // "p e d o" or "p.e.d.o": runs of single letters are glued back into one word
  const words: string[] = [];
  let run = false;
  for (const w of spaced.split(' ').filter(Boolean)) {
    if (w.length === 1 && run) words[words.length - 1] += w;
    else words.push(w);
    run = w.length === 1;
  }
  if (WORD_TERMS.test(words.join(' '))) return true;
  const minor: number[] = [], abuse: number[] = [];
  words.forEach((w, i) => { if (MINOR_WORD.test(w)) minor.push(i); if (ABUSE_WORD.test(w)) abuse.push(i); });
  if (AGE.test(text.toLowerCase()) && abuse.length) return true;
  return minor.some(i => abuse.some(j => Math.abs(i - j) <= WINDOW));
}
