// Ranks new roles against your about.md. Roles that don't fit leave the board, and aren't offered again.
import { ask } from '../ai/claude.ts';
import { fillPrompt, targetsText, untrusted } from '../ai/prompts.ts';
import { all, run } from '../db.ts';
import type { Settings } from '../settings.ts';
import { text } from './format.ts';
import { inParallel } from './livecheck.ts';
import { skip, type Job } from './tracker.ts';

/** Openings per AI call. Small enough that each one is read with care. */
const BATCH = 25;
/** Newest first. The rest wait for the next run, so one big day can't run up a big bill. */
export const MOST_PER_RUN = 100;

const ASKS =
  /(minimum |basic |preferred |required )?(qualifications|requirements)|what you.{0,3}(ll| will)? (need|bring)|who you are|about you\b|you have\b|what we.{0,3}re looking for|must have|you might be/i;
const TELLING =
  /years?\b|experience|degree|graduate|entry.level|licen[cs]e|clearance|authori[sz]ed|sponsor|hybrid|in.office|on.?site|relocat|based in|salary|\$\s?\d/i;

/** The parts of a posting that decide a fit: how it opens, what it asks for, and any other line about level, place or pay. */
export function gist(posting: string | null): string {
  const flat = (posting ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= 1500) return flat;
  const at = Math.max(300, flat.slice(300).search(ASKS) + 300);
  const main = `${flat.slice(0, 300)} … ${flat.slice(at, at + 800)}`;
  const rest = flat
    .slice(at + 800)
    .split(/(?<=[.!?•])\s/)
    .concat(flat.slice(300, at).split(/(?<=[.!?•])\s/))
    .filter((x) => TELLING.test(x))
    .map((x) => x.slice(0, 200))
    .join(' ');
  return `${main} … ${rest.slice(0, 500)}`;
}

export async function rankNew(
  settings: Settings,
  about: string,
  progress: (step: string) => void = () => {},
  /** Asked before each AI call. The jobs left over wait, unranked, for the next run. */
  goOn: () => boolean = () => true,
): Promise<{ kept: number; dropped: number }> {
  const jobs = all<Job>(
    `SELECT * FROM jobs WHERE stage = 'new' AND score IS NULL AND COALESCE(live_status, '') != 'closed' ORDER BY posted_at DESC, id DESC LIMIT ?`,
    MOST_PER_RUN,
  );
  if (!jobs.length) return { kept: 0, dropped: 0 };
  const batches = Array.from({ length: Math.ceil(jobs.length / BATCH) }, (_, i) =>
    jobs.slice(i * BATCH, (i + 1) * BATCH),
  );
  let kept = 0;
  let dropped = 0;
  let done = 0;
  progress(`Ranking ${jobs.length} new role${jobs.length === 1 ? '' : 's'}`);
  const problems: Error[] = [];
  await inParallel(batches, 3, async (batch) => {
    if (!goOn()) return;
    const list = batch
      .map(
        (j, i) =>
          `${i}. ${j.title} at ${j.company} | ${j.location ?? 'place unknown'} | ${j.salary ?? 'pay unknown'} | posted ${j.posted_at ?? 'unknown'} | ${j.posting_text ? gist(j.posting_text) : "couldn't read the posting"}`,
      )
      .join('\n');
    try {
      const answer = await ask<{ roles?: { i: number; score: number; fit?: string }[] }>({
        kind: 'rank',
        model: settings.models.rank,
        maxCostUsd: settings.maxCostPerCallUsd,
        timeoutMs: 6 * 60_000,
        about: { rows: batch },
        prompt: fillPrompt('rank', { about, targets: targetsText(settings), candidates: untrusted(list, 60_000) }),
      });
      for (const r of Array.isArray(answer.roles) ? answer.roles : []) {
        const job = batch[r?.i];
        // Only a real number counts. An opening with a blank score, or none, stays unranked and is tried again.
        const score = typeof r?.score === 'number' ? Math.round(r.score) : NaN;
        if (!job || !(score >= 0 && score <= 100)) continue;
        const fit = text(r.fit, 500);
        // One you added yourself stays, whatever its score.
        if (score < 40 && job.source !== 'you') {
          dropped++;
          skip(job, fit ?? "It doesn't fit what you asked for", 'rank');
          run('DELETE FROM jobs WHERE id = ?', job.id);
        } else {
          kept++;
          run('UPDATE jobs SET score = ?, fit = ? WHERE id = ?', score, fit, job.id);
        }
      }
      progress(`Ranked ${(done += batch.length)} of ${jobs.length} new roles`);
    } catch (e) {
      problems.push(e as Error);
    }
  });
  if (problems.length === batches.length) throw problems[0];
  return { kept, dropped };
}
