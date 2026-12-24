// Is a posting still open? Plain code, no AI.
//   live        the posting loads and shows the job. Its text is saved for the résumé step.
//   closed      the page is gone, says it's closed, or sends you to a general careers page.
//   unverified  can't tell: the page needs JavaScript, blocks programs, or asks not to be read. Kept, never dropped.
import { config } from '../config.ts';
import { all, run, log } from '../db.ts';
import { fetchText, mayRead } from '../net.ts';
import type { Settings } from '../settings.ts';
import { getJson, postingApi } from './boards.ts';
import { plainText, plainUrl } from './format.ts';

export interface Verdict {
  status: 'live' | 'closed' | 'unverified';
  reason: string;
  text?: string;
}

const MAX_TEXT = 30_000;
const CLOSED_TEXT =
  /no longer (accepting|available|open|active|being accepted|posted)|(position|job|role|opening|vacancy) (has been|is|was) (filled|closed|removed|expired|cancell?ed)|not (currently )?accepting (new )?applications|applications? (are|is) (now )?closed|(job|position) not found|(page|job) you (are|were|'re) looking for (doesn't|does not|no longer|can't|cannot|could not|couldn't)/i;
/** "Open until the position is filled" is a live posting, not a closed one. */
const UNTIL_FILLED = /\b(until|once|when|before|unless)\s+(the|this|a)?\s*(position|role|job|opening|vacancy)\s+(is|has been)\s+(filled|closed)/gi;
const GENERAL_PAGE = /^(\/[a-z]{2}(-[a-z]{2})?)?(\/(careers?|jobs?|join(-us)?|work-with-us|opportunities|open-(positions|roles)|positions|search))*$/i;

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: '—', ndash: '–', bull: '•', hellip: '…' };

/** Readable text from HTML, with line breaks where blocks end. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|head|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/ul|\/ol)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, e: string) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? whole;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The schema.org JobPosting some pages embed for search engines. */
export function embeddedPosting(html: string): { title?: string; description?: string; validThrough?: string } | null {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const posting = [data, data?.['@graph']].flat().find((x) => [x?.['@type']].flat().includes('JobPosting'));
      if (posting) return { title: posting.title, description: posting.description && htmlToText(htmlToText(String(posting.description))), validThrough: posting.validThrough };
    } catch {
      /* Not readable; try the next block. */
    }
  }
  return null;
}

/** Did the link end up on a general careers page instead of the posting? */
export function movedToList(requested: string, final: string): boolean {
  if (plainUrl(requested) === plainUrl(final)) return false;
  const from = new URL(requested).pathname.replace(/\/+$/, '');
  const to = new URL(final);
  const toPath = to.pathname.replace(/\/+$/, '');
  return /[?&](error|not_?found)=/i.test(to.search) || GENERAL_PAGE.test(toPath) || from.startsWith(`${toPath}/`);
}

/** Does the page show most of the title's own words? */
export function mentionsTitle(body: string, title: string): boolean {
  const words = plainText(title).split(' ').filter((w) => w.length > 2 && !/^(and|for|with|new|grad|graduate|entry|level|junior|program|20\d\d)$/.test(w));
  const page = ` ${plainText(body)} `;
  return !words.length || words.filter((w) => page.includes(` ${w}`)).length / words.length >= 0.5;
}

/** Decide from a fetched page. */
export function judgePage(p: { requested: string; final: string; status: number; html: string; title: string }, now = new Date()): Verdict {
  if (p.status === 404 || p.status === 410) return { status: 'closed', reason: 'The page is gone' };
  if (p.status !== 200) return { status: 'unverified', reason: `The site answered HTTP ${p.status}` };
  if (movedToList(p.requested, p.final)) return { status: 'closed', reason: 'The link now opens a general careers page' };
  const posting = embeddedPosting(p.html);
  const until = new Date(posting?.validThrough ?? NaN);
  if (until < now) return { status: 'closed', reason: `The posting expired on ${until.toISOString().slice(0, 10)}` };
  const page = htmlToText(p.html);
  const closed = page.replace(UNTIL_FILLED, ' ').match(CLOSED_TEXT);
  if (closed) return { status: 'closed', reason: `The page says "${closed[0]}"` };
  const body = (posting?.description?.length ?? 0) > 400 ? `${posting!.title ?? ''}\n\n${posting!.description}` : page;
  if (body.length < 600) return { status: 'unverified', reason: 'The page needs a browser to show the posting' };
  if (!mentionsTitle(body, p.title)) return { status: 'unverified', reason: "The page doesn't show this job title" };
  return { status: 'live', reason: 'Open', text: body.slice(0, MAX_TEXT) };
}

