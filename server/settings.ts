// Reads the three files that describe you: settings.jsonc, about.md and resume.md, all in profile/.
// Problems are collected in plain words and shown on the Setup screen instead of crashing the app.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { parseResume, type Resume } from './resume/parse.ts';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const DEFAULTS = {
  name: '',
  timezone: 'auto',
  search: {
    roles: [] as string[],
    level: '',
    locations: [] as string[],
    industries: [] as string[],
    avoid: [] as string[],
    notes: '',
    helpers: 2,
    searchesPerHelper: 6,
    maxAgeDays: 45,
    weekly: { enabled: true, day: 'Sunday', time: '07:00' },
  },
  filter: {
    earlyCareer: true,
    maxYears: 2,
    titleHasAny: [] as string[],
    levelHasAny: [] as string[],
    titleHasNone: [] as string[],
    locationHasAny: [] as string[],
  },
  companies: [] as { name: string; careersUrl: string }[],
  companyCheck: { enabled: true, time: '06:30', starterList: true },
  autopilot: { enabled: true, rolesPerDay: 3, findPeople: true, maxCostPerDayUsd: 2 },
  sources: { greenhouse: true, lever: true, ashby: true, workable: false },
  resume: { pageSize: 'letter', coverLetter: 'when-asked', neverSay: [] as string[] },
  alreadySettled: [] as string[],
  outreach: { maxPeople: 3, school: '', lookFor: [] as string[], noteMaxCharacters: 300, tone: '' },
  models: { plan: 'opus', search: 'haiku', rank: 'sonnet', resume: 'sonnet', review: 'sonnet', outreach: 'sonnet' },
  maxCostPerCallUsd: 2,
};
export type Settings = typeof DEFAULTS;

/** Remove // and block comments and trailing commas, leaving anything inside a string alone. */
export function stripComments(text: string): string {
  return text
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, str) => str ?? '')
    .replace(/("(?:\\.|[^"\\])*")|,(\s*[}\]])/g, (_, str, close) => str ?? close);
}

const kindOf = (v: unknown) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);
const KIND_WORDS: Record<string, string> = {
  list: 'a list in [ ]',
  string: 'text in quotes',
  number: 'a number',
  boolean: 'true or false',
  object: 'a group in { }',
};

/** Lay the user's values over the defaults, reporting typos and wrong types instead of ignoring them. */
function merge(base: any, given: any, where: string, problems: string[]): any {
  const out = structuredClone(base);
  for (const [key, value] of Object.entries(given)) {
    const name = where ? `${where}.${key}` : key;
    if (!Object.hasOwn(base, key)) {
      problems.push(`settings.jsonc: "${name}" isn't a setting. Check the spelling against docs/configuration.md.`);
    } else if (kindOf(value) !== kindOf(base[key])) {
      problems.push(`settings.jsonc: "${name}" should be ${KIND_WORDS[kindOf(base[key])]}.`);
    } else if (kindOf(value) === 'object') {
      out[key] = merge(base[key], value, name, problems);
    } else if (Array.isArray(value) && key !== 'companies' && value.some((x) => typeof x !== 'string')) {
      problems.push(`settings.jsonc: every item in "${name}" should be text in quotes.`);
    } else out[key] = value;
  }
  return out;
}

