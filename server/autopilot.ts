// What Rolebook does by itself once it has found new roles: rank them, then for the best few make the résumé, find
// people, and draft a message to each. It stops there. You read it, you apply, and you press Send.
import { aiProblem } from './ai/claude.ts';
import { all, get, kv, log } from './db.ts';
import { rankNew } from './jobs/rank.ts';
import { inParallel } from './jobs/livecheck.ts';
import { jobById, type Job } from './jobs/tracker.ts';
import { findPeople } from './outreach.ts';
import { buildKit, kitFor } from './resume/kit.ts';
import { requireProfile, settingsNow } from './settings.ts';
import { canSpend as underLimit } from './spending.ts';
import { isWorking, startWork } from './work.ts';

/** Below this, a role is worth a look but not worth paying to prepare. */
export const GOOD_FIT = 65;

/** Several failures in a row mean something is wrong, such as no connection or no credit. The other roles are left for next time. */
const MOST_FAILURES = 4;

/** How many roles were prepared today without being asked for one by one. */
const today = () => new Date().toLocaleDateString('en-CA');
const preparedToday = () => {
  const p = kv.get('prepared', { day: '', count: 0 });
  return p.day === today() ? p.count : 0;
};

/** Still new, and nobody has started on it: you may have pressed "Tailor my résumé" since the list was made. */
const stillWaiting = (id: number) =>
  jobById(id)?.stage === 'new' && !isWorking(`kit-${id}`) && !['ready', 'building'].includes(kitFor(id)?.status ?? '');

/** `asked` is true when you pressed the button. That prepares a full set, even if today's was done already. */
export async function runAutopilot(
  progress: (step: string) => void = () => {},
  asked = false,
): Promise<{ ready: number; people: number }> {
  const { settings, about } = requireProfile();
  const { rolesPerDay } = settings.autopilot;
  const most = asked ? rolesPerDay : Math.max(0, rolesPerDay - preparedToday());
  const problem = aiProblem();
  if (problem) throw new Error(problem);
  /** Settings are read again before each step, so switching something off counts from the next step on. */
  const current = () => settingsNow(settings);
  const goOn = () => asked || current().autopilot.enabled;
  const canSpend = () => goOn() && underLimit(current());
  if (!canSpend()) {
    if (goOn())
      log('app', `Paused for today: AI use reached your $${current().autopilot.maxCostPerDayUsd} daily limit`, 'warn');
    return { ready: 0, people: 0 };
  }

  const { kept, dropped } = await rankNew(settings, about, progress, canSpend);
  if (kept + dropped)
    log(
      'search',
      `Ranked ${kept + dropped} new role${kept + dropped === 1 ? '' : 's'}: kept ${kept}, dropped ${dropped} that didn't fit`,
    );

  // The best roles nobody has prepared yet, one per company so a day's work isn't five versions of one application.
  // One that failed, say because the connection dropped, gets another try on the next days while it's still a recent find.
  const best = all<Job>(
    `SELECT j.* FROM jobs j LEFT JOIN kits k ON k.job_id = j.id
    WHERE j.stage = 'new' AND j.score >= ? AND j.url IS NOT NULL AND COALESCE(j.live_status, '') != 'closed'
      AND (k.job_id IS NULL OR (k.status = 'failed' AND k.updated_at < datetime('now', '-12 hours') AND j.created_at > datetime('now', '-4 days')))
    ORDER BY j.score DESC, j.posted_at DESC, j.id`,
    GOOD_FIT,
  );
  const queue = best.filter((j, i) => best.findIndex((b) => b.company === j.company) === i);
  let ready = 0;
  let people = 0;
  let started = 0;
  let failures = 0;
  await inParallel(Array.from({ length: Math.min(most, queue.length) }), 2, async () => {
    // A posting can turn out to be closed or unreadable. Then the next best one takes its place.
    while (queue.length && canSpend() && failures < MOST_FAILURES) {
      const job = queue.shift()!;
      if (!stillWaiting(job.id)) continue;
      progress(`Preparing ${job.title} at ${job.company} (${Math.min(++started, most)} of ${most})`);
      await startWork(`kit-${job.id}`, 'resume', `Résumé for ${job.company}`, (p) => buildKit(job.id, p));
      if (kitFor(job.id)?.status !== 'ready') {
        started--;
        failures++;
        continue;
      }
      ready++;
      kv.set('prepared', { day: today(), count: preparedToday() + 1 });
      if (current().autopilot.findPeople && canSpend() && !isWorking(`people-${job.id}`)) {
        await startWork(`people-${job.id}`, 'outreach', `People at ${job.company}`, () => findPeople(job.id));
        people += get<{ n: number }>('SELECT COUNT(*) AS n FROM contacts WHERE job_id = ?', job.id)!.n;
      }
      return;
    }
  });
  if (!most || (!goOn() && !ready)) return { ready, people }; // Today's roles were prepared earlier, or it was switched off.
  log(
    'app',
    ready
      ? `Ready for you: ${ready} application${ready === 1 ? '' : 's'}${people ? `, with messages drafted to ${people} ${people === 1 ? 'person' : 'people'}` : ''}`
      : failures
        ? `None of the ${failures} role${failures === 1 ? '' : 's'} tried could be prepared. Open one to see why`
        : canSpend()
          ? 'Nothing new was a strong enough fit to prepare today'
          : `Stopped at your $${current().autopilot.maxCostPerDayUsd} daily limit for AI use`,
    ready ? 'info' : 'warn',
  );
  return { ready, people };
}
