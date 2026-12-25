// A "kit" is everything prepared for one role: the tailored résumé, a cover letter if the posting asks for one, and the
// things only you can confirm. Steps:
//   1. Check the posting is still open.
//   2. Résumé: one call rewords lines, by ID.
//   3. Code throws out anything over length, with a number the original doesn't have, or with a word you ruled out.
//   4. Review: a second call compares every changed line with its original. Failed lines go back once.
//   5. A line that still fails, or that the review skipped, is put back to your original wording.
import { ask } from '../ai/claude.ts';
import { bullets, fillPrompt, untrusted } from '../ai/prompts.ts';
import { get, run, log } from '../db.ts';
import { requireProfile, type Settings } from '../settings.ts';
import { checkPosting, saveVerdict } from '../jobs/livecheck.ts';
import { jobById, type Job } from '../jobs/tracker.ts';
import { linesForClaude, withChanges, type Line, type Resume } from './parse.ts';

export interface Kit {
  resume: Resume;
  /** Lines that changed: what they said, and what they say now. */
  changes: { id: string; before: string; after: string }[];
  /** Lines put back to the original, and why. */
  putBack: { id: string; why: string; line?: string }[];
  coverLetter: string | null;
  beforeYouApply: string[];
  emphasis: string;
  builtAt: string;
}

interface Draft {
  rewrites?: Record<string, unknown>;
  cover_letter?: unknown;
  before_you_apply?: unknown;
  emphasis?: unknown;
}
interface Review {
  lines?: { id: string; ok: boolean; problem?: string | null }[];
  cover_letter?: { ok: boolean; problem?: string | null } | null;
  missed?: unknown;
}

const WORDS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const AMOUNTS =
  /[½⅓⅔¼¾]|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|dozen|hundred|thousand|million|billion|trillion|half|halved|thirds?|quarter(?:ed)?|fifth|tenth|doubled?|tripled?|quadrupled?|twice|thrice|\w+fold)s?\b/gi;
const DIGITS = /([$£€¥₹]\s?)?(\d+(?:[.,]\d+)*)(\s?%|\s?per\s?cent\b|\s?[x×](?![a-z])|\s?(?:bn|[kmb])\b)?(\+)?/gi;
/** Every amount in a line with what it counts in, so 40, 40%, $40 and 40+ are four different claims. */
function numbers(s: string): Set<string> {
  const digits = [...s.matchAll(DIGITS)].map(([, money = '', n, unit = '', plus = '']) => {
    const what = unit.trim().toLowerCase().replace('×', 'x').replace('bn', 'b');
    return `${money.trim()}${n.replace(/,/g, '')}${/%|cent/.test(what) ? '%' : what}${plus}`;
  });
  const words = [...s.matchAll(AMOUNTS)].map(([w]) =>
    WORDS.includes(w.toLowerCase()) ? String(WORDS.indexOf(w.toLowerCase())) : w.toLowerCase(),
  );
  return new Set([...digits, ...words]);
}
const listOf = (v: unknown, max = 15) =>
  [
    ...new Set(
      (Array.isArray(v) ? v : [])
        .map((x) =>
          String(x ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 300),
        )
        .filter(Boolean),
    ),
  ].slice(0, max);
/** The first ruled-out word or phrase in a text. Whole words only, so ruling out "AI" doesn't rule out "maintained". */
const forbidden = (s: string, neverSay: string[]) =>
  neverSay.find((w) => {
    const words = w
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    return words && new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, 'iu').test(s);
  });

