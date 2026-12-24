// The board: roles and the people tied to them.
import { all, get, run, log } from '../db.ts';
import { sameJob, webUrl, type JobRow } from './format.ts';

export const STAGES = ['new', 'to_apply', 'applied', 'interviewing', 'offer', 'rejected', 'passed', 'closed'] as const;
export type Stage = (typeof STAGES)[number];
export const CONTACT_STATUSES = ['to_contact', 'contacted', 'replied', 'not_now'] as const;

export interface Job extends Omit<JobRow, 'url'> {
  id: number;
  url: string | null;
  stage: Stage;
  rank: number | null;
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
  all(`SELECT id, company, title, stage, url, location, work_mode, salary, posted_at, rank, fit, source, live_status, live_note,
         live_checked_at, applied_on, next_step, next_date, created_at, updated_at, posting_text IS NOT NULL AS has_posting,
         (SELECT status FROM kits WHERE job_id = jobs.id) AS kit_status
       FROM jobs ORDER BY rank IS NULL, rank, created_at DESC, id DESC`);

export type NewJob = Omit<JobRow, 'url'> & { url: string | null; rank?: number | null; fit?: string | null; posting_text?: string | null; live_status?: string | null; live_note?: string | null };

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
      run(`UPDATE jobs SET stage = 'new', url = ?, live_status = ?, live_note = 'Open again', live_checked_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`, r.url, r.live_status ?? null, twin.id);
      twin.stage = 'new';
      ids.push(twin.id);
      continue;
    }
    const res = run(
      `INSERT INTO jobs(company, title, url, location, work_mode, salary, posted_at, rank, fit, source, posting_text, live_status, live_note, live_checked_at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END)`,
      r.company, r.title, r.url, r.location, r.work_mode, r.salary, r.posted_at, r.rank ?? null, r.fit ?? null, source, r.posting_text ?? null, r.live_status ?? null, r.live_note ?? null, r.live_status ?? null,
    );
    const id = Number(res.lastInsertRowid);
    existing.push({ ...r, id, stage: 'new' } as unknown as Job);
    ids.push(id);
  }
  return { ids, known };
}

const EDITABLE = ['company', 'title', 'url', 'location', 'salary', 'stage', 'applied_on', 'next_step', 'next_date', 'notes', 'posting_text'] as const;

/** Save the fields a person changed on a role. */
export function updateJob(id: number, body: Record<string, unknown>) {
  const job = jobById(id);
  if (!job) throw new Error("That role isn't on the board any more.");
  const set: [string, string | null][] = [];
  for (const key of EDITABLE) {
    if (!(key in body)) continue;
    const value = String(body[key] ?? '').trim().slice(0, key === 'posting_text' ? 60_000 : 4000) || null;
    if (key === 'stage' && !STAGES.includes(value as Stage)) throw new Error("That isn't a stage on the board.");
    if ((key === 'company' || key === 'title') && !value) throw new Error('A role needs a company and a title.');
    if (key === 'url' && value && !webUrl(value)) throw new Error('The link must start with http:// or https://.');
    if ((key === 'next_date' || key === 'applied_on') && value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Dates look like 2027-01-31.');
    set.push([key, value]);
  }
  // Only you can mark a role as applied; Rolebook has no way to apply for you.
  if (body.stage === 'applied' && !job.applied_on && !('applied_on' in body)) set.push(['applied_on', new Date().toLocaleDateString('en-CA')]);
  if (!set.length) return;
  run(`UPDATE jobs SET ${set.map(([k]) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`, ...set.map(([, v]) => v), id);
  if (body.stage && body.stage !== job.stage) log('app', `${job.company}: moved to ${String(body.stage).replace('_', ' ')}`);
}

export const deleteJob = (id: number) => void run('DELETE FROM jobs WHERE id = ?', id);

export const listContacts = () => all('SELECT * FROM contacts ORDER BY created_at DESC, id DESC');

export function updateContact(id: number, body: Record<string, unknown>) {
  if (!CONTACT_STATUSES.includes(body.status as any)) throw new Error("That isn't a contact status.");
  run(`UPDATE contacts SET status = ?, updated_at = datetime('now') WHERE id = ?`, String(body.status), id);
}
export const deleteContact = (id: number) => void run('DELETE FROM contacts WHERE id = ?', id);
