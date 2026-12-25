// The weekly search:
//   1. One call splits the search into angles (an industry or type of employer), each with a few web queries.
//   2. One helper per angle runs at the same time. Helpers can search the web but can't open pages, and they see
//      only what you're looking for: no name, no résumé.
//   3. Code merges the rows and drops duplicates, re-posting sites, links to a list of jobs, and roles on the board.
//   4. Code opens each posting to see whether it's still up, and drops the closed ones.
//   5. Code drops roles at the wrong level, and the ranking step (rank.ts) scores the rest and says why each fits.
import { ask } from '../ai/claude.ts';
import { bullets, fillPrompt, targetsText } from '../ai/prompts.ts';
import { config } from '../config.ts';
import { all, kv, log } from '../db.ts';
import { requireProfile, settingsNow, type Settings } from '../settings.ts';
import { canSpend } from '../spending.ts';
import { detectBoard } from './boards.ts';
import { addCompany } from './companies.ts';
import { dedupe, isReposter, sameJob, text, toJobRow, type JobRow } from './format.ts';
import { checkPosting, inParallel, isJobList } from './livecheck.ts';
import { levelProblem } from './fit.ts';
import { rankNew } from './rank.ts';
import { addJobs, jobById, skip, wasSkipped, type Job } from './tracker.ts';

interface Angle {
  name: string;
  brief: string;
  queries: string[];
}

/** One plain angle per role, used when the planning answer can't be read. */
const fallbackAngles = (s: Settings): Angle[] =>
  s.search.roles.map((r) => ({
    name: r,
    brief: `Openings for ${r}`,
    queries: s.search.locations.slice(0, 3).map((l) => `${r} ${s.search.level} ${l} careers`),
  }));

/** `byItself` is true for the weekly search, which keeps to the daily limit. One you start yourself isn't held back. */
export async function runSearch(progress: (step: string) => void = () => {}, byItself = false) {
  const { settings, about } = requireProfile();
  /** Read again before each step, so switching the weekly search off counts from the next step on. */
  const goOn = () => {
    const now = settingsNow(settings);
    return !byItself || (now.search.weekly.enabled && canSpend(now));
  };
  if (!goOn()) {
    log(
      'search',
      `Skipped this week's web search: AI use reached your $${settings.autopilot.maxCostPerDayUsd} daily limit. You can start one with "Search the web"`,
      'warn',
    );
    return { found: 0, closed: 0, added: 0 };
  }
  const { search, models, maxCostPerCallUsd: maxCostUsd } = settings;
  const targets = targetsText(settings);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: settings.timezone });

  progress('Planning the search');
  const recent = kv.get<string[]>('recent_queries', []);
  const plan = await ask<{ angles?: Angle[] }>({
    kind: 'plan',
    model: models.plan,
    maxCostUsd,
    about: { settings },
    prompt: fillPrompt('search-plan', {
      targets,
      today,
      helpers: String(search.helpers),
      recentQueries: bullets(recent.slice(-24)),
    }),
  });
  let angles = (Array.isArray(plan.angles) ? plan.angles : [])
    .map((a) => ({
      name: text(a?.name) ?? '',
      brief: text(a?.brief) ?? '',
      queries: (Array.isArray(a?.queries) ? a.queries : []).map((q) => text(q)).filter((q): q is string => Boolean(q)),
    }))
    .filter((a) => a.name && a.queries.length);
  if (!angles.length) angles = fallbackAngles(settings);
  angles = angles.slice(0, search.helpers);
  if (!goOn()) return { found: 0, closed: 0, added: 0 };

  progress(`${angles.length} helpers searching`);
  const problems: string[] = [];
  const answers = await inParallel(angles, search.helpers, (angle) =>
    ask<{ rows?: unknown[] }>({
      kind: 'search',
      model: models.search,
      maxCostUsd,
      webSearch: true,
      maxTurns: search.searchesPerHelper + 3,
      timeoutMs: 8 * 60_000,
      about: { settings, angle },
      prompt: fillPrompt('search-helper', {
        targets,
        today,
        angle: `${angle.name}: ${angle.brief}`,
        queries: bullets(angle.queries),
        maxSearches: String(search.searchesPerHelper),
        maxAgeDays: String(search.maxAgeDays),
      }),
    }).catch((e: Error) => {
      problems.push(e.message);
      return { rows: [] };
    }),
  );
  if (problems.length === angles.length) throw new Error(`None of the search helpers finished. ${problems[0]}`);
  kv.set('recent_queries', [...recent, ...angles.flatMap((a) => a.queries)].slice(-60));

  const rows = answers
    .flatMap((a) => (Array.isArray(a.rows) ? a.rows : []))
    .map((r) => toJobRow(r))
    .filter((r): r is JobRow => r !== null);
  const board = all<Job>('SELECT company, title, url, location FROM jobs');
  const oldest = new Date(Date.now() - search.maxAgeDays * 86_400_000).toISOString().slice(0, 10);
  const fresh = dedupe(rows).filter(
    (r) =>
      !isReposter(r.url) &&
      !isJobList(r.url) &&
      !wasSkipped(r.url) &&
      !(r.posted_at && r.posted_at < oldest) &&
      !board.some((b) => sameJob(b, r)),
  );

  progress(`Checking ${fresh.length} postings are still open`);
  const checked = await inParallel(fresh, 4, async (r) => {
    const verdict = await checkPosting(r.url, r.title, settings.sources);
    // The employer's own title beats the one a helper read in a search result.
    return { row: { ...r, title: text(verdict.title, 200) ?? r.title }, verdict };
  });
  const open = checked.filter((c) => c.verdict.status !== 'closed');
  const suited = open.filter(({ row, verdict }) => {
    const problem = levelProblem(row.title, verdict.text ?? null, settings.filter, search.roles);
    if (problem) skip(row, problem, 'level');
    return !problem;
  });
  const { ids } = addJobs(
    suited.map(({ row, verdict }) => ({
      ...row,
      posting_text: verdict.text ?? null,
      live_status: verdict.status,
      live_note: verdict.reason,
    })),
    'search',
  );
  await rankNew(settings, about, progress, goOn);
  const kept = ids.filter((id) => jobById(id));
  // Employers with a job list we can read join the daily check, so the next opening there is found for free.
  if (!config.demo)
    for (const id of kept) if (detectBoard(jobById(id)!.url)) addCompany(jobById(id)!.company, jobById(id)!.url);
  const added = kept.length;
  const closed = checked.length - open.length;
  log(
    'search',
    `Searched ${angles.length} angles: ${rows.length} postings found, ${rows.length - fresh.length} skipped (repeats, lists, too old, or seen before), ${closed} already closed, ${open.length - added} not a fit, ${added} added to your board${problems.length ? `. ${problems.length} helper${problems.length === 1 ? '' : 's'} didn't finish` : ''}`,
    problems.length ? 'warn' : 'info',
  );
  return { found: rows.length, closed, added };
}
