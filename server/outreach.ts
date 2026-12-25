// Finds up to three people tied to a role and drafts a note to each. There is no code here, or anywhere in Rolebook,
// that sends a message: you copy the draft, change it, and send it yourself.
import { ask } from './ai/claude.ts';
import { bullets, fillPrompt, untrusted } from './ai/prompts.ts';
import { all, run, log } from './db.ts';
import { plainText, text, webUrl } from './jobs/format.ts';
import { jobById } from './jobs/tracker.ts';
import { requireProfile } from './settings.ts';

/** Cut at a word, never in the middle of one. */
export const shorten = (s: string, max: number) =>
  s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;

/** Find people, and remember on the role why it didn't work, because that's where you're looking. */
export async function findPeople(jobId: number): Promise<void> {
  const note = (why: string | null) => run('UPDATE jobs SET people_problem = ? WHERE id = ?', why, jobId);
  note(null);
  try {
    await look(jobId);
  } catch (e) {
    note((e as Error).message.slice(0, 500));
    throw e;
  }
}

/** Letters, digits and simple marks. A title or a company name is written by strangers, and this step can search the web. */
const nameOnly = (s: string) =>
  s
    .replace(/[^\p{L}\p{N}\s&.,'’+#/()-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);

async function look(jobId: number): Promise<void> {
  const { settings, about } = requireProfile();
  const job = jobById(jobId);
  if (!job) throw new Error("That role isn't on the board any more.");
  const o = settings.outreach;
  // "Support Specialist (Payroll), Remote" is searched as "Support Specialist", because that's what people put on a profile.
  const plainTitle = nameOnly(job.title.split(/\s*(?:[(|,–]|\s-\s)/)[0]) || nameOnly(job.title);
  const company = nameOnly(job.company);
  const answer = await ask<{ people?: any[] }>({
    kind: 'outreach',
    model: settings.models.outreach,
    maxCostUsd: settings.maxCostPerCallUsd,
    webSearch: true,
    maxTurns: 14,
    timeoutMs: 8 * 60_000,
    about: { job },
    // The posting itself isn't included: this step can search the web, so it gets no text written by strangers.
    prompt: fillPrompt('outreach', {
      name: settings.name,
      about,
      tone: o.tone || 'Friendly and brief',
      maxPeople: String(o.maxPeople),
      noteMaxCharacters: String(o.noteMaxCharacters),
      queries: untrusted(
        bullets([
          ...(o.school ? [`site:linkedin.com/in "${company}" "${o.school}"`] : []),
          `site:linkedin.com/in "${company}" "${plainTitle}"`,
          `site:linkedin.com/in "${company}" recruiter`,
          `${company} ${plainTitle} LinkedIn`,
        ]),
      ),
      job: untrusted(nameOnly(job.title) + ` at ${company}` + (job.location ? `, ${nameOnly(job.location)}` : ''), 400),
      lookFor: bullets(
        [...(o.school ? [`People who went to ${o.school}`] : []), ...o.lookFor],
        '- People in the same role or team, then the recruiter',
      ),
    }),
  });
  if (!jobById(jobId)) throw new Error('That role was deleted while Rolebook was looking for people.');
  const known = all<{ name: string; company: string }>('SELECT name, company FROM contacts');
  let added = 0;
  let already = 0;
  for (const p of (Array.isArray(answer.people) ? answer.people : []).slice(0, o.maxPeople)) {
    const name = text(p?.name, 100);
    const url = webUrl(p?.url);
    if (!name || !url) continue;
    if (known.some((k) => plainText(k.name) === plainText(name) && plainText(k.company) === plainText(job.company))) {
      already++;
      continue;
    }
    known.push({ name, company: job.company });
    const note = String(p.note ?? '').trim();
    run(
      'INSERT INTO contacts(job_id, name, title, company, url, why, note, email_subject, email_draft) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)',
      jobId,
      name,
      text(p.title),
      job.company,
      url,
      text(p.why, 600),
      note ? shorten(note, o.noteMaxCharacters) : null,
      text(p.subject, 150),
      String(p.email ?? '')
        .trim()
        .slice(0, 2000) || null,
    );
    added++;
  }
  run(`UPDATE jobs SET people_looked_at = datetime('now') WHERE id = ?`, jobId);
  log(
    'outreach',
    added
      ? `${job.company}: found ${added} ${added === 1 ? 'person' : 'people'} and drafted messages`
      : already
        ? `${job.company}: found no one new. You already have ${already === 1 ? 'the person' : `the ${already} people`} it found`
        : `${job.company}: no one could be confirmed from public search results`,
  );
}
