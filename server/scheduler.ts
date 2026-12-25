// The daily company check and the weekly search. They run while Rolebook is running; if the computer was asleep or
// off at the set time, they run when it's next on.
import { aiProblem } from './ai/claude.ts';
import { runAutopilot } from './autopilot.ts';
import { config } from './config.ts';
import { kv } from './db.ts';
import { demoBoards } from './demo-data.ts';
import { checkCompanies } from './jobs/companies.ts';
import { recheckOpenRoles } from './jobs/livecheck.ts';
import { runSearch } from './jobs/search.ts';
import { loadProfile, type Settings } from './settings.ts';
import { startWork } from './work.ts';

/** The date of the latest scheduled time that has passed, as YYYY-MM-DD in the person's time zone. */
export function lastDue(time: string, day: string | null, timeZone: string, now = new Date()): string {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  // Noon UTC on the local date, so stepping back by whole days is safe across clock changes.
  const date = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone }).format(now)}T12:00:00Z`);
  const weekday = () => date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
  if (clock < time) date.setUTCDate(date.getUTCDate() - 1);
  while (day && weekday() !== day.toLowerCase()) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** True once for each scheduled time. Switching a schedule on waits for its next time rather than running at once. */
export function claim(name: string, due: string): boolean {
  const last = kv.get<string | null>(`last_${name}`, null);
  if (last === due) return false;
  kv.set(`last_${name}`, due);
  return last !== null && last < due;
}

export const startCompanyCheck = (settings: Settings, everyone: boolean) =>
  startWork('company-check', 'search', 'Company check', async (progress) => {
    progress('Reading company job boards');
    await checkCompanies(settings, { everyone, get: config.demo ? demoBoards : undefined, progress });
    progress('Checking saved postings are still open');
    if (!config.demo) await recheckOpenRoles(settings.sources);
  });
export const startSearch = () => startWork('search', 'search', 'Web search', runSearch);
const startAutopilot = () => startWork('autopilot', 'app', 'Preparing applications', runAutopilot);

/** Everything, in order: read the company boards, rank what's new, then prepare the best few. */
export async function startEverything(settings: Settings, everyone: boolean) {
  await startCompanyCheck(settings, everyone);
  if (!aiProblem()) await startAutopilot();
}
/** A scheduled job, followed by the preparing step if it's switched on. */
const thenPrepare = (work: Promise<void>, s: Settings) =>
  void work.then(() => (s.autopilot.enabled && !aiProblem() ? startAutopilot() : undefined)).catch(() => {}); // Already preparing.

export function startScheduler() {
  const tick = () => {
    try {
      const { settings: s, problems } = loadProfile();
      if (problems.length) return;
      if (!s.companyCheck.enabled) kv.set('last_company_check', null);
      else if (claim('company_check', lastDue(s.companyCheck.time, null, s.timezone)))
        thenPrepare(startCompanyCheck(s, false), s);
      const { enabled, day, time } = s.search.weekly;
      if (!enabled)
        kv.set('last_weekly_search', null); // So switching it back on doesn't run it straight away.
      else if (claim('weekly_search', lastDue(time, day, s.timezone))) thenPrepare(startSearch(), s);
    } catch {
      /* Already running, or the profile is mid-edit. The next minute tries again. */
    }
  };
  tick();
  setInterval(tick, 60_000).unref();
}
