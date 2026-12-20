/**
 * Chat safety block for messages and nicknames. Best effort, no profanity filter: swearing is fine.
 * Rejects text about child sexual abuse, child trafficking or pedophilia, slurs, and serious abuse
 * (telling someone to kill themselves, rape threats, calls to kill a group of people).
 * Blocked text is never stored, logged or broadcast (the caller just throws).
 */

const LOOKALIKE: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'і': 'i',
  'α': 'a', 'ε': 'e', 'ο': 'o', 'ρ': 'p', 'æ': 'ae', 'ø': 'o',
};
const LEET: Record<string, string> = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '+': 't' };
const AMBIG = new Set(['1', '|', '!']); // read as i or as l

/** Lowercase, drop accents, map lookalike letters. Digits and symbols are kept. */
function plain(text: string): string {
  const t = text.toLowerCase().replace(/[æø]/g, c => LOOKALIKE[c]);
  return t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x00-\x7f]/g, c => LOOKALIKE[c] ?? c);
}

/** Spaced lowercase words, with leetspeak undone; `amb` is what 1 | ! become (i or l). */
function spaced(p: string, amb: 'i' | 'l'): string {
  const t = [...p].map(c => AMBIG.has(c) ? amb : LEET[c] ?? c).join('');
  return t.replace(/[^a-z]+/g, ' ').trim().replace(/(.)\1{2,}/g, '$1$1');
}

// A "kid word": a child, a minor, or an age under 18 (digits and spelled ages are turned into "agekid" first).
const K = '(?:(?:little|young) (?:girls?|boys?)|underage(?: (?:girls?|boys?))?|child|childs|children|kid|kids|kidz|kiddo|kiddos|kiddie|kiddy|minors?|teens?|babies|baby|toddlers?|infants?|preteens?|schoolgirls?|schoolboys?|agekid)';
const SEX = '(?:sex(?:es|ual|ually)?|porn\\w*|nude\\w*|naked)';
const ART = '(?:(?:a|an|the|my|some|these|those|that) )*';
const TRAFFIC = '(?:traffick\\w*|molest\\w*|prostitut\\w*)';
const ACTIVE = '(?:rap(?:e|es|ed|ing)|molest\\w*|groom(?:s|ed|ing)?|traffick\\w*|prostitut\\w*|fuck\\w*)';
const PASSIVE = '(?:raped|molested|trafficked|groomed|prostituted)';

