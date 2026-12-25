// The company list and its daily check. Reading a public job board is plain code, so this costs no AI usage.
//
// Companies that never post anything relevant are read less often: daily while a match was seen in the last 30 days,
// weekly up to 90, then monthly. A new match brings a company straight back to daily.
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../config.ts';
import { all, db, get, kv, run, log } from '../db.ts';
import type { Settings } from '../settings.ts';
import {
  BadAnswer,
  detectBoard,
  getJson,
  NoSuchBoard,
  PACE,
  readBoard,
  SlowDown,
  type GetJson,
  type System,
} from './boards.ts';
import { levelProblem, matches } from './fit.ts';
import { plainText, plainUrl, webUrl } from './format.ts';
import { htmlToText, inParallel } from './livecheck.ts';
import { addJobs, skip, type Job, type NewJob } from './tracker.ts';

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
  return all<Company>('SELECT * FROM companies WHERE hidden = 0 ORDER BY open_matching DESC, name COLLATE NOCASE').map(
    (c) => ({ ...c, every: checkEvery(c), readable: Boolean(c.board && c.system && sources[c.system]) }),
  );
}

/**
 * Add a company, or fill in its board when a better link turns up. With `replace`, a different link takes the place of the
 * saved one: that's for links a person typed, which may correct an earlier mistake. A company you removed stays removed
 * until you add it again yourself (`unhide`).
 */
export function addCompany(
  name: string,
  link: string | null,
  replace = false,
  unhide = false,
): 'added' | 'updated' | 'known' {
  const key = plainText(name);
  if (!key) throw new Error('Type the company name.');
  const url = webUrl(link);
  if (link && !url) throw new Error('The careers link must start with http:// or https://.');
  const board = detectBoard(url);
  const known = get<Company>('SELECT * FROM companies WHERE key = ?', key);
  if (!known) {
    run(
      'INSERT INTO companies(name, key, careers_url, system, board) VALUES(?, ?, ?, ?, ?)',
      name.trim().slice(0, 120),
      key,
      url,
      board?.system ?? null,
      board?.board ?? null,
    );
    return 'added';
  }
  if (unhide && get('SELECT 1 FROM companies WHERE id = ? AND hidden = 1', known.id)) {
    run(
      'UPDATE companies SET hidden = 0, careers_url = ?, system = ?, board = ?, last_checked_at = NULL WHERE id = ?',
      url,
      board?.system ?? null,
      board?.board ?? null,
      known.id,
    );
    return 'added';
  }
  if (!(replace && url && url !== known.careers_url) && !(board && !known.board)) return 'known';
  run(
    'UPDATE companies SET careers_url = ?, system = ?, board = ?, last_checked_at = NULL, last_result = NULL WHERE id = ?',
    url,
    board?.system ?? null,
    board?.board ?? null,
    known.id,
  );
  return 'updated';
}
export const deleteCompany = (id: number) => void run('UPDATE companies SET hidden = 1 WHERE id = ?', id);

const BOARD_LINKS: Record<string, string> = {
  greenhouse: 'https://job-boards.greenhouse.io/',
  lever: 'https://jobs.lever.co/',
  ashby: 'https://jobs.ashbyhq.com/',
};

/** Employers across many fields whose public job list was checked when companies.json was made: [name, system, board]. */
export const starterList = (): [string, System, string][] =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'companies.json'), 'utf8')).companies;