export function parseSettings(text: string): { settings: Settings; problems: string[] } {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(stripComments(text));
  } catch (e) {
    return {
      settings: structuredClone(DEFAULTS),
      problems: [`settings.jsonc can't be read: ${(e as Error).message}. A missing comma or quote is the usual cause.`],
    };
  }
  if (kindOf(raw) !== 'object')
    return { settings: structuredClone(DEFAULTS), problems: ['settings.jsonc must start with { and end with }.'] };
  const s: Settings = merge(DEFAULTS, raw, '', problems);
  const check = (ok: boolean, message: string) => void (ok || problems.push(`settings.jsonc: ${message}`));
  const range = (n: number, lo: number, hi: number, name: string) =>
    check(n >= lo && n <= hi, `"${name}" must be from ${lo} to ${hi}.`);
  const time = (t: string, name: string) =>
    check(/^([01]\d|2[0-3]):[0-5]\d$/.test(t), `"${name}" must be a 24-hour time such as "07:00".`);
  time(s.search.weekly.time, 'search.weekly.time');
  time(s.companyCheck.time, 'companyCheck.time');
  check(DAYS.includes(s.search.weekly.day.toLowerCase()), '"search.weekly.day" must be a day such as "Sunday".');
  range(s.search.helpers, 1, 8, 'search.helpers');
  range(s.search.searchesPerHelper, 1, 12, 'search.searchesPerHelper');
  range(s.search.maxAgeDays, 1, 365, 'search.maxAgeDays');
  range(s.filter.maxYears, 0, 20, 'filter.maxYears');
  range(s.autopilot.rolesPerDay, 0, 20, 'autopilot.rolesPerDay');
  range(s.autopilot.maxCostPerDayUsd, 0, 100, 'autopilot.maxCostPerDayUsd');
  range(s.outreach.maxPeople, 1, 3, 'outreach.maxPeople');
  range(s.outreach.noteMaxCharacters, 100, 1000, 'outreach.noteMaxCharacters');
  range(s.maxCostPerCallUsd, 0.05, 50, 'maxCostPerCallUsd');
  check(['letter', 'a4'].includes(s.resume.pageSize), '"resume.pageSize" must be "letter" or "a4".');
  check(
    ['when-asked', 'always', 'never'].includes(s.resume.coverLetter),
    '"resume.coverLetter" must be "when-asked", "always" or "never".',
  );
  for (const [k, m] of Object.entries(s.models))
    check(/^[a-z0-9][\w.\-:[\]]*$/i.test(m), `"models.${k}" isn't a model name.`);
  check(
    s.companies.every((c) => c && typeof c.name === 'string' && typeof c.careersUrl === 'string'),
    'each company needs "name" and "careersUrl".',
  );
  if (s.timezone !== 'auto') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: s.timezone });
    } catch {
      check(false, `"${s.timezone}" isn't a time zone. Use one like "America/Chicago", or "auto".`);
    }
  }
  return { settings: s, problems };
}

/** The only files the app will read or write in profile/. */
export const PROFILE_FILES = { settings: 'settings.jsonc', about: 'about.md', resume: 'resume.md' } as const;
export type ProfileFile = keyof typeof PROFILE_FILES;
export const isProfileFile = (f: string): f is ProfileFile => Object.hasOwn(PROFILE_FILES, f);

/** What was saved in the demo. It's kept in memory, so the demo never changes a file and starts fresh each time. */
const demoFiles = new Map<ProfileFile, string>();

export function readProfileFile(file: ProfileFile): string | null {
  if (config.demo && demoFiles.has(file)) return demoFiles.get(file)!;
  try {
    return fs.readFileSync(path.join(config.profileDir, PROFILE_FILES[file]), 'utf8');
  } catch {
    return null;
  }
}

export function writeProfileFile(file: ProfileFile, text: string) {
  if (config.demo) return void demoFiles.set(file, text);
  fs.mkdirSync(config.profileDir, { recursive: true, mode: 0o700 });
  const target = path.join(config.profileDir, PROFILE_FILES[file]);
  const before = readProfileFile(file);
  // The version before each save is kept beside the file, such as resume.backup.md.
  if (before?.trim() && before !== text && before !== exampleFile(file)) {
    const { dir, name, ext } = path.parse(target);
    fs.writeFileSync(path.join(dir, `${name}.backup${ext}`), before, { mode: 0o600 });
  }
  replaceFile(target, text);
}

/** Write a new file beside the old one, then swap them, so a full disk can't leave you with half a file. */
function replaceFile(target: string, text: string) {
  const real = fs.existsSync(target) ? fs.realpathSync(target) : target; // Yours may be a link to a synced folder.
  const fresh = `${real}.new`;
  try {
    fs.writeFileSync(fresh, text, { mode: 0o600 });
    fs.renameSync(fresh, real);
  } catch (e) {
    fs.rmSync(fresh, { force: true });
    throw e;
  }
}

export const exampleFile = (file: ProfileFile) =>
  fs.readFileSync(path.join(config.exampleDir, PROFILE_FILES[file]), 'utf8');
/** Whether a file is there, and whether it's yours or still the made-up example. */
export function fileStatus(file: ProfileFile): 'missing' | 'example' | 'yours' {
  const text = readProfileFile(file);
  return !text?.trim() ? 'missing' : !config.demo && text === exampleFile(file) ? 'example' : 'yours';
}

/** Copy any starter file that's missing. Never overwrites one that exists. */
export function createStarterFiles(): string[] {
  const made: string[] = [];
  fs.mkdirSync(config.profileDir, { recursive: true, mode: 0o700 });
  for (const name of Object.values(PROFILE_FILES)) {
    const target = path.join(config.profileDir, name);
    if (fs.existsSync(target)) continue;
    fs.copyFileSync(path.join(config.exampleDir, name), target);
    fs.chmodSync(target, 0o600);
    made.push(name);
  }
  return made;
}

