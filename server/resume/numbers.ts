// The number rules for a rewritten résumé line: every amount has to be in the original, and still count the same thing.

const WORDS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const AMOUNTS =
  /[½⅓⅔¼¾]|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|dozen|hundred|thousand|million|billion|trillion|half|halved|thirds?|quarter(?:ed)?|fifth|tenth|doubled?|tripled?|quadrupled?|twice|thrice|\w+fold)s?\b/gi;
const MONEY = '(?:US|CA|AU|NZ|HK|R|A|C)?\\$|[£€¥₹₩₽₺₪]|\\b(?:usd|eur|gbp|chf|cad|aud|inr|jpy)\\b';
const DIGITS = new RegExp(
  `(?:(${MONEY})\\s?)?(\\d+(?:[.,]\\d+)*)` +
    `(\\s?%|\\s?(?:per\\s?cent|pct)\\b|\\s?percentage points?\\b|\\s?[x×](?![a-z])|\\s?times\\b|-?\\s?fold\\b|\\s?(?:bn|mn|mm|mil|million|billion|trillion|thousand|[kmbt])\\b)?` +
    `(\\+)?(?:\\s?(${MONEY}|\\b(?:euros?|dollars?|zł)))?`,
  'gi',
);
/** Different ways to write one unit. */
const SAME: Record<string, string> = {
  '×': 'x',
  times: 'x',
  fold: 'x',
  bn: 'b',
  billion: 'b',
  mn: 'm',
  mil: 'm',
  million: 'm',
  thousand: 'k',
  trillion: 't',
  usd: '$',
  us$: '$',
  dollar: '$',
  dollars: '$',
  eur: '€',
  euro: '€',
  euros: '€',
  gbp: '£',
  inr: '₹',
  jpy: '¥',
};
const same = (s: string) => SAME[s] ?? s;
/** "Over 40" says more than "40", and "under 40" says something else. In "over 2 years" the word only means "during". */
function bound(s: string, at: number, length: number): string {
  const before = s.slice(0, at);
  if (/\b(?:under|less than|fewer than|below)\s+(?:an?\s+)?$/i.test(before)) return '-';
  if (/\b(?:more than|above|exceeding|upwards of|at least)\s+(?:an?\s+)?$/i.test(before)) return '+';
  const during = /^\s*(?:second|minute|hour|day|week|month|quarter|year)s?\b/i.test(s.slice(at + length));
  return /\bover\s+(?:an?\s+)?$/i.test(before) && !during ? '+' : '';
}
/** Every amount in a line with what it counts in, so 40, 40%, $40 and 40+ are four different claims. */
function numbers(s: string): Set<string> {
  const digits = [...s.matchAll(DIGITS)].map((m) => {
    const [whole, before = '', n, unit = '', plus = '', after = ''] = m;
    const what = same(unit.replace(/^[\s-]+/, '').toLowerCase());
    const money = same((before || after).toLowerCase());
    return `${money}${n.replace(/,/g, '')}${/point/.test(what) ? ' points' : /%|cent|pct/.test(what) ? '%' : what}${plus || bound(s, m.index, whole.length)}`;
  });
  const words = [...s.matchAll(AMOUNTS)].map((m) => {
    const w = m[0].toLowerCase();
    return (WORDS.includes(w) ? String(WORDS.indexOf(w)) : w) + bound(s, m.index, w.length);
  });
  return new Set([...digits, ...words]);
}
const TIME = /^(?:second|minute|hour|day|week|month|quarter|year)$/;
const LINKING = /^(?:a|an|the|of|new|more|than|about|over|per|each|other|different)$/;
/** What each number counts: the next two words that mean something, up to the next number or the end of the phrase. */
function counted(s: string): { n: string; words: string[] }[] {
  const out: { n: string; words: string[]; open: boolean }[] = [];
  for (const [token] of s.toLowerCase().matchAll(/\d+(?:[.,]\d+)*|\p{L}+|[,;.()]/gu)) {
    const n = /^\d/.test(token) ? token.replace(/,/g, '') : WORDS.includes(token) ? String(WORDS.indexOf(token)) : null;
    const last = out.at(-1);
    if (n !== null) {
      if (last) last.open = false;
      out.push({ n, words: [], open: true });
    } else if (last?.open) {
      if (/^\p{L}/u.test(token) && !/^(?:in|on|at|to|for|from|with|by|and|or)$/.test(token)) {
        if (!LINKING.test(token)) last.words.push(token.replace(/s$/, ''));
        if (last.words.length === 2) last.open = false;
      } else last.open = false;
    }
  }
  return out;
}
/** A number of yours that now counts something else: "6 volunteers on 14 tasks" turned into "14 volunteers on 6 tasks". */
function movedNumber(before: string, after: string): string | null {
  const was = counted(before);
  for (const { n, words } of counted(after)) {
    const mine = was.filter((x) => x.n === n);
    if (!mine.length) continue;
    for (const w of words) {
      const owners = was.filter((x) => x.words.includes(w));
      if (owners.length && !owners.some((x) => x.n === n)) return `${n} ${w}`;
      const times = mine.flatMap((x) => x.words.filter((y) => TIME.test(y)));
      if (TIME.test(w) && times.length && !times.includes(w)) return `${n} ${w}`;
    }
  }
  return null;
}

/** Why the numbers in a rewritten line can't be used, or null when nothing is wrong with them. */
export function numberProblem(before: string, after: string): string | null {
  const known = numbers(before);
  const added = [...numbers(after)].filter((n) => !known.has(n) && !known.has(`${n}+`) && !known.has(`${n}-`)); // "60+" may become "60", never the other way round.
  if (added.length) return `It has a number the original doesn't: ${added.join(', ')}`;
  const moved = movedNumber(before, after);
  return moved && `A number counts something else than in the original: ${moved}`;
}
