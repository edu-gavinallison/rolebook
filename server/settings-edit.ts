// Changes single values inside settings.jsonc and leaves the rest of the text as it is, notes included.
import { isDeepStrictEqual } from 'node:util';
import {
  DEFAULTS,
  exampleFile,
  fileStatus,
  parseSettings,
  PERSONAL,
  readProfileFile,
  realLeftovers,
  stripComments,
  valueAt,
  writeProfileFile,
} from './settings.ts';

interface Spot {
  start: number;
  end: number;
  group: boolean;
}

/** Where each value is in the text, by its path, such as "search.roles". */
function findValues(text: string): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  let i = 0;
  const skip = () => {
    const gap = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
    gap.lastIndex = i;
    gap.exec(text);
    i = gap.lastIndex;
  };
  const string = () => {
    const quoted = /"(?:\\.|[^"\\])*"/y;
    quoted.lastIndex = i;
    const found = quoted.exec(text)?.[0];
    if (!found) throw new Error('settings.jsonc can\'t be read. Fix it under "Edit the whole file" first.');
    i = quoted.lastIndex;
    return JSON.parse(found) as string;
  };
  const value = (path: string) => {
    skip();
    const start = i;
    const group = text[i] === '{';
    if (group || text[i] === '[') {
      const close = group ? '}' : ']';
      for (i++, skip(); i < text.length && text[i] !== close; skip()) {
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (!group) {
          value(`${path}[]`);
          continue;
        }
        const key = string();
        skip();
        i++; // the colon
        value(path ? `${path}.${key}` : key);
      }
      i++;
    } else if (text[i] === '"') string();
    else {
      const word = /[^\s,}\]/]+/y;
      word.lastIndex = i;
      word.exec(text);
      i = Math.max(word.lastIndex, i + 1);
    }
    spots.set(path, { start, end: i, group });
  };
  value('');
  return spots;
}

const written = (v: unknown) =>
  Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(', ')}]` : JSON.stringify(v);
const isGroup = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The same text with some values changed. Throws, in plain words, when a value isn't allowed. */
export function changeSettings(text: string, changes: Record<string, unknown>): string {
  let out = text;
  const expected = JSON.parse(stripComments(text));
  for (const [path, value] of Object.entries(changes)) {
    const known = path.split('.').every((k, i, all) => {
      const group = i ? valueAt(DEFAULTS, all.slice(0, i).join('.')) : DEFAULTS;
      return isGroup(group) && Object.hasOwn(group as object, k);
    });
    if (!known || isGroup(valueAt(DEFAULTS, path)) || path === 'companies')
      throw new Error(`"${path}" can't be changed here.`);
    const keys = path.split('.');
    keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), expected)[keys.at(-1)!] = value;
    const spots = findValues(out);
    const spot = spots.get(path);
    if (spot) {
      out = out.slice(0, spot.start) + written(value) + out.slice(spot.end);
      continue;
    }
    // Not in the file yet: add it at the top of the closest group that is.
    let have = keys.length - 1;
    while (have > 0 && !spots.get(keys.slice(0, have).join('.'))?.group) have--;
    const group = spots.get(keys.slice(0, have).join('.'))!;
    const missing = keys.slice(have);
    const nested = missing.slice(1).reduceRight((inner, k) => `{ ${JSON.stringify(k)}: ${inner} }`, written(value));
    out = `${out.slice(0, group.start + 1)}\n${'  '.repeat(have + 1)}${JSON.stringify(missing[0])}: ${nested},${out.slice(group.start + 1)}`;
  }
  const { problems } = parseSettings(out);
  if (problems.length) throw new Error(problems.map((p) => p.replace(/^settings\.jsonc: /, '')).join(' '));
  if (!isDeepStrictEqual(JSON.parse(stripComments(out)), expected))
    throw new Error('That change couldn\'t be made safely, so nothing was saved. Use "Edit the whole file" instead.');
  return out;
}

const emptyLike = (v: unknown) => (Array.isArray(v) ? [] : '');
/** Settings still holding the example person's details. The form shows these empty, with the example as a hint. */
function leftovers(text: string): string[] {
  if (fileStatus('settings') === 'yours' && valueAt(parseSettings(text).settings, 'name') !== 'Alex Rivera') {
    const [mine, theirs] = [parseSettings(text).settings, parseSettings(exampleFile('settings')).settings];
    const same = Object.keys(PERSONAL).filter(
      (k) => isDeepStrictEqual(valueAt(mine, k), valueAt(theirs, k)) && String(valueAt(mine, k)),
    );
    return realLeftovers(same);
  }
  return ['name', ...Object.keys(PERSONAL)];
}
const currentText = () =>
  fileStatus('settings') === 'missing' ? exampleFile('settings') : readProfileFile('settings')!;

/** What the Settings form shows. */
export function settingsForm(demo: boolean) {
  const text = currentText();
  const { settings, problems } = parseSettings(text);
  const blank = demo ? [] : leftovers(text);
  const values = structuredClone(settings) as any;
  for (const key of blank) {
    const keys = key.split('.');
    keys.slice(0, -1).reduce((o, k) => o[k], values)[keys.at(-1)!] = emptyLike(valueAt(settings, key));
  }
  return { values, problems, example: parseSettings(exampleFile('settings')).settings };
}

/** Save what was changed in the form. Example details that the form showed as empty are cleared too. */
export function saveSettingsForm(changes: Record<string, unknown>, demo: boolean) {
  const text = currentText();
  const cleared = demo ? {} : Object.fromEntries(leftovers(text).map((k) => [k, emptyLike(valueAt(DEFAULTS, k))]));
  writeProfileFile('settings', changeSettings(text, { ...cleared, ...changes }));
}