/** Settings that describe the example person, where a leftover would quietly give you someone else's results. */
export const PERSONAL: Record<string, string> = {
  'search.roles': 'job titles',
  'search.locations': 'places',
  'search.notes': 'anything else about the job',
  alreadySettled: 'things already decided',
  'outreach.school': 'your school',
};
/** Choices that you may share with the example person. One match is likely your own answer; several are a form nobody finished. */
const COMMON = ['search.roles', 'search.locations', 'search.notes'];
export const realLeftovers = (same: string[]) => (same.length === 1 && COMMON.includes(same[0]) ? [] : same);
export const valueAt = (s: any, key: string) => key.split('.').reduce((v, k) => v?.[k], s);

const STILL: Record<string, string> = {
  'settings.jsonc': 'Your settings are',
  'about.md': '"About you" is',
  'resume.md': 'Your résumé is',
};
/** What is still there from the made-up example, in words that say where to look. */
function exampleLeftovers(files: Record<string, string>, settings: Settings): string[] {
  const at = (s: any, key: string) => JSON.stringify(valueAt(s, key));
  const linesOf = (md: string) =>
    md
      .replace(/<!--[\s\S]*?-->/g, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^##? /.test(l));
  return Object.entries(files).flatMap(([name, mine]) => {
    const example = fs.readFileSync(path.join(config.exampleDir, name), 'utf8');
    if (!mine.trim()) return []; // Already reported as missing.
    if (mine === example) return [`${STILL[name]} still the made-up example. Add your own.`];
    if (name === 'settings.jsonc') {
      const theirs = parseSettings(example).settings;
      const left = realLeftovers(Object.keys(PERSONAL).filter((key) => at(settings, key) === at(theirs, key)));
      return left.length
        ? [
            `Settings still have the example person's details in: ${left.map((k) => PERSONAL[k]).join(', ')}. Change them, or clear the ones you don't need.`,
          ]
        : [];
    }
    const theirs = new Set(linesOf(example));
    const left = linesOf(mine).filter((l) => theirs.has(l));
    return left.length
      ? [
          `${name} still has ${left.length === 1 ? 'a line' : `${left.length} lines`} from the made-up example, starting with "${left[0].slice(0, 80)}". Replace or delete ${left.length === 1 ? 'it' : 'them'}.`,
        ]
      : [];
  });
}

export interface Profile {
  settings: Settings;
  about: string;
  resume: Resume | null;
  /** Everything that needs the user's attention, in plain words. Empty means ready. */
  problems: string[];
}

export function loadProfile(): Profile {
  const settingsText = readProfileFile('settings');
  const about = readProfileFile('about') ?? '';
  const resumeText = readProfileFile('resume') ?? '';
  const { settings, problems } =
    settingsText == null
      ? {
          settings: structuredClone(DEFAULTS),
          problems: ['Your settings are missing. Fill in Settings on the Setup screen.'],
        }
      : parseSettings(settingsText);
  if (settings.timezone === 'auto') settings.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let resume: Resume | null = null;
  try {
    if (!resumeText.trim()) throw new Error('Your résumé is missing. Add it on the Setup screen.');
    resume = parseResume(resumeText);
  } catch (e) {
    problems.push((e as Error).message);
  }
  if (!about.trim())
    problems.push('"About you" is empty. Answer a few questions on the Setup screen, or write it yourself.');
  if (settingsText != null && !settings.name) problems.push('Settings: add your name.');
  if (settingsText != null && !settings.search.roles.length)
    problems.push('Settings: add the job titles you want, or there is nothing to search for.');
  if (!config.demo) {
    // Starter files are a made-up person. Searching or building a résumé with their details would be worse than stopping.
    problems.push(
      ...exampleLeftovers(
        { 'settings.jsonc': settingsText ?? '', 'about.md': about, 'resume.md': resumeText },
        settings,
      ),
    );
    if (settings.name === 'Alex Rivera' || resume?.name === 'Alex Rivera')
      problems.push('The example name, Alex Rivera, is still in your files.');
  }
  return { settings, about, resume, problems };
}

/** Your settings as they are now, for work that has been running a while. If the file can't be read, say because you're halfway through editing it, the ones in use stay. */
export function settingsNow(inUse: Settings): Settings {
  const { settings, problems } = loadProfile();
  return problems.length ? inUse : settings;
}

/** The profile, or an error that lists what to fix. Every AI feature starts here. */
export function requireProfile(): Profile & { resume: Resume } {
  const p = loadProfile();
  if (p.problems.length || !p.resume) throw new Error(`Finish setup first: ${p.problems.join(' ')}`);
  return p as Profile & { resume: Resume };
}
