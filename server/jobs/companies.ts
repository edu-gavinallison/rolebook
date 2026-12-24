// The company list and its daily check. Reading a public job board is plain code, so this costs no AI usage.
//
// Companies that never post anything relevant are read less often: daily while a match was seen in the last 30 days,
// weekly up to 90, then monthly. A new match brings a company straight back to daily.
import { all, get, run, log } from '../db.ts';
import type { Settings } from '../settings.ts';
import { detectBoard, readBoard, type GetJson, type System } from './boards.ts';
import { plainText, webUrl } from './format.ts';
import { inParallel } from './livecheck.ts';
import { addJobs, type NewJob } from './tracker.ts';

const DAY = 86_400_000;

export interface Company {
  id: number;
  name: string;
  careers_url: string | null;
  system: System | null;
  board: string | null;
  last_match_at: string | null;
  last_checked_at: string | null;
  last_result: string | null;
  created_at: string;
}

/** SQLite's "2027-01-31 08:00:00" is UTC without saying so. */
const time = (s: string) => new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`).getTime();

/** Days between checks for a company. */
export function checkEvery(c: Pick<Company, 'last_match_at' | 'created_at'>, now = new Date()): 1 | 7 | 30 {
  const quiet = (now.getTime() - time(c.last_match_at ?? c.created_at)) / DAY;
  return quiet > 90 ? 30 : quiet > 30 ? 7 : 1;
}

/** An hour's slack, so a check at the same time each day never slips to the next one. */
export const isDue = (c: Pick<Company, 'last_match_at' | 'created_at' | 'last_checked_at'>, now = new Date()) =>
  !c.last_checked_at || now.getTime() - time(c.last_checked_at) >= checkEvery(c, now) * DAY - 3_600_000;

export function listCompanies(sources: Settings['sources']) {
  return all<Company>('SELECT * FROM companies ORDER BY open_matching DESC, name COLLATE NOCASE').map((c) => ({ ...c, every: checkEvery(c), readable: Boolean(c.board && c.system && sources[c.system]) }));
}

/**
 * Add a company, or fill in its board when a better link turns up. With `replace`, a different link takes the place of the
 * saved one: that's for links a person typed, which may correct an earlier mistake.
 */
export function addCompany(name: string, link: string | null, replace = false): 'added' | 'updated' | 'known' {
  const key = plainText(name);
  if (!key) throw new Error('Type the company name.');
  const url = webUrl(link);
  if (link && !url) throw new Error('The careers link must start with http:// or https://.');
  const board = detectBoard(url);
  const known = get<Company>('SELECT * FROM companies WHERE key = ?', key);
  if (!known) {
    run('INSERT INTO companies(name, key, careers_url, system, board) VALUES(?, ?, ?, ?, ?)', name.trim().slice(0, 120), key, url, board?.system ?? null, board?.board ?? null);
    return 'added';
  }
  if (!(replace && url && url !== known.careers_url) && !(board && !known.board)) return 'known';
  run('UPDATE companies SET careers_url = ?, system = ?, board = ?, last_checked_at = NULL, last_result = NULL WHERE id = ?', url, board?.system ?? null, board?.board ?? null, known.id);
  return 'updated';
}
export const deleteCompany = (id: number) => void run('DELETE FROM companies WHERE id = ?', id);

/** Does a title and place pass the "filter" in settings.jsonc? Whole words only, so "ma" doesn't match "Panama". */
export function matches(job: { title: string; location: string | null }, f: Settings['filter']): boolean {
  const has = (text: string, phrases: string[]) => phrases.some((p) => plainText(p) && ` ${plainText(text)} `.includes(` ${plainText(p)} `));
  return (
    (!f.titleHasAny.length || has(job.title, f.titleHasAny)) &&
    (!f.levelHasAny.length || has(job.title, f.levelHasAny)) &&
    !has(job.title, f.titleHasNone) &&
    (!f.locationHasAny.length || !job.location || has(job.location, f.locationHasAny))
  );
}

/** Read every company that is due and put new matching roles on the board. */
export async function checkCompanies(settings: Settings, opts: { everyone?: boolean; get?: GetJson; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  for (const c of settings.companies) addCompany(c.name, c.careersUrl, true);
  const { filter, sources } = settings;
  if (!filter.titleHasAny.length) throw new Error('Add words to "filter.titleHasAny" in settings.jsonc first. Without them, every opening at every company would land on your board.');
  const readable = all<Company>('SELECT * FROM companies WHERE board IS NOT NULL').filter((c) => c.system && sources[c.system]);
  const due = opts.everyone ? readable : readable.filter((c) => isDue(c, now));
  const found: NewJob[] = [];
  let failed = 0;
  await inParallel(due, 3, async (c) => {
    try {
      const openings = await readBoard(c.system!, c.board!, opts.get);
      const hits = openings.filter((o) => matches({ title: o.title, location: o.remote ? `${o.location ?? ''} remote` : o.location }, filter));
      run('UPDATE companies SET last_checked_at = ?, last_match_at = CASE WHEN ? > 0 THEN ? ELSE last_match_at END, open_total = ?, open_matching = ?, last_result = ? WHERE id = ?',
        now.toISOString(), hits.length, now.toISOString(), openings.length, hits.length, `${openings.length} open, ${hits.length} match${hits.length === 1 ? '' : 'es'}`, c.id);
      for (const h of hits) found.push({ company: c.name, title: h.title, url: h.url, location: h.location, work_mode: h.remote ? 'remote' : null, salary: null, posted_at: h.posted_at, live_status: 'live', live_note: 'Open on the company job board' });
    } catch (e) {
      failed++;
      run('UPDATE companies SET last_checked_at = ?, last_result = ? WHERE id = ?', now.toISOString(), `Couldn't read it: ${(e as Error).message}`.slice(0, 200), c.id);
    }
  });
  const added = addJobs(found, 'company-check').ids.length;
  if (due.length) log('search', `Read ${due.length - failed} company job board${due.length - failed === 1 ? '' : 's'}${failed ? `, ${failed} couldn't be read` : ''}: ${added} new role${added === 1 ? '' : 's'}`, failed ? 'warn' : 'info');
  return { read: due.length - failed, failed, added };
}
