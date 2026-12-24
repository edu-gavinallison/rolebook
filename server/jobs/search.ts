// The weekly search:
//   1. One call splits the search into angles (an industry or type of employer), each with a few web queries.
//   2. One helper per angle runs at the same time. Helpers can search the web but can't open pages, and they see
//      only what you're looking for: no name, no résumé.
//   3. Code merges the rows and drops duplicates, re-posting sites, links to a list of jobs, and roles on the board.
//   4. Code opens each posting to see whether it's still up, and drops the closed ones.
//   5. One call ranks what's left against your about.md and says why each fits.
import { ask } from '../ai/claude.ts';
import { bullets, fillPrompt, targetsText, untrusted } from '../ai/prompts.ts';
import { config } from '../config.ts';
import { all, kv, log } from '../db.ts';
import { requireProfile, type Settings } from '../settings.ts';
import { detectBoard } from './boards.ts';
import { addCompany } from './companies.ts';
import { dedupe, isReposter, sameJob, text, toJobRow, type JobRow } from './format.ts';
import { checkPosting, inParallel, isJobList } from './livecheck.ts';
import { addJobs, type Job } from './tracker.ts';

interface Angle {
  name: string;
  brief: string;
  queries: string[];
}

/** One plain angle per role, used when the planning answer can't be read. */
const fallbackAngles = (s: Settings): Angle[] =>
  s.search.roles.map((r) => ({ name: r, brief: `Openings for ${r}`, queries: s.search.locations.slice(0, 3).map((l) => `${r} ${s.search.level} ${l} careers`) }));

export async function runSearch(progress: (step: string) => void = () => {}) {
  const { settings, about } = requireProfile();
  const { search, models, maxCostPerCallUsd: maxCostUsd } = settings;
  const targets = targetsText(settings);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: settings.timezone });

  progress('Planning the search');
  const recent = kv.get<string[]>('recent_queries', []);
  const plan = await ask<{ angles?: Angle[] }>({
    kind: 'plan', model: models.plan, maxCostUsd, about: { settings },
    prompt: fillPrompt('search-plan', { targets, today, helpers: String(search.helpers), recentQueries: bullets(recent.slice(-24)) }),
  });
  let angles = (Array.isArray(plan.angles) ? plan.angles : [])
    .map((a) => ({ name: text(a?.name) ?? '', brief: text(a?.brief) ?? '', queries: (Array.isArray(a?.queries) ? a.queries : []).map((q) => text(q)).filter((q): q is string => Boolean(q)) }))
    .filter((a) => a.name && a.queries.length);
  if (!angles.length) angles = fallbackAngles(settings);
  angles = angles.slice(0, search.helpers);

  progress(`${angles.length} helpers searching`);
  const problems: string[] = [];
  const answers = await inParallel(angles, search.helpers, (angle) =>
    ask<{ rows?: unknown[] }>({
      kind: 'search', model: models.search, maxCostUsd, webSearch: true, maxTurns: search.searchesPerHelper + 3, timeoutMs: 8 * 60_000, about: { settings, angle },
      prompt: fillPrompt('search-helper', { targets, today, angle: `${angle.name}: ${angle.brief}`, queries: bullets(angle.queries), maxSearches: String(search.searchesPerHelper), maxAgeDays: String(search.maxAgeDays) }),
    }).catch((e: Error) => {
      problems.push(e.message);
      return { rows: [] };
    }),
  );
  if (problems.length === angles.length) throw new Error(`None of the search helpers finished. ${problems[0]}`);
  kv.set('recent_queries', [...recent, ...angles.flatMap((a) => a.queries)].slice(-60));

  const rows = answers.flatMap((a) => (Array.isArray(a.rows) ? a.rows : [])).map((r) => toJobRow(r)).filter((r): r is JobRow => r !== null);
  const board = all<Job>('SELECT company, title, url, location FROM jobs');
  const oldest = new Date(Date.now() - search.maxAgeDays * 86_400_000).toISOString().slice(0, 10);
  const fresh = dedupe(rows).filter((r) => !isReposter(r.url) && !isJobList(r.url) && !(r.posted_at && r.posted_at < oldest) && !board.some((b) => sameJob(b, r)));

  progress(`Checking ${fresh.length} postings are still open`);
  const checked = await inParallel(fresh, 4, async (r) => {
    const verdict = await checkPosting(r.url, r.title, settings.sources);
    // The employer's own title beats the one a helper read in a search result.
    return { row: { ...r, title: text(verdict.title, 200) ?? r.title }, verdict };
  });
  const open = checked.filter((c) => c.verdict.status !== 'closed');

  let added = 0;
  if (open.length) {
    progress(`Ranking ${open.length} roles`);
    const list = open.map(({ row, verdict }, i) => `${i}. ${row.title} at ${row.company} | ${row.location ?? 'place unknown'} | ${row.salary ?? 'pay unknown'} | posted ${row.posted_at ?? 'unknown'} | ${verdict.status === 'live' ? `open. ${verdict.text?.replace(/\s+/g, ' ').slice(0, 500) ?? ''}` : 'could not check'}`).join('\n');
    const ranked = await ask<{ keep?: { i: number; rank: number; fit: string }[] }>({
      kind: 'rank', model: models.rank, maxCostUsd, timeoutMs: 6 * 60_000, about: { rows: open.map((o) => o.row) },
      prompt: fillPrompt('search-rank', { about, targets, candidates: untrusted(list, 60_000) }),
    });
    const keep = (Array.isArray(ranked.keep) ? ranked.keep : []).filter((k, n, xs) => open[k?.i] && xs.findIndex((x) => x.i === k.i) === n).sort((a, b) => Number(a.rank) - Number(b.rank));
    const { ids } = addJobs(
      keep.map((k, n) => {
        const { row, verdict } = open[k.i];
        return { ...row, rank: n + 1, fit: text(k.fit, 500), posting_text: verdict.text ?? null, live_status: verdict.status, live_note: verdict.reason };
      }),
      'search',
    );
    added = ids.length;
    // Employers with a job list we can read join the daily check, so the next opening there is found for free.
    for (const k of keep) if (!config.demo && detectBoard(open[k.i].row.url)) addCompany(open[k.i].row.company, open[k.i].row.url);
  }
  const closed = checked.length - open.length;
  log('search', `Searched ${angles.length} angles: ${rows.length} postings found, ${rows.length - fresh.length} skipped (repeats, lists, or too old), ${closed} already closed, ${added} added to your board${problems.length ? `. ${problems.length} helper${problems.length === 1 ? '' : 's'} didn't finish` : ''}`, problems.length ? 'warn' : 'info');
  return { found: rows.length, closed, added };
}
