// The board: roles and the people tied to them.
import { all, get, run, log } from '../db.ts';
import { plainUrl, sameJob, webUrl, type JobRow } from './format.ts';

export const STAGES = ['new', 'to_apply', 'applied', 'interviewing', 'offer', 'rejected', 'passed', 'closed'] as const;
export type Stage = (typeof STAGES)[number];
const STAGE_NAMES: Record<Stage, string> = {
  new: 'New',
  to_apply: 'To apply',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Not selected',
  passed: 'Passed on',
  closed: 'Closed',
};
export const CONTACT_STATUSES = ['to_contact', 'contacted', 'replied', 'not_now'] as const;

export interface Job extends Omit<JobRow, 'url'> {
  id: number;
  url: string | null;
  stage: Stage;
  score: number | null;
  fit: string | null;
  source: string;
  live_status: 'live' | 'closed' | 'unverified' | null;
  live_note: string | null;
  live_checked_at: string | null;
  posting_text: string | null;
  applied_on: string | null;
  next_step: string | null;
  next_date: string | null;
  notes: string | null;
  created_at: string;
}

export const jobById = (id: number) => get<Job>('SELECT * FROM jobs WHERE id = ?', id);

/** Everything on the board. Postings can be long, so the list only says whether one is saved. */
export const listJobs = () =>
  all(`SELECT id, company, title, stage, url, location, work_mode, salary, posted_at, score, fit, source, live_status, live_note,
         live_checked_at, applied_on, next_step, next_date, people_looked_at, created_at, updated_at, posting_text IS NOT NULL AS has_posting,
         (SELECT status FROM kits WHERE job_id = jobs.id) AS kit_status
       FROM jobs ORDER BY score IS NULL, score DESC, created_at DESC, id DESC`);

export type NewJob = Omit<JobRow, 'url'> & {
  url: string | null;
  posting_text?: string | null;
  posting_typed?: number;
  live_status?: string | null;
  live_note?: string | null;
};