const PATTERNS: RegExp[] = [
  /\bcsam\b|\blolicon\b|\bshotacon\b|\bloli\b/,
  new RegExp(`\\b(?:child|kid)s?porn`),                                                                   // childporn, kidporn
  new RegExp(`\\b${K} (?:(?:and|a|for|of|with) )?${SEX}\\b`),                                              // child porn, kid nudes, 15yo and sex
  new RegExp(`\\b(?:nude\\w*|naked)(?: (?:pics?|of|with|and|a|an|the|my))* ${K}\\b`),                     // nude kids, nudes of a 13 yo
  new RegExp(`\\b(?:sex\\w*|porn\\w*)(?: (?:pics?|videos?|and|a|an|the|my))* (?:of|with|involving) ${ART}${K}\\b`), // sex pics of a 12 year old
  new RegExp(`\\bsexy agekid|\\bagekid sexy\\b`),                                                          // sexy 12yo
  new RegExp(`\\b${ACTIVE} ${ART}${K}\\b`),                                                                // molested a child, fucking kids
  new RegExp(`\\b${K} (?:(?:is|are|were|was|being|get|got|been|be) )${PASSIVE}\\b`),                      // kids were raped
  new RegExp(`\\b${K} (?:(?:of|and|in) )?${TRAFFIC}\\b|\\b${TRAFFIC} (?:(?:of|in|the|a|these) )*${K}\\b`), // child trafficking
  new RegExp(`\\b(?:child|childs|children|kid|kids|kidz) abuse\\b|\\b${K} rape\\b`),                                                          // child abuse, baby rape
  new RegExp(`\\b(?:sell|sells|selling|sold|buy|buys|buying|bought) (?:(?:a|an|some|these|those) )*${K}(?: (?:for|to|online)\\b.*)?$`), // selling kids
  new RegExp(`\\b${K} for sale\\b`),                                                                       // kids for sale
  /\bunderage (?:girls?|boys?)\b/,
  /\b(?:minor|child|kid)s? attracted\b/,
];
// Slurs with no innocent word around them are caught anywhere, also inside a nickname. Words that are also a name or an
// ordinary word (a chink in the armor, spic and span, a Maine coon, Kike, Paki) count only when aimed at someone.
const AIMED = '(?:you|ur|u|fucking|fuckin|dirty|filthy|stupid|dumb|ugly|damn|smelly|disgusting)';
const GROUP = '(?:jews?|muslims?|arabs?|mexicans?|asians?|indians?|immigrants?|gays?|lesbians?|trans|trannies|(?:black|white|brown|gay|trans|jewish) people)';
const ABUSE: RegExp[] = [
  /(?<!\bs)n+i+g+ ?g+(?:e+r|a+(?!rd)|uh)/, // not snigger, niggardly
  /\bn+ i+ ?g+ ?g+ ?(?:e+ ?r|a)\b/,
  /fa+gg+[oi]+t|\bfags?\b/,
  /wetback|raghead|towelhead|\bbeaners?\b|\bgooks?\b|\bkikes\b|\bspics\b|\bchinks\b(?! in\b)|\bpakis\b|\bshemales?\b|\btrannies\b/,
  /(?<!\ben )\bretards?\b|\bretarded\b/,
  new RegExp(`\\b${AIMED} (?:kike|spic|chink|coons?|paki|tranny|dykes?)\\b`),
  /\bkys\b|(?:^|\b(?:go|just|should|please|pls|and|now) )(?:kill|hang|neck) (?:yourself|urself|yourselves)\b/,
  /\bhope (?:you|u|your \w+) (?:die|dies|get cancer|gets cancer|get raped|gets raped)\b/,
  /\b(?:gonna|will|ill|should|wanna|want to|going to) rape (?:you|u|your|ur|her|him|them)\b/,
  new RegExp(`\\b(?:gas|kill|hang|lynch|exterminate|shoot|murder) (?:all )?(?:the |those |these )?${GROUP}\\b`),
  /\b(?:heil|sieg) (?:hitler|heil)\b|\bhitler was right\b|\bwhite power\b/,
];
const PEDO_OK = /^(?:pedomet|pedolog|pedodont|pedocal|pedogen)/;
const SPELLED = /\b(?:twelve|thirteen|fourteen|fifteen|sixteen|seventeen)[ -]?(?:years?[ -]?olds?|yo|yrs?)\b/g;
const AGE = /\b(?:[0-9]|1[0-7]) ?-?(?:yo|y o|yr|yrs|year|years)(?: ?-?olds?)?\b/g;
const EXEMPT = /\b(?:was|is|are|like) (?:child|kid)s? abuse\b/g; // "that river was child abuse lol"

/** True when the message should be rejected. */
export function isBlocked(text: string): boolean {
  if (!text) return false;
  const p = plain(text).replace(/(?<=[a-z1!|])99(?=[a-z3@])/g, 'gg').replace(SPELLED, ' agekid ').replace(AGE, ' agekid ').replace(/\bunder age\b/g, 'underage').replace(/\bporn ?stars?\b/g, ' ');
  for (const amb of ['i', 'l'] as const) {
    // "p e d o" or "p.e.d.o": runs of single letters are glued back into one word
    const words: string[] = [];
    let run = false;
    for (const w of spaced(p, amb).split(' ').filter(Boolean)) {
      if (w.length === 1 && run) words[words.length - 1] += w; else words.push(w);
      run = w.length === 1;
    }
    if (words.some(w => /^(?:pedo|paedo)/.test(w) && !PEDO_OK.test(w))) return true;
    // "pe do", "pp e d o": a run of short fragments is glued and checked too
    let frag = '';
    for (const w of [...spaced(p, amb).split(' ').filter(Boolean), '']) {
      if (w.length <= 2 && w) frag += w;
      else { if (frag.length >= 3 && /pedo|paedo/.test(frag)) return true; frag = ''; }
    }
    const s = words.join(' ').replace(EXEMPT, ' ');
    if (PATTERNS.some(r => r.test(s)) || ABUSE.some(r => r.test(s))) return true;
  }
  return false;
}
