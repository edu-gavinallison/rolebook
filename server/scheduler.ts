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
import { loadProfile, settingsNow, type Settings } from './settings.ts';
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
    const { offline } = await checkCompanies(settings, {
      everyone,
      get: config.demo ? demoBoards : undefined,
      progress,
    });
    progress('Checking saved postings are still open');
    if (!config.demo && !offline) await recheckOpenRoles(settings.sources);
    if (!offline) gotThrough('company_check');
  });
export const startSearch = (byItself = false) =>
  startWork('search', 'search', 'Web search', async (progress) => {
    await runSearch(progress, byItself);
    gotThrough('weekly_search');
  });
const startAutopilot = (asked: boolean) =>
  startWork('autopilot', 'app', 'Preparing applications', (progress) => runAutopilot(progress, asked));

/** Everything, in order: read the company boards, rank what's new, then prepare the best few. */
export async function startEverything(settings: Settings, everyone: boolean) {
  await startCompanyCheck(settings, everyone);
  if (aiProblem()) return;
  await whenDone('autopilot');
  await startAutopilot(true);
}

/** Scheduled work that hasn't got through yet. Kept in the database, so closing Rolebook halfway doesn't lose it. */
interface Waiting {
  tries: number;
  /** When to try again, in milliseconds. */
  next: number;
}
const TRIES = { company_check: 6, weekly_search: 3 };
type Scheduled = keyof typeof TRIES;
/** Nothing left to try again. Work you started yourself counts too, so a search isn't paid for twice. */
const gotThrough = (name: Scheduled) => kv.set(`waiting_${name}`, null);
/** 10 minutes, then 20, 40 and so on: soon enough for a laptop that woke before its Wi-Fi did. */
const pause = (tries: number) => 10 * 60_000 * 2 ** (tries - 1);

/** Is it time for this work: for the first time, or again because the last try didn't get through? */
function isTime(name: Scheduled, due: string, now: Date): boolean {
  let w = kv.get<Waiting | null>(`waiting_${name}`, null);
  if (claim(name, due)) w = { tries: 0, next: 0 };
  if (!w || now.getTime() < w.next) return false;
  const tries = w.tries + 1;
  kv.set(`waiting_${name}`, tries < TRIES[name] ? { tries, next: now.getTime() + pause(tries) } : null);
  return true;
}
function switchedOff(name: Scheduled) {
  kv.set(`last_${name}`, null); // So switching it back on doesn't run it straight away.
  gotThrough(name);
}

/** Scheduled work, followed by the preparing step. If the work will be tried again, preparing waits for that. */
async function thenPrepare(name: Scheduled, work: Promise<void>, s: Settings) {
  await work;
  // Settings are read again: the work takes a while, and you may have switched this off since.
  const switchedOn = () => settingsNow(s).autopilot.enabled;
  if (kv.get(`waiting_${name}`, null) || !switchedOn() || aiProblem()) return;
  // The daily check and the weekly search can end close together. The second one waits its turn, so its finds count too.
  await whenDone('autopilot');
  if (switchedOn()) await startAutopilot(false);
}

/** One look at the clock. Work whose time has come is started, unless the same work is running: then it's tried again in a minute. */
export function tick(now = new Date()) {
  const { settings: s, problems } = loadProfile();
  if (problems.length) return;
  const { companyCheck, search } = s;
  if (!companyCheck.enabled) switchedOff('company_check');
  else if (
    !isWorking('company-check') &&
    isTime('company_check', lastDue(companyCheck.time, null, s.timezone, now), now)
  )
    thenPrepare('company_check', startCompanyCheck(s, false), s).catch(() => {}); // Someone pressed the button in the same moment.
  const { enabled, day, time } = search.weekly;
  if (!enabled) switchedOff('weekly_search');
  else if (!isWorking('search') && isTime('weekly_search', lastDue(time, day, s.timezone, now), now))
    thenPrepare('weekly_search', startSearch(true), s).catch(() => {});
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