/** Add the starter list once, and again when an update to Rolebook brings a longer one. Your own changes win. */
export function addStarterCompanies() {
  const list = starterList();
  const version = `${list.length}:${list.at(-1)?.[2]}`;
  if (config.demo || kv.get('starter_list', '') === version) return;
  db.exec('BEGIN');
  try {
    for (const [name, system, board] of list) addCompany(name, `${BOARD_LINKS[system]}${board}`);
    kv.set('starter_list', version);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** The text of one posting, for boards whose list leaves it out. */
async function postingText(api: string | undefined, get: GetJson): Promise<string | null> {
  if (!api) return null;
  const { status, json } = await get(api).catch(() => ({ status: 0, json: null }));
  if (status === 429) throw new SlowDown();
  return json?.content ? htmlToText(htmlToText(String(json.content))).slice(0, 60_000) : null;
}

/** New openings taken from one company in one run, newest first, so a giant employer can't fill the board. */
const MOST_EACH = 15;

/** "Check companies" reads every list again, except ones read this recently: they won't have changed much. */
const JUST_READ = 6 * 3_600_000;

/** After this many lists in a row that couldn't be reached, the connection is the problem, not the lists. */
const MOST_UNREACHED = 5;
/** After this many errors in a row, before a single list could be read, the provider has a problem. */
const MOST_ERRORS = 20;
const UNREAD = "Couldn't read it: ";

/**
 * What you're looking for decides what counts as "nothing new here". When it changes, every list is read again, and
 * openings left out under the old answers get another look.
 */
function noticeChanges({ search, filter }: Settings) {
  const { roles, level, locations, industries, avoid, notes } = search;
  const wanted = JSON.stringify([{ roles, level, locations, industries, avoid, notes }, filter]);
  const before = kv.get<string | null>('company_check_for', null);
  if (before === wanted) return;
  kv.set('company_check_for', wanted);
  if (before === null) return;
  run('UPDATE companies SET last_checked_at = NULL');
  run(`DELETE FROM skipped WHERE kind IN ('level', 'rank')`);
}

/** Read every company that is due and put new roles that fit on the board. */
export async function checkCompanies(
  settings: Settings,
  opts: { everyone?: boolean; get?: GetJson; now?: Date; progress?: (step: string) => void } = {},
) {
  const now = opts.now ?? new Date();
  const get = opts.get ?? getJson;
  const { sources, search, filter } = settings;
  for (const c of settings.companies) addCompany(c.name, c.careersUrl, true);
  if (settings.companyCheck.starterList) addStarterCompanies();
  if (!filter.titleHasAny.length && !search.roles.length)
    throw new Error(
      'Add job titles to "search.roles" in settings.jsonc first. Without them, every opening at every company would land on your board.',
    );

  noticeChanges(settings);
  const readable = all<Company>(
    // Lists that failed last time go last, so a few broken ones can't keep the others from being read.
    'SELECT * FROM companies WHERE board IS NOT NULL AND hidden = 0 ORDER BY COALESCE(last_result LIKE ?, 0), last_checked_at',
    `${UNREAD}%`,
  ).filter((c) => c.system && sources[c.system]);
  const due = opts.everyone
    ? readable.filter((c) => !c.last_checked_at || now.getTime() - time(c.last_checked_at) > JUST_READ)
    : readable.filter((c) => isDue(c, now));
  const oldest = new Date(now.getTime() - search.maxAgeDays * DAY).toISOString().slice(0, 10);
  const seen = new Set([
    ...all<{ url: string }>('SELECT url FROM skipped').map((r) => r.url),
    ...all<{ url: string }>(`SELECT url FROM jobs WHERE url IS NOT NULL AND stage != 'closed'`).map((r) =>
      plainUrl(r.url),
    ),
  ]);
  let openings = 0;
  let added = 0;
  let tooSenior = 0;
  let failed = 0;
  /** Lists that gave no answer at all. */
  let silent = 0;
  let done = 0;

  /** Saved company by company, so closing Rolebook halfway loses nothing. */
  const readOne = async (c: Company, pause: () => Promise<void>) => {
    const list = await readBoard(c.system!, c.board!, get);
    const hits = list.filter((o) => matches(o, settings));
    const fresh = hits
      .filter((h) => !seen.has(plainUrl(h.url)) && !(h.posted_at && h.posted_at < oldest))
      .sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''))
      .slice(0, MOST_EACH);
    const fits: NewJob[] = [];
    const texts = new Set<string>();
    for (const o of fresh) {
      let text = o.text;
      if (!text) {
        await pause();
        text = await postingText(o.textApi, get);
      }
      // Titles can hide the level, so the posting has the last word.
      // Some employers post one remote job under dozens of cities. Once is enough.
      const repeat = o.remote && text && texts.has(text);
      if (text) texts.add(text);
      const problem = repeat
        ? 'The same job is posted under another city'
        : levelProblem(o.title, text, filter, search.roles);
      if (problem) {
        if (!repeat) tooSenior++;
        skip({ ...o, company: c.name }, problem, repeat ? 'repeat' : 'level');
      } else
        fits.push({
          company: c.name,
          title: o.title,
          url: o.url,
          location: o.location,
          work_mode: o.remote ? 'remote' : null,
          salary: null,
          posted_at: o.posted_at,
          posting_text: text,
          live_status: 'live',
          live_note: 'Open on the company job board',
        });
    }
    updateSaved(c, new Set(list.map((o) => plainUrl(o.url))));
    if (fits.length) added += addJobs(fits, 'company-check').ids.length;
    openings += list.length;
    run(
      'UPDATE companies SET last_checked_at = ?, last_match_at = CASE WHEN ? > 0 THEN ? ELSE last_match_at END, open_total = ?, open_matching = ?, last_result = ? WHERE id = ?',
      now.toISOString(),
      hits.length,
      now.toISOString(),
      list.length,
      hits.length,
      `${list.length} open, ${hits.length} match${hits.length === 1 ? '' : 'es'}`,
      c.id,
    );
  };

  // Each provider has its own queue, read gently. One that asks for fewer requests is left alone for the rest of the run,
  // and the lists it still had waiting come first next time.
  const stopped = new Set<System>();
  const unreached: Partial<Record<System, number>> = {};
  /** Errors in a row from a provider that hasn't answered properly yet. Null once it has. */
  const errors: Partial<Record<System, number | null>> = {};
  const troubled = new Set<System>();
  let offline = false;
  await Promise.all(
    (Object.keys(PACE) as System[]).map((system) => {
      const pause = () => new Promise<void>((r) => (opts.get ? r() : setTimeout(r, PACE[system].pauseMs)));
      return inParallel(
        due.filter((c) => c.system === system),
        PACE[system].width,
        async (c) => {
          if (stopped.has(system)) return;
          try {
            await readOne(c, pause);
            unreached[system] = 0;
            errors[system] = null;
          } catch (e) {
            if (e instanceof SlowDown) return void stopped.add(system);
            failed++;
            // Only an answer counts as a check. One that couldn't be reached is still due, and is tried next time.
            run(
              'UPDATE companies SET last_checked_at = COALESCE(?, last_checked_at), last_result = ? WHERE id = ?',
              e instanceof NoSuchBoard ? now.toISOString() : null,
              `${UNREAD}${(e as Error).message}`.slice(0, 200),
              c.id,
            );
            const answered = e instanceof NoSuchBoard || e instanceof BadAnswer;
            if (!answered) silent++;
            unreached[system] = answered ? 0 : (unreached[system] ?? 0) + 1;
            if (e instanceof BadAnswer && errors[system] !== null) errors[system] = (errors[system] ?? 0) + 1;
            if ((errors[system] ?? 0) >= MOST_ERRORS) {
              troubled.add(system);
              stopped.add(system);
            }
            if (unreached[system]! >= MOST_UNREACHED) {
              offline = true;
              stopped.add(system);
            }
          }
          if (++done % 10 === 0)
            opts.progress?.(
              `Read ${done.toLocaleString('en-US')} of ${due.length.toLocaleString('en-US')} job lists, ${added} new role${added === 1 ? '' : 's'} so far`,
            );
          await pause();
        },
      );
    }),
  );

  const reached = done - failed;
  const waiting = due.length - done;
  if (offline)
    log(
      'search',
      "Couldn't reach the company job boards. Check your internet connection. They'll be tried again",
      'warn',
    );
  else if (troubled.size)
    log(
      'search',
      `${[...troubled].map((s) => s[0].toUpperCase() + s.slice(1)).join(' and ')} only gave errors, so the rest of its job lists will be read next time`,
      'warn',
    );
  else if (stopped.size)
    log(
      'search',
      `${[...stopped].map((s) => s[0].toUpperCase() + s.slice(1)).join(' and ')} asked Rolebook to slow down, so ${waiting ? `${waiting} job list${waiting === 1 ? '' : 's'} will be read` : 'the rest will be read'} next time`,
      'warn',
    );
  if (due.length)
    log(
      'search',
      `Read ${openings.toLocaleString('en-US')} openings at ${reached} compan${reached === 1 ? 'y' : 'ies'}${failed ? ` (${failed} couldn't be read)` : ''}: ${added} new role${added === 1 ? '' : 's'} for you${tooSenior ? `, ${tooSenior} needed more experience` : ''}`,
      failed > due.length / 4 ? 'warn' : 'info',
    );
  else if (opts.everyone && readable.length)
    log('search', 'Every company job list was read in the last 6 hours, so there is nothing new to read yet');
  return { read: reached, failed, added, offline: offline || (silent > 0 && silent === done) };
}

/** The list just read says which saved roles are still open, so they don't need checking one by one. */
function updateSaved(c: Company, open: Set<string>) {
  for (const j of all<Job>(
    `SELECT * FROM jobs WHERE stage IN ('new', 'to_apply') AND url IS NOT NULL AND company = ?`,
    c.name,
  )) {
    const b = detectBoard(j.url);
    // A job shown on the employer's own site doesn't say which board it's from, so only its presence means something.
    const there = open.has(plainUrl(j.url));
    if (!there && (b?.system !== c.system || b?.board !== c.board)) continue;
    const status = there ? 'live' : 'closed';
    run(
      `UPDATE jobs SET live_status = ?, live_note = ?, live_checked_at = datetime('now'), stage = CASE WHEN ? = 'closed' AND stage = 'new' THEN 'closed' ELSE stage END WHERE id = ?`,
      status,
      status === 'live' ? 'Open on the company job board' : 'No longer on the company job board',
      status,
      j.id,
    );
  }
}