/** Add postings the board doesn't have yet. One that had closed and is open again comes back as new. */
export function addJobs(rows: NewJob[], source: string): { ids: number[]; known: number } {
  const existing = all<Job>('SELECT id, company, title, url, location, stage FROM jobs');
  const ids: number[] = [];
  let known = 0;
  for (const r of rows) {
    const twin = existing.find((e) => sameJob(e, r));
    if (twin && twin.stage !== 'closed') {
      known++;
      continue;
    }
    if (twin) {
      run(
        // What's new replaces what was there. What's missing doesn't, and text you pasted gives way only to text you paste.
        `UPDATE jobs SET stage = 'new', url = COALESCE(?, url), location = COALESCE(?, location), work_mode = COALESCE(?, work_mode),
           salary = COALESCE(?, salary), posted_at = COALESCE(?, posted_at),
           posting_text = CASE WHEN posting_typed AND NOT ? THEN posting_text ELSE COALESCE(?, posting_text) END,
           posting_typed = MAX(posting_typed, ?), live_status = ?, live_note = 'Open again',
           live_checked_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
        r.url,
        r.location,
        r.work_mode,
        r.salary,
        r.posted_at,
        r.posting_typed ?? 0,
        r.posting_text ?? null,
        r.posting_typed ?? 0,
        r.live_status ?? null,
        twin.id,
      );
      twin.stage = 'new';
      ids.push(twin.id);
      continue;
    }
    const res = run(
      // A number is never used twice, so work still running for a deleted role can't end up on another one.
      `INSERT INTO jobs(id, company, title, url, location, work_mode, salary, posted_at, source, posting_text, posting_typed, live_status, live_note, live_checked_at)
       VALUES(1 + MAX(COALESCE((SELECT MAX(id) FROM jobs), 0), COALESCE((SELECT CAST(value AS INTEGER) FROM kv WHERE key = 'last_job'), 0)),
         ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END)`,
      r.company,
      r.title,
      r.url,
      r.location,
      r.work_mode,
      r.salary,
      r.posted_at,
      source,
      r.posting_text ?? null,
      r.posting_typed ?? 0,
      r.live_status ?? null,
      r.live_note ?? null,
      r.live_status ?? null,
    );
    const id = Number(res.lastInsertRowid);
    existing.push({ ...r, id, stage: 'new' } as unknown as Job);
    ids.push(id);
  }
  return { ids, known };
}

const EDITABLE = [
  'company',
  'title',
  'url',
  'location',
  'salary',
  'stage',
  'applied_on',
  'next_step',
  'next_date',
  'notes',
  'posting_text',
] as const;

/** Save the fields a person changed on a role. */
export function updateJob(id: number, body: Record<string, unknown>) {
  const job = jobById(id);
  if (!job) throw new Error("That role isn't on the board any more.");
  const set: [string, string | number | null][] = [];
  const was = (body.was ?? {}) as Record<string, unknown>;
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    // Your page says what it was showing. If that has changed since, on your phone say, neither text is thrown away.
    if (key in was && String(was[key] ?? '').trim() !== (job[key] ?? ''))
      throw new Error('This was changed in another window or on another device. Copy your text, then reload the page.');
    const value = String(body[key] ?? '').trim() || null;
    const most = key === 'posting_text' ? 60_000 : key === 'notes' ? 20_000 : 4000;
    if (value && value.length > most)
      throw new Error(`That is too long to save. The most is ${most.toLocaleString('en-US')} characters.`);
    if (key === 'stage' && !STAGES.includes(value as Stage)) throw new Error("That isn't a stage on the board.");
    if ((key === 'company' || key === 'title') && !value) throw new Error('A role needs a company and a title.');
    if (key === 'url' && value && !webUrl(value)) throw new Error('The link must start with http:// or https://.');
    if ((key === 'next_date' || key === 'applied_on') && value && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new Error('Dates look like 2027-01-31.');
    set.push([key, value]);
    if (key === 'posting_text') set.push(['posting_typed', value ? 1 : 0]);
  }
  // Only you can mark a role as applied; Rolebook has no way to apply for you.
  if (body.stage === 'applied' && !job.applied_on && !('applied_on' in body))
    set.push(['applied_on', new Date().toLocaleDateString('en-CA')]);
  if (!set.length) return;
  run(
    `UPDATE jobs SET ${set.map(([k]) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`,
    ...set.map(([, v]) => v),
    id,
  );
  if (body.stage && body.stage !== job.stage)
    log('app', `${job.company}: moved to ${STAGE_NAMES[body.stage as Stage]}`);
}

/** Remember an opening that was left out, so it isn't read, paid for or offered again. */
export type SkipKind = 'level' | 'rank' | 'repeat' | 'you' | 'other';
export const skip = (
  job: { company: string; title: string; url: string | null },
  reason: string,
  kind: SkipKind = 'other',
) =>
  void (
    job.url &&
    run(
      'INSERT INTO skipped(url, company, title, reason, kind) VALUES(?, ?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET reason = excluded.reason, kind = excluded.kind',
      plainUrl(job.url),
      job.company,
      job.title,
      reason.slice(0, 500),
      kind,
    )
  );
export const wasSkipped = (url: string | null) =>
  Boolean(url && get('SELECT 1 FROM skipped WHERE url = ?', plainUrl(url)));

export function deleteJob(id: number) {
  const job = jobById(id);
  if (job && job.source !== 'you') skip(job, 'You deleted it', 'you');
  run('DELETE FROM jobs WHERE id = ?', id);
  forgetForGood();
}

export const listContacts = () => all('SELECT * FROM contacts ORDER BY created_at DESC, id DESC');

export function updateContact(id: number, body: Record<string, unknown>) {
  if (!CONTACT_STATUSES.includes(body.status as any)) throw new Error("That isn't a contact status.");
  run(`UPDATE contacts SET status = ?, updated_at = datetime('now') WHERE id = ?`, String(body.status), id);
}
export function deleteContact(id: number) {
  run('DELETE FROM contacts WHERE id = ?', id);
  forgetForGood();
}
/** What was deleted would stay readable in the database's side file until it's emptied. */
const forgetForGood = () => void get('PRAGMA wal_checkpoint(TRUNCATE)');
