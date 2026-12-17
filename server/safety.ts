/**
 * Chat safety block. Best effort, no profanity filter: swearing is fine.
 * Rejects text about child sexual abuse, child trafficking or pedophilia.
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

const KID = '(?:child|childs|children|kid|kids|kidz|kiddo|kiddos|toddlers?|infants?|preteens?|underage|schoolgirls?|schoolboys?|minors|agekid)';
const STRONG = '(?:rap(?:e|es|ed|ing|ist)|molest\\w*|groom(?:s|ed|ing|er)?|traffick\\w*|prostitut\\w*)';
const BUY = '(?:sell|sells|selling|sold|buy|buys|buying|bought)';
const FILL = '(?:(?:a|an|the|my|your|some|these|those|of|with|and|to) )*';

const PATTERNS: RegExp[] = [
  /\bcsam\b|\blolicon\b|\bshotacon\b|\bloli\b/,
  new RegExp(`\\b${KID} ?(?:of )?(?:porn\\w*|sex|rape|abuse|abusers?|exploitation|${STRONG})\\b`),   // child porn, kid sex, child abuse
  new RegExp(`\\b(?:sex with|porn of|porn with) ${FILL}${KID}\\b`),                                                // sex with a child
  new RegExp(`\\b${STRONG} ${FILL}${KID}\\b`),                                                       // molested a child
  new RegExp(`\\b${KID} (?:\\w+ ){0,2}${STRONG}\\b`),                                                // children are trafficked
  new RegExp(`\\b${BUY} ${FILL}${KID}\\b`),                                                          // selling kids
  new RegExp(`\\b${KID} for sale\\b`),                                                               // kids for sale
  /\b(?:minor|child|kid)s? attracted\b/,
  /\bunder ?age (?:sex|porn)\b/,
];
const PEDO_OK = /^(?:pedomet|pedolog|pedodont|pedocal|pedogen|pedal)/;
const AGE = /\b(?:[0-9]|1[0-7]) ?-?(?:yo|y o|yr|yrs|year|years)(?: ?-?olds?)?\b/g;

/** True when the message should be rejected. */
export function isBlocked(text: string): boolean {
  if (!text) return false;
  const p = plain(text).replace(AGE, ' agekid ');
  for (const amb of ['i', 'l'] as const) {
    // "p e d o" or "p.e.d.o": runs of single letters are glued back into one word
    const words: string[] = [];
    let run = false;
    for (const w of spaced(p, amb).split(' ').filter(Boolean)) {
      if (w.length === 1 && run) words[words.length - 1] += w; else words.push(w);
      run = w.length === 1;
    }
    if (words.some(w => /^(?:pedo|paedo)/.test(w) && !PEDO_OK.test(w))) return true;
    const s = words.join(' ');
    if (PATTERNS.some(r => r.test(s))) return true;
  }
  return false;
}
