// Does an opening fit what you asked for? Title, place and level, decided in plain code, so reading hundreds of company
// job lists costs nothing. The AI only ranks what gets through.
import type { Settings } from '../settings.ts';
import { plainText } from './format.ts';

const has = (text: string, phrases: string[]) =>
  phrases.some((p) => plainText(p) && ` ${plainText(text)} `.includes(` ${plainText(p)} `));

// ── Level ──

const SENIOR =
  /\b(senior|sr|staff|principal|lead|leader|manager|mgr|director|head of|head|vp|svp|evp|vice president|president|chief|c[eftom]o|architect|expert|fellow|distinguished|supervisor|superintendent|controller|counsel|attorney|physician|surgeon|general manager|iii|iv|l[4-9]|e[4-9]|(level|tier|grade) [3-9])\b/i;
/** "Analyst 3" and "Partner, Tax" name a level. "24/7 Support" and "Partner Success Associate" don't. */
const SENIOR_AT_THE_END = /(?<![\d/.-])\b(partner|[3-9])\s*(?:$|[,(|]|[-–—]\s)/i;
const STARTING =
  /\b(new[ -]?grad(uate)?|(recent|university) grad(uate)?|entry[ -]level|trainee)\b|[,(|–—-]\s*early[ -]careers?\s*(?:$|[,()|])|^early[ -]career (?!recruit|talent|program)/i;
/** Titles that hold a senior-sounding word but aren't senior jobs. */
const NOT_SENIOR =
  /\b(lead generation|staff accountant|staff writer|staff assistant|staff nurse|chief of staff's assistant|assistant (store |restaurant |general |property |project |program |account |office |marketing )?manager|junior [\w ]*manager|associate (product|project|program|account|marketing|brand|community|property|case|customer success) manager|(to|for) (the )?(\w+ ){0,3}(director|president|manager|ceo|coo|cfo|partner|head)|executive assistant|administrative assistant|case manager|community manager|social media manager|manager in training)\b/gi;
const STUDENT =
  /\b(intern|interns|internship|internships|co-?op|working student|werkstudent|summer analyst|summer associate)\b/i;

export function seniorTitle(title: string): boolean {
  if (/\b(senior|sr|principal)\b/i.test(title)) return true;
  const rest = title.replace(NOT_SENIOR, ' ');
  return (SENIOR.test(rest) || SENIOR_AT_THE_END.test(rest)) && !STARTING.test(title);
}

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
};
const N = `(\\d{1,2}|${Object.keys(WORDS).join('|')})`;
const YEARS = new RegExp(
  `\\b${N}(?:\\s*\\(\\d{1,2}\\))?\\s*(?:\\+|plus)?\\s*(?:(?:-|–|—|to|or)\\s*${N}\\s*\\+?\\s*)?(?:or more\\s*)?(?:years?|yrs?|yoe)\\b(?!\\s+(?:of age|old|or older))`,
  'gi',
);

/** A wish about a degree or a skill, such as "MBA preferred", says nothing about the years beside it. */
const OTHER_WISH =
  /(?:^|[,;(]|\band\b)\s*(?:an? )?(?:mba|cpa|ph\.?d|(?:master|bachelor)'?s?|(?:advanced |graduate )?degree|certifi\w+|licen[cs]e|spanish|french|german|bilingual)\b(?:(?!\byears?\b)[^,;()]){0,80}\b(?:prefer\w*|a plus|nice to have|a bonus|desired|ideal)\b/gi;

const WISH = 'prefer\\w*|a plus|nice to have|a bonus|desired|ideal';
/** Wishes about something else in the same sentence as the years: where it was, a skill, or a higher number that would be nice. */
const SIDE_WISHES = [
  /[,(]\s*(?:ideally|preferably)\s+(?:in|at|with|within|from|for|working)\b[^,;)]*/gi,
  new RegExp(
    `(?<=\\b(?:experience|years?|yrs?|yoe))\\s*[,;(]\\s*(?!(?:strongly|highly|this|that|which|is|but|not|ideally|preferably|${WISH})\\b)(?:(?!(?:or|and|years?)\\b)[\\w+#./-]+\\s+){1,4}(?:${WISH})\\b\\)?`,
    'gi',
  ),
  new RegExp(`[,;(]\\s*(?:or )?${N}\\s*\\+?\\s*(?:years?\\s+)?(?:is |are )?(?:${WISH})\\b`, 'gi'),
  new RegExp(`^(?:(?!\\byears?\\b)[^,;])*\\b(?:${WISH})\\s*[,;](?=.*\\b(?:required|must|minimum|at least)\\b)`, 'i'),
];

/** The fewest years of experience a posting insists on. 0 when it doesn't say. Wishes ("preferred", "a plus") don't count. */
export function yearsRequired(posting: string): number {
  let most = 0;
  for (const whole of posting.split(/\n|(?<=[.;!?])\s+/)) {
    const line = SIDE_WISHES.reduce((s, wish) => s.replace(wish, ' '), whole.replace(OTHER_WISH, ' '));
    if (line.length > 600 || !/experience|\byoe\b|background|track record|work(ed|ing)|in a |as an? /i.test(whole))
      continue;
    if (
      /prefer|nice to have|bonus|a plus\b|ideal|desired|not required|\b(we have|we've|we bring|our (company|team|firm|founders)|founded|combined|collective|for (over|more than|the (last|past)))\b[^.]{0,60}years/i.test(
        line,
      )
    )
      continue;
    const found = [...line.matchAll(YEARS)]
      .map((m) => WORDS[m[1].toLowerCase()] ?? Number(m[1]))
      .filter((n) => n <= 20);
    if (found.length) most = Math.max(most, Math.min(...found)); // "5 years, or 2 with a master's" asks for 2 at least.
  }
  return most;
}

/** You listed this senior-sounding title yourself, and it isn't more senior still: "Product manager" lets in "Product Manager", not "Senior Product Manager". */
const askedFor = (title: string, roles: string[]) =>
  roles.some((r) => {
    if (!seniorTitle(r) || !wantedTitle(title, [r])) return false;
    const words = new Set(plainText(r).split(' '));
    return !seniorTitle(title.replace(/[\p{L}\p{N}]+/gu, (w) => (words.has(plainText(w)) ? ' ' : w)));
  });

/** Why a job is at the wrong level for someone starting out, or null when it isn't. */
export function levelProblem(
  title: string,
  posting: string | null,
  f: Settings['filter'],
  roles: string[] = [],
): string | null {
  if (!f.earlyCareer) return null;
  if (STUDENT.test(title) && !roles.some((r) => STUDENT.test(r))) return 'It is an internship';
  if (seniorTitle(title) && !askedFor(title, [...roles, ...f.titleHasAny]))
    return 'The title is for someone more senior';
  const years = posting ? yearsRequired(posting) : 0;
  return years > f.maxYears ? `It asks for ${years} years of experience` : null;
}

// ── Title ──

const FILLER = /^(entry|level|junior|jr|new|grad|graduate|early|career|and|of|the|for|in|i|ii|or)$/;
/** Employers use these for the same first job, so "Program coordinator" also finds "Program Associate". The ranking step reads the rest. */
const STARTER = /^(coordinator|associate|assistant|specialist|analyst|representative|administrator|generalist)$/;
const stem = (w: string) => (w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1') : w);
const stems = (s: string) =>
  plainText(s)
    .split(' ')
    .filter((w) => w && !FILLER.test(w))
    .map((w) => (w === 'ops' ? 'operation' : stem(w)));

/** Every word of a role you want is in the title, in any order: "Program coordinator" fits "Coordinator, Youth Programs". */
export function wantedTitle(title: string, roles: string[]): boolean {
  const there = new Set(stems(title));
  const starter = [...there].some((w) => STARTER.test(w));
  return roles.some((r) => {
    const words = stems(r);
    return words.length > 0 && words.every((w) => there.has(w) || (starter && words.length > 1 && STARTER.test(w)));
  });
}

// ── Place ──

const STATES: Record<string, string> = {
  AL: 'alabama',
  AK: 'alaska',
  AZ: 'arizona',
  AR: 'arkansas',
  CA: 'california',
  CO: 'colorado',
  CT: 'connecticut',
  DE: 'delaware',
  DC: 'district of columbia',
  FL: 'florida',
  GA: 'georgia',
  HI: 'hawaii',
  ID: 'idaho',
  IL: 'illinois',
  IN: 'indiana',
  IA: 'iowa',
  KS: 'kansas',
  KY: 'kentucky',
  LA: 'louisiana',
  ME: 'maine',
  MD: 'maryland',
  MA: 'massachusetts',
  MI: 'michigan',
  MN: 'minnesota',
  MS: 'mississippi',
  MO: 'missouri',
  MT: 'montana',
  NE: 'nebraska',
  NV: 'nevada',
  NH: 'new hampshire',
  NJ: 'new jersey',
  NM: 'new mexico',
  NY: 'new york',
  NC: 'north carolina',
  ND: 'north dakota',
  OH: 'ohio',
  OK: 'oklahoma',
  OR: 'oregon',
  PA: 'pennsylvania',
  RI: 'rhode island',
  SC: 'south carolina',
  SD: 'south dakota',
  TN: 'tennessee',
  TX: 'texas',
  UT: 'utah',
  VT: 'vermont',
  VA: 'virginia',
  WA: 'washington',
  WV: 'west virginia',
  WI: 'wisconsin',
  WY: 'wyoming',
};
const US_CITIES =
  'new york|manhattan|brooklyn|queens|san francisco|bay area|silicon valley|palo alto|mountain view|menlo park|redwood city|san mateo|oakland|berkeley|sunnyvale|santa clara|san jose|los angeles|santa monica|culver city|irvine|san diego|sacramento|seattle|bellevue|portland|denver|boulder|salt lake city|phoenix|scottsdale|tempe|las vegas|austin|dallas|houston|san antonio|chicago|detroit|ann arbor|minneapolis|milwaukee|madison|st louis|kansas city|columbus|cleveland|cincinnati|indianapolis|nashville|memphis|atlanta|charlotte|raleigh|durham|miami|tampa|orlando|jacksonville|washington dc|arlington|baltimore|philadelphia|pittsburgh|boston|somerville|new haven|jersey city|newark|buffalo|new orleans|honolulu'.split(
    '|',
  );
const ABROAD =
  'edmonton|winnipeg|regina|saskatoon|saskatchewan|alberta|manitoba|nova scotia|halifax|honduras|guatemala|el salvador|nicaragua|ecuador|quito|bolivia|paraguay|venezuela|dominican republic|south america|central america|monterrey|tijuana|montevideo|rio de janeiro|curitiba|belo horizonte|recife|kaunas|riga|tallinn|darmstadt|cologne|frankfurt|dusseldorf|stuttgart|leipzig|lyon|marseille|toulouse|porto|malaga|turin|gdansk|wroclaw|poznan|brno|slovakia|bratislava|slovenia|ljubljana|zagreb|armenia|yerevan|tbilisi|kazakhstan|cyprus|malta|luxembourg|iceland|reykjavik|russia|moscow|cork|galway|belfast|glasgow|cardiff|nottingham|sheffield|liverpool|rotterdam|eindhoven|utrecht|antwerp|ghent|basel|lausanne|gothenburg|malmo|aarhus|bergen|lahore|karachi|islamabad|dhaka|colombo|kolkata|ahmedabad|jaipur|kochi|osaka|kyoto|guangzhou|busan|penang|makati|cebu|quezon city|taguig|cambodia|canberra|adelaide|wellington|christchurch|morocco|casablanca|tunisia|algeria|senegal|cameroon|zambia|zimbabwe|mauritius|beirut|kuwait|bahrain|oman|doha|jeddah|jerusalem|haifa|canada|toronto|vancouver|montreal|ottawa|calgary|ontario|british columbia|quebec|mexico|mexico city|guadalajara|brazil|brasil|sao paulo|argentina|buenos aires|colombia|bogota|medellin|chile|santiago|peru|lima|costa rica|uruguay|latam|latin america|united kingdom|uk|england|scotland|wales|london|manchester|edinburgh|bristol|leeds|ireland|dublin|france|paris|germany|berlin|munich|hamburg|spain|madrid|barcelona|portugal|lisbon|italy|milan|rome|netherlands|amsterdam|belgium|brussels|switzerland|zurich|geneva|austria|vienna|sweden|stockholm|norway|oslo|denmark|copenhagen|finland|helsinki|poland|warsaw|krakow|czech|czechia|prague|hungary|budapest|romania|bucharest|bulgaria|sofia|greece|athens|serbia|belgrade|croatia|ukraine|kyiv|estonia|lithuania|vilnius|latvia|turkey|istanbul|israel|tel aviv|uae|united arab emirates|dubai|abu dhabi|saudi arabia|riyadh|qatar|egypt|cairo|kenya|nairobi|nigeria|lagos|ghana|rwanda|uganda|tanzania|ethiopia|south africa|cape town|johannesburg|india|bangalore|bengaluru|mumbai|delhi|new delhi|gurgaon|gurugram|hyderabad|chennai|pune|noida|pakistan|bangladesh|sri lanka|nepal|china|shanghai|beijing|shenzhen|hong kong|taiwan|taipei|japan|tokyo|south korea|korea|seoul|singapore|malaysia|kuala lumpur|thailand|bangkok|vietnam|hanoi|ho chi minh|philippines|manila|indonesia|jakarta|australia|sydney|melbourne|brisbane|perth|new zealand|auckland|karnataka|maharashtra|tamil nadu|telangana|kerala|gujarat|haryana|uttar pradesh|coimbatore|thiruvananthapuram|trivandrum|indore|chandigarh|mohali|nagpur|mysore|mysuru|vadodara|surat|lucknow|visakhapatnam|bhubaneswar|secunderabad|emea|apac|europe|eu|asia|africa'.split(
    '|',
  );
const USA = /\b(u\.?s\.?a?|united states|(?<!(latin|south|central) )america|nationwide|conus)\b/i;
const REMOTE = /\b(remote|anywhere|distributed|work from home|wfh|telework)\b/gi;
const NO_PLACE =
  /\b(hybrid|on-?site|in[ -]office|office|offices|hq|headquarters|multiple|various|locations?|any|flexible|field|based|full time|or|and|the|in|only|first|friendly|eligible)\b/gi;

/** What is left when the words that say how, not where, are gone. "Bend, OR" and "Gary IN" keep their state: "or" and "in" are words, too. */
const placeIn = (part: string) =>
  part
    .replace(REMOTE, ' ')
    .replace(NO_PLACE, (word, _group, at: number, all: string) =>
      /^(IN|OR)$/.test(word) && (/,\s*$/.test(all.slice(0, at)) || /^\s*($|[^\s\p{L}])/u.test(all.slice(at + 2)))
        ? word
        : ' ',
    );

/** Expand short names, so "NYC" and "New York" are one place. */
const tidy = (s: string) =>
  ` ${plainText(
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\bCAN\b/g, 'Canada')
      .replace(/\bNYC\b/gi, 'New York')
      .replace(/\bSF\b/g, 'San Francisco')
      .replace(/\bD\.C\.?/gi, 'DC')
      .replace(/\bL\.?A\.?(?=$|[;/|])/g, 'Los Angeles'),
  )} `;
const states = (s: string) =>
  Object.entries(STATES)
    .filter(
      ([code, name]) => new RegExp(`(^|[,(\\s-])${code}(?=$|[\\s,;)/|-])`).test(s) || tidy(s).includes(` ${name} `),
    )
    .map(([code]) => code)
    // "Bangalore, IN" is in India, not Indiana.
    .filter((code) => code !== 'IN' || /\bindiana\b/i.test(s) || abroad(s).length === 0);
/** State codes that are also the code of a country named in ABROAD, so "Berlin, DE" stays in Germany. */
const ALSO_COUNTRIES = /^(AR|CA|CO|DE|ID|IL|IN|MA|MT|TN)$/;
/** The American towns that are meant even so. */
const AMERICAN_TWINS =
  /^(dublin CA|moscow ID|geneva IL|peru IL|warsaw IN|athens TN|bristol TN|milan TN|paris (AR|TN))$/;
const AFTER_CITY = new RegExp(
  `^[\\s,(]+(?:(${Object.keys(STATES).join('|')})\\b|(${Object.values(STATES).join('|')})\\b)`,
);
/** Is this the American town of that name, such as Dublin, OH? The state has to come right after it. */
function americanTown(s: string, city: string): boolean {
  const at = s.toLowerCase().indexOf(city);
  if (at < 0) return false;
  const rest = s.slice(at + city.length);
  const code = rest.match(AFTER_CITY)?.[1];
  if (code) return !ALSO_COUNTRIES.test(code) || AMERICAN_TWINS.test(`${city} ${code}`);
  return Boolean(rest.toLowerCase().match(AFTER_CITY)?.[2]);
}
/** The places in a text that are outside the United States. */
const abroad = (s: string) => {
  const t = tidy(s).replace(/ new mexico /g, ' ');
  return ABROAD.filter((p) => t.includes(` ${p} `) && !americanTown(s, p));
};
const isCanada = (s: string) => /,\s*(ON|BC|QC|AB|MB|SK|NS|NB)\b/.test(s);
const inUsa = (s: string) =>
  !isCanada(s) &&
  (USA.test(s) ||
    ((states(s).length > 0 || US_CITIES.some((c) => tidy(s).includes(` ${c} `))) &&
      !abroad(s).some((p) => /canada|toronto|montreal|india|uk|united kingdom/.test(p))));

/** Country codes that can't be mistaken for a US state. */
const CODES =
  /\b(AU|AUS|NZ|GB|GBR|IE|IRL|FR|FRA|ES|ESP|DEU|PL|POL|BR|BRA|MX|MEX|SG|SGP|JP|JPN|PH|PHL|NL|NLD|IND|ZA|HK|KR)\b/;

/** Is a place on your list? One posting can name several, so any of them will do. */
export function wantedPlace(location: string | null, remote: boolean, wanted: string[]): boolean {
  if (!wanted.length || (!location && !remote)) return true;
  const wantsRemote = wanted.some((w) => /\bremote\b/i.test(w));
  const wantsUsa = wanted.some((w) => !/\bremote\b/i.test(w) && USA.test(w) && !w.includes(','));
  const parts = (location ?? '').split(/[;|\n•]|\s\/\s|\bor\b/);
  const named = parts.some((part) => plainText(placeIn(part)));
  return parts.some((part) => {
    const isRemote = remote || new RegExp(REMOTE.source, 'i').test(part);
    const place = placeIn(part);
    // "Warsaw | Hybrid": the second half says how, not where, so the first half decides.
    if (!plainText(place)) return isRemote ? wantsRemote || wantsUsa : !named;
    if (wanted.some((w) => samePlace(place, w))) return true;
    if (wantsUsa && inUsa(place)) return true;
    if (!isRemote || !wantsRemote) return false;
    // A remote job tied to another country isn't open to you, unless that country is on your list.
    return !isCanada(place) && abroad(place).length === 0 && (inUsa(place) || !CODES.test(place));
  });
}

function samePlace(place: string, wanted: string): boolean {
  const [first, ...rest] = wanted
    .replace(REMOTE, ' ')
    .replace(/[()]/g, ' ')
    .split(',')
    .map((x) => x.trim());
  if (!plainText(first)) return false;
  if (/^(us|usa|united states|america)$/i.test(first)) return false; // Handled as a whole country.
  const code = first.toUpperCase();
  if (STATES[code] || Object.values(STATES).includes(first.toLowerCase())) {
    const state = STATES[code] ? code : Object.entries(STATES).find(([, name]) => name === first.toLowerCase())![0];
    if (state !== 'NY' && state !== 'WA') return states(place).includes(state);
    if (!rest.length && !/^new york$/i.test(first))
      return states(place).includes(state) && !(state === 'WA' && /\bDC\b/.test(place));
  }
  if (!tidy(place).includes(tidy(first))) return false;
  const mine = states(rest.join(', '));
  const theirs = states(place.replace(new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' '));
  return !mine.length || !theirs.length || mine.some((s) => theirs.includes(s)); // Columbus, OH isn't Columbus, GA.
}

/** Title and place, from "search" unless you've set your own words in "filter". */
export function matches(
  job: { title: string; location: string | null; remote?: boolean },
  s: Pick<Settings, 'search' | 'filter'>,
): boolean {
  const { filter: f, search } = s;
  return (
    (f.titleHasAny.length ? has(job.title, f.titleHasAny) : wantedTitle(job.title, search.roles)) &&
    (!f.levelHasAny.length || has(job.title, f.levelHasAny)) &&
    !has(job.title, f.titleHasNone) &&
    levelProblem(job.title, null, f, search.roles) === null &&
    (f.locationHasAny.length
      ? !job.location || has(job.remote ? `${job.location} remote` : job.location, f.locationHasAny)
      : wantedPlace(job.location, Boolean(job.remote), search.locations))
  );
}