async function askBoard(link: string, sources: Settings['sources']): Promise<Verdict | null> {
  const p = postingApi(link);
  if (!p || !sources[p.system]) return null;
  const { status, json } = await getJson(p.api);
  if (p.system === 'ashby') {
    if (status !== 200) return null;
    const job = (json.jobs ?? []).find((x: any) => x.id === p.id);
    if (!job) return { status: 'closed', reason: 'No longer on the company job board' };
    return { status: 'live', reason: 'Open on the company job board', text: `${job.title}\n${job.location ?? ''}\n\n${job.descriptionPlain ?? htmlToText(String(job.descriptionHtml ?? ''))}`.slice(0, MAX_TEXT) };
  }
  if (status === 404 || status === 410) return { status: 'closed', reason: 'No longer on the company job board' };
  if (status !== 200) return null;
  const body =
    p.system === 'greenhouse'
      ? `${json.title}\n${json.location?.name ?? ''}\n\n${htmlToText(htmlToText(String(json.content ?? '')))}` // Greenhouse escapes its HTML once more.
      : [json.text, json.categories?.location, json.descriptionPlain, ...(json.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(String(l.content ?? ''))}`), json.additionalPlain].filter(Boolean).join('\n\n');
  return { status: 'live', reason: 'Open on the company job board', text: body.slice(0, MAX_TEXT) };
}

/** Check one posting. */
export async function checkPosting(link: string, title: string, sources: Settings['sources']): Promise<Verdict> {
  if (config.demo) return { status: 'live', reason: 'Open (demo)' };
  try {
    const fromBoard = await askBoard(link, sources).catch(() => null);
    if (fromBoard) return fromBoard;
    if (!(await mayRead(link))) return { status: 'unverified', reason: 'The site asks programs not to read this page' };
    const page = await fetchText(link);
    return judgePage({ requested: link, final: page.url, status: page.status, html: page.body, title });
  } catch (e) {
    return { status: 'unverified', reason: `Couldn't open the page: ${(e as Error).message}`.slice(0, 200) };
  }
}

/** Run a task over a list, a few at a time, keeping the order. */
export async function inParallel<T, R>(items: T[], width: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]);
  }));
  return out;
}

/** Record a verdict. A role you haven't acted on leaves the board when its posting closes; others only get the note. */
export function saveVerdict(id: number, v: Verdict) {
  run(
    `UPDATE jobs SET live_status = ?, live_note = ?, live_checked_at = datetime('now'), posting_text = COALESCE(?, posting_text),
       stage = CASE WHEN ? = 'closed' AND stage = 'new' THEN 'closed' ELSE stage END, updated_at = datetime('now') WHERE id = ?`,
    v.status, v.reason, v.text ?? null, v.status, id,
  );
}

/** Re-check roles you haven't applied to yet that weren't checked in the last 20 hours. */
export async function recheckOpenRoles(sources: Settings['sources'], limit = 40) {
  const rows = all<{ id: number; url: string; title: string }>(
    `SELECT id, url, title FROM jobs WHERE stage IN ('new', 'to_apply') AND url IS NOT NULL
       AND (live_checked_at IS NULL OR live_checked_at < datetime('now', '-20 hours')) ORDER BY live_checked_at IS NOT NULL, live_checked_at LIMIT ?`,
    limit,
  );
  const verdicts = await inParallel(rows, 4, async (r) => {
    const v = await checkPosting(r.url, r.title, sources);
    saveVerdict(r.id, v);
    return v;
  });
  const closed = verdicts.filter((v) => v.status === 'closed').length;
  if (rows.length) log('search', `Checked ${rows.length} saved posting${rows.length === 1 ? '' : 's'}: ${closed} closed`);
  return { checked: rows.length, closed };
}
