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
import { isWorking, startWork, whenDone } from './work.ts';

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
export const startSearch = (byItself = false) =>
  startWork('search', 'search', 'Web search', (progress) => runSearch(progress, byItself));
const startAutopilot = (asked: boolean) =>
  startWork('autopilot', 'app', 'Preparing applications', (progress) => runAutopilot(progress, asked));

/** Everything, in order: read the company boards, rank what's new, then prepare the best few. */
export async function startEverything(settings: Settings, everyone: boolean) {
  await startCompanyCheck(settings, everyone);
  if (aiProblem()) return;
  await whenDone('autopilot');
  await startAutopilot(true);
}
/** A scheduled job, followed by the preparing step if it's switched on. */
async function thenPrepare(work: Promise<void>, s: Settings) {
  await work;
  if (!s.autopilot.enabled || aiProblem()) return;
  // The daily check and the weekly search can end close together. The second one waits its turn, so its finds count too.
  await whenDone('autopilot');
  await startAutopilot(false);
}

/** One look at the clock. Work whose time has come is started, unless the same work is running: then it's tried again in a minute. */
export function tick(now = new Date()) {
  const { settings: s, problems } = loadProfile();
  if (problems.length) return;
  const { companyCheck, search } = s;
  if (!companyCheck.enabled) kv.set('last_company_check', null);
  else if (!isWorking('company-check') && claim('company_check', lastDue(companyCheck.time, null, s.timezone, now)))
    thenPrepare(startCompanyCheck(s, false), s).catch(() => {}); // Someone pressed the button in the same moment.
  const { enabled, day, time } = search.weekly;
  if (!enabled)
    kv.set('last_weekly_search', null); // So switching it back on doesn't run it straight away.
  else if (!isWorking('search') && claim('weekly_search', lastDue(time, day, s.timezone, now)))
    thenPrepare(startSearch(true), s).catch(() => {});
}

export function startScheduler() {
  const look = () => {
    try {
      tick();
    } catch {
      /* The profile is mid-edit, or the database is busy. The next minute tries again. */
    }
  };
  look();
  setInterval(look, 60_000).unref();
}