/** Why a rewritten line can't be used, or null when code finds nothing wrong. */
export function lineProblem(line: Line, after: string, neverSay: string[]): string | null {
  if (line.kind === 'skills') {
    const items = after
      .replace(/^[^:]*:/, '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const same =
      items.length === line.items!.length && [...items].sort().join('\n') === [...line.items!].sort().join('\n');
    return same ? null : 'Skills can be reordered, but not added, removed or renamed';
  }
  if (after.length > line.text.length) return `It ran ${after.length - line.text.length} characters over the original`;
  const known = numbers(line.text);
  const added = [...numbers(after)].filter((n) => !known.has(n) && !known.has(`${n}+`)); // "60+" may become "60", never the other way round.
  if (added.length) return `It has a number the original doesn't: ${added.join(', ')}`;
  if (/https?:|www\.|\S@\S/i.test(after) && !/https?:|www\.|\S@\S/i.test(line.text))
    return 'It added a link or an address';
  const word = forbidden(after, neverSay);
  return word ? `It used "${word}", which your settings rule out` : null;
}

/** Sort an AI draft into usable changes and refused ones. */
export function checkDraft(resume: Resume, rewrites: Record<string, unknown>, neverSay: string[]) {
  const lines = new Map(linesForClaude(resume).map((l) => [l.id, l]));
  const changes: Record<string, string> = {};
  const refused: Record<string, string> = {};
  for (const [id, value] of Object.entries(rewrites)) {
    const line = lines.get(id);
    if (!line) continue; // Not a line it was given.
    let after = String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (line.kind === 'skills' && after)
      after = `${line.label}: ${after.replace(new RegExp(`^${line.label!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*`, 'i'), '')}`;
    if (!after || after === line.text) continue;
    const problem = lineProblem(line, after, neverSay);
    if (problem) refused[id] = problem;
    else changes[id] = after;
  }
  return { changes, refused };
}

const asksForLetter = (posting: string) =>
  /cover letter|letter of (interest|intent|motivation)|motivation letter/i.test(posting);

export async function buildKit(jobId: number, progress: (step: string) => void = () => {}): Promise<void> {
  const profile = requireProfile();
  const job = jobById(jobId);
  if (!job) throw new Error("That role isn't on the board any more.");
  run(
    `INSERT INTO kits(job_id, status) VALUES(?, 'building') ON CONFLICT(job_id) DO UPDATE SET status = 'building', error = NULL, updated_at = datetime('now')`,
    jobId,
  );
  try {
    const kit = await prepare(profile, job, progress);
    if (!jobById(jobId)) throw new Error('That role was deleted while its résumé was being made.');
    run(
      `UPDATE kits SET status = 'ready', kit = ?, error = NULL, updated_at = datetime('now') WHERE job_id = ?`,
      JSON.stringify(kit),
      jobId,
    );
    // Ready to send, so it leaves the new jobs for your board. A role you've already moved stays where you put it.
    run(`UPDATE jobs SET stage = 'to_apply', updated_at = datetime('now') WHERE id = ? AND stage = 'new'`, jobId);
    log(
      'resume',
      `${job.company}: résumé ready, ${kit.changes.length} line${kit.changes.length === 1 ? '' : 's'} tailored${kit.putBack.length ? `, ${kit.putBack.length} put back` : ''}`,
    );
  } catch (e) {
    run(
      `UPDATE kits SET status = 'failed', error = ?, updated_at = datetime('now') WHERE job_id = ?`,
      (e as Error).message.slice(0, 500),
      jobId,
    );
    throw e;
  }
}

async function prepare(
  { settings, about, resume }: { settings: Settings; about: string; resume: Resume },
  job: Job,
  progress: (s: string) => void,
): Promise<Kit> {
  let posting = job.posting_text;
  if (job.url) {
    progress('Checking the posting is still open');
    const verdict = await checkPosting(job.url, job.title, settings.sources);
    // Keep a posting you pasted in; only fill a gap.
    saveVerdict(job.id, { ...verdict, text: posting ? undefined : verdict.text });
    if (verdict.status === 'closed')
      throw new Error(`This posting looks closed (${verdict.reason}), so no résumé was made.`);
    posting ??= verdict.text ?? null;
  }
  if (!posting || posting.trim().length < 200)
    throw new Error(
      "Rolebook couldn't read the posting. Open it, copy the text, and paste it into the Posting box for this role.",
    );

  const { neverSay, coverLetter: letterRule } = settings.resume;
  const wantsLetter = letterRule === 'always' || (letterRule === 'when-asked' && asksForLetter(posting));
  const lines = linesForClaude(resume);
  const byId = new Map(lines.map((l) => [l.id, l]));
  const common = {
    about,
    job: untrusted(`${job.title} at ${job.company}`, 400),
    posting: untrusted(posting),
    alreadySettled: bullets(settings.alreadySettled),
  };
  const context = { resume, job, posting };

  const draftOnce = (feedback: string, round: number) =>
    ask<Draft>({
      kind: 'resume',
      model: settings.models.resume,
      maxCostUsd: settings.maxCostPerCallUsd,
      about: { ...context, round },
      prompt: fillPrompt('resume', {
        ...common,
        feedback,
        neverSay: neverSay.join('; ') || '(none)',
        lines: lines
          .map((l) => `[${l.id}, ${l.kind === 'skills' ? 'reorder only' : l.text.length}] ${l.text}`)
          .join('\n'),
        coverLetterRule: wantsLetter
          ? 'Write one, under 250 words: plain, specific and true, using only facts from the résumé and the notes above. Body only: no address, date or signature.'
          : 'Don\'t write one. Set "cover_letter" to null.',
      }),
    });
  const reviewOnce = (changes: Record<string, string>, letter: string | null, before: string[]) =>
    ask<Review>({
      kind: 'review',
      model: settings.models.review,
      maxCostUsd: settings.maxCostPerCallUsd,
      about: { ...context, changes },
      prompt: fillPrompt('review', {
        ...common,
        resume: lines.map((l) => `- ${l.text}`).join('\n'),
        coverLetter: letter ?? '(none)',
        beforeYouApply: bullets(before),
        changes:
          Object.entries(changes)
            .map(([id, after]) => `${id}\n  ORIGINAL: ${byId.get(id)!.text}\n  NEW: ${after}`)
            .join('\n') || '(none)',
      }),
    });
  /** What the review says is wrong. A line it didn't mention counts as wrong, because nobody checked it. */
  const verdicts = (r: Review, changes: Record<string, string>) => {
    const seen = new Map((Array.isArray(r.lines) ? r.lines : []).map((l) => [l?.id, l]));
    return Object.fromEntries(
      Object.keys(changes).flatMap((id) =>
        seen.get(id)?.ok === true
          ? []
          : [[id, String(seen.get(id)?.problem || "The review didn't confirm this line").slice(0, 300)]],
      ),
    );
  };
  const letterOf = (d: Draft) =>
    wantsLetter && typeof d.cover_letter === 'string' && d.cover_letter.trim()
      ? d.cover_letter.trim().slice(0, 4000)
      : null;
  const letterProblem = (r: Review, letter: string | null) => {
    if (!letter) return null;
    const word = forbidden(letter, neverSay);
    if (word) return `It used "${word}", which your settings rule out`;
    return r.cover_letter?.ok === true ? null : String(r.cover_letter?.problem || "The review didn't confirm it");
  };

  progress('Tailoring your résumé');
  const draft = await draftOnce('', 1);
  let { changes, refused } = checkDraft(resume, draft.rewrites ?? {}, neverSay);
  let letter = letterOf(draft);
  let before = listOf(draft.before_you_apply);

  progress('Reviewing every changed line');
  let review = await reviewOnce(changes, letter, before);
  let failed: Record<string, string> = { ...refused, ...verdicts(review, changes) };
  let badLetter = letterProblem(review, letter);
  before = listOf([...before, ...listOf(review.missed)]);

  if (Object.keys(failed).length || badLetter) {
    const count = Object.keys(failed).length;
    log(
      'review',
      `${job.company}: sent back ${count ? `${count} line${count === 1 ? '' : 's'}` : ''}${count && badLetter ? ' and ' : ''}${badLetter ? 'the cover letter' : ''}`,
    );
    progress('Fixing what the review sent back');
    const feedback = `# Sent back by the review\nFix only these, or leave a line out to keep the original wording:\n${bullets(Object.entries(failed).map(([id, why]) => `${id}: ${why}`))}${badLetter ? `\n- cover_letter: ${badLetter}` : ''}`;
    const second = await draftOnce(feedback, 2);
    // Only the lines that failed may change now; the ones that passed stay as reviewed.
    const redo = checkDraft(
      resume,
      Object.fromEntries(Object.entries(second.rewrites ?? {}).filter(([id]) => failed[id])),
      neverSay,
    );
    const secondLetter = badLetter ? letterOf(second) : null;
    progress('Reviewing the fixes');
    review = await reviewOnce(redo.changes, secondLetter, before);
    const stillBad = { ...redo.refused, ...verdicts(review, redo.changes) };
    for (const id of Object.keys(failed)) {
      delete changes[id];
      if (redo.changes[id] && !stillBad[id]) {
        changes[id] = redo.changes[id];
        delete failed[id];
      } else failed[id] = stillBad[id] ?? failed[id];
    }
    if (badLetter) {
      letter = secondLetter && !letterProblem(review, secondLetter) ? secondLetter : null;
      if (!letter)
        before = listOf([
          "Write your own cover letter: the drafts here claimed something your résumé doesn't support.",
          ...before,
        ]);
    }
  }

  return {
    resume: withChanges(resume, changes),
    changes: lines.filter((l) => changes[l.id]).map((l) => ({ id: l.id, before: l.text, after: changes[l.id] })),
    putBack: Object.entries(failed).map(([id, why]) => ({ id, why, line: byId.get(id)?.text })),
    coverLetter: letter, // Signed when it's opened, so the AI never needs your name.
    beforeYouApply: before.slice(0, 10),
    emphasis: String(draft.emphasis ?? '').slice(0, 400),
    builtAt: new Date().toISOString(),
  };
}

export function kitFor(jobId: number): { status: string; error: string | null; kit: Kit | null } | null {
  const row = get<{ status: string; error: string | null; kit: string | null }>(
    'SELECT status, error, kit FROM kits WHERE job_id = ?',
    jobId,
  );
  return row ? { status: row.status, error: row.error, kit: row.kit ? JSON.parse(row.kit) : null } : null;
}

/** Was this résumé made from lines you've since changed? Your name and contact details don't count: those are always current. */
export function outdated(kit: Kit, now: Resume | null): boolean {
  if (!now) return false;
  const yours = new Map(kit.changes.map((c) => [c.id, c.before]));
  const text = (r: Resume, line: (l: Line) => string) =>
    JSON.stringify(r.sections.map((s) => [s.title, s.entries.map((e) => [e.heading, e.lines.map(line)])]));
  return text(kit.resume, (l) => yours.get(l.id) ?? l.text) !== text(now, (l) => l.text);
}
