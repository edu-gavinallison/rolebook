// Is a posting still open? Plain code, no AI.
//   live        the posting loads and shows the job. Its text is saved for the résumé step.
//   closed      the page is gone, says it's closed, or sends you to a general careers page.
//   unverified  can't tell: the page needs JavaScript, blocks programs, or asks not to be read. Kept, never dropped.
import { config } from '../config.ts';
import { demoPosting } from '../demo-posting.ts';
import { all, run, log } from '../db.ts';
import { fetchText } from '../net.ts';
import type { Settings } from '../settings.ts';
import { detectBoard, getJson, postingApi } from './boards.ts';
import { plainText, plainUrl } from './format.ts';

export interface Verdict {
  status: 'live' | 'closed' | 'unverified';
  reason: string;
  text?: string;
  /** The employer's own title for the job, when a job board gave one. */
  title?: string;
}

const MAX_TEXT = 30_000;
const CLOSED_TEXT =
  /no longer (accepting(?! (paper|mailed|faxed|emailed|walk-in|in-person)\b)|available|open|active|being accepted|posted)|(position|job|role|opening|vacancy) (has been|is|was) (filled|closed|removed|expired|cancell?ed)|not (currently )?accepting (new )?applications|applications? (are|is) (now )?closed|(job|position) not found|(page|job) you (are|were|'re) looking for (doesn't|does not|no longer|can't|cannot|could not|couldn't)/i;
/** "Open until the position is filled" is a live posting, not a closed one. */
const UNTIL_FILLED =
  /\b(until|once|when|before|unless)\s+(the|this|a)?\s*(position|role|job|opening|vacancy)\s+(is|has been)\s+(filled|closed)/gi;
const GENERAL_PAGE =
  /^(\/[a-z]{2}(-[a-z]{2})?)?(\/(careers?|jobs?|join(-us)?|work-with-us|opportunities|open-(positions|roles)|positions|search))*$/i;

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  mdash: '—',
  ndash: '–',
  bull: '•',
  hellip: '…',
};

const HIDDEN = new Set(['script', 'style', 'noscript', 'svg', 'head', 'template']);
const BLOCK_ENDS = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr', 'section', 'ul', 'ol']);

/** Where the closing tag of an element starts, or -1. */
function closingTag(html: string, name: string, from: number): number {
  const close = new RegExp(`</${name}\\b`, 'gi');
  close.lastIndex = from;
  return close.exec(html)?.index ?? -1;
}

/**
 * HTML without its tags. It reads from start to end once and never goes back, because a page is written by strangers:
 * the usual search-and-replace patterns can be made to take minutes by a page full of unfinished tags.
 */
function withoutTags(html: string): string {
  const out: string[] = [];
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) break;
    out.push(html.slice(at, open));
    const [, slash, name] = html.slice(open, open + 24).match(/^<(\/?)([a-z][a-z0-9]*)/i) ?? [];
    if (!name && !/^<[!?/]/.test(html.slice(open, open + 2))) {
      out.push('<'); // "a < b" is text, not a tag.
      at = open + 1;
      continue;
    }
    const comment = html.startsWith('<!--', open);
    const end = html.indexOf(comment ? '-->' : '>', open);
    if (end < 0) return out.join(''); // An unfinished tag: nothing readable follows.
    at = end + (comment ? 3 : 1);
    const tag = name?.toLowerCase() ?? '';
    if (!slash && HIDDEN.has(tag)) {
      const close = closingTag(html, tag, at);
      if (close < 0) return out.join('');
      at = close;
    } else out.push(tag === 'br' || (slash && BLOCK_ENDS.has(tag)) ? '\n' : tag === 'li' && !slash ? '\n• ' : ' ');
  }
  out.push(html.slice(at));
  return out.join('');
}

/** Readable text from HTML, with line breaks where blocks end. */
export function htmlToText(html: string): string {
  return withoutTags(html)
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{1,10});/gi, (whole, e: string) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? whole;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    })
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The schema.org JobPosting some pages embed for search engines. */
export function embeddedPosting(html: string): { title?: string; description?: string; validThrough?: string } | null {
  const script = /<script\b/gi;
  for (let m = script.exec(html); m; m = script.exec(html)) {
    const start = html.indexOf('>', m.index);
    const end = start < 0 ? -1 : closingTag(html, 'script', start);
    if (end < 0) return null;
    script.lastIndex = end;
    if (!/application\/ld\+json/i.test(html.slice(m.index, start))) continue;
    try {
      const data = JSON.parse(html.slice(start + 1, end));
      const posting = [data, data?.['@graph']].flat().find((x) => [x?.['@type']].flat().includes('JobPosting'));
      if (posting)
        return {
          title: posting.title,
          description: posting.description && htmlToText(htmlToText(String(posting.description))),
          validThrough: posting.validThrough,
        };
    } catch {
      /* Not readable; try the next block. */
    }
  }
  return null;
}

/** Does this link open a list of jobs rather than one posting? */
export function isJobList(link: string): boolean {
  const u = new URL(link);
  const board = detectBoard(link);
  if (board?.system === 'workable') return !/\/j\/\w/.test(u.pathname);
  if (board) return !postingApi(link);
  // Some employers show one posting at /careers?gh_jid=123, so a number after the "?" means a single job.
  return GENERAL_PAGE.test(u.pathname.replace(/\/+$/, '')) && !/=[^&]*\d/.test(u.search);
}

/** Did the link end up on a general careers page instead of the posting? */
export function movedToList(requested: string, final: string): boolean {
  if (plainUrl(requested) === plainUrl(final)) return false;
  const from = new URL(requested).pathname.replace(/\/+$/, '');
  const to = new URL(final);
  const toPath = to.pathname.replace(/\/+$/, '');
  return (
    /[?&](error|not_?found)=/i.test(to.search) ||
    isJobList(final) ||
    (from.startsWith(`${toPath}/`) && !/=[^&]*\d/.test(to.search))
  );
}

/** Does the page show most of the title's own words? Half isn't enough: a list of similar jobs has that many. */
export function mentionsTitle(body: string, title: string): boolean {
  const words = plainText(title)
    .split(' ')
    .filter((w) => w.length > 2 && !/^(and|for|with|new|grad|graduate|entry|level|junior|program|20\d\d)$/.test(w));
  const page = ` ${plainText(body)} `;
  return !words.length || words.filter((w) => page.includes(` ${w}`)).length / words.length > 0.6;
}

/** Decide from a fetched page. */
export function judgePage(
  p: { requested: string; final: string; status: number; html: string; title: string },
  now = new Date(),
): Verdict {
  if (p.status === 404 || p.status === 410) return { status: 'closed', reason: 'The page is gone' };
  if (p.status !== 200) return { status: 'unverified', reason: `The site answered HTTP ${p.status}` };
  if (movedToList(p.requested, p.final))
    return { status: 'closed', reason: 'The link now opens a general careers page' };
  const posting = embeddedPosting(p.html);
  // A date without a time means the whole day, wherever the employer is, so it isn't over until the next day is.
  const last = String(posting?.validThrough ?? '');
  const until = new Date(Date.parse(last) + (/^\d{4}-\d{2}-\d{2}$/.test(last) ? 36 * 3_600_000 : 0));
  if (until < now) return { status: 'closed', reason: `The posting expired on ${last.slice(0, 10)}` };
  const page = htmlToText(p.html);
  const closed = page.replace(UNTIL_FILLED, ' ').match(CLOSED_TEXT);
  if (closed) return { status: 'closed', reason: `The page says "${closed[0]}"` };
  const body = (posting?.description?.length ?? 0) > 400 ? `${posting!.title ?? ''}\n\n${posting!.description}` : page;
  if (body.length < 600) return { status: 'unverified', reason: 'The page needs a browser to show the posting' };
  if (!mentionsTitle(body, p.title)) return { status: 'unverified', reason: "The page doesn't show this job title" };
  return { status: 'live', reason: 'Open', text: body.slice(0, MAX_TEXT) };
}

/** Ashby has no address for a single job, so checking several roles at one company shares one download. */
const boards = new Map<string, ReturnType<typeof getJson>>();
function wholeBoard(api: string): ReturnType<typeof getJson> {
  let board = boards.get(api);
  if (!board) {
    boards.set(api, (board = getJson(api)));
    setTimeout(() => boards.delete(api), 60_000).unref();
  }
  return board;
}

async function askBoard(link: string, wanted: string, sources: Settings['sources']): Promise<Verdict | null> {
  const open = (title: unknown, text: string): Verdict => {
    const actual = String(title ?? '').trim();
    return {
      status: 'live',
      reason: mentionsTitle(actual, wanted)
        ? 'Open on the company job board'
        : `Open, but the employer calls this job "${actual}"`,
      text: text.slice(0, MAX_TEXT),
      title: actual || undefined,
    };
  };
  const p = postingApi(link);
  if (!p || !sources[p.system]) return null;
  const { status, json } = await (p.system === 'ashby' ? wholeBoard(p.api) : getJson(p.api));
  if (p.system === 'ashby') {
    if (status !== 200 || !Array.isArray(json?.jobs)) return null;
    const job = json.jobs.find((x: any) => x.id === p.id);
    if (!job) return { status: 'closed', reason: 'No longer on the company job board' };
    return open(
      job.title,
      `${job.title}\n${job.location ?? ''}\n\n${job.descriptionPlain ?? htmlToText(String(job.descriptionHtml ?? ''))}`,
    );
  }
  if (status === 404 || status === 410) return { status: 'closed', reason: 'No longer on the company job board' };
  if (status !== 200 || !(json?.title ?? json?.text)) return null;
  const body =
    p.system === 'greenhouse'
      ? `${json.title}\n${json.location?.name ?? ''}\n\n${htmlToText(htmlToText(String(json.content ?? '')))}` // Greenhouse escapes its HTML once more.
      : [
          json.text,
          json.categories?.location,
          json.descriptionPlain,
          ...(json.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(String(l.content ?? ''))}`),
          json.additionalPlain,
        ]
          .filter(Boolean)
          .join('\n\n');
  return open(p.system === 'greenhouse' ? json.title : json.text, body);
}

/** Check one posting. */
export async function checkPosting(link: string, title: string, sources: Settings['sources']): Promise<Verdict> {
  if (config.demo) return { status: 'live', reason: 'Open (demo)', text: demoPosting(link, title) };
  try {
    if (isJobList(link)) return { status: 'unverified', reason: 'This link opens a list of jobs, not one posting' };
    const fromBoard = await askBoard(link, title, sources).catch(() => null);
    if (fromBoard) return fromBoard;
    const page = await fetchText(link, { askFirst: true });
    return judgePage({ requested: link, final: page.url, status: page.status, html: page.body, title });
  } catch (e) {
    return { status: 'unverified', reason: `Couldn't open the page: ${(e as Error).message}`.slice(0, 200) };
  }
}

/** Run a task over a list, a few at a time, keeping the order. */
export async function inParallel<T, R>(items: T[], width: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i]);
    }),
  );
  return out;
}

/** Record a verdict. Text you pasted in is never replaced. A role you haven't acted on leaves the board when its posting closes; others only get the note. */
export function saveVerdict(id: number, v: Verdict) {
  run(
    `UPDATE jobs SET live_status = ?, live_note = ?, live_checked_at = datetime('now'), posting_text = CASE WHEN posting_typed THEN posting_text ELSE COALESCE(?, posting_text) END,
       stage = CASE WHEN ? = 'closed' AND stage = 'new' THEN 'closed' ELSE stage END, updated_at = datetime('now') WHERE id = ?`,
    v.status,
    v.reason,
    v.text ?? null,
    v.status,
    id,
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
  if (rows.length)
    log('search', `Checked ${rows.length} saved posting${rows.length === 1 ? '' : 's'}: ${closed} closed`);
  return { checked: rows.length, closed };
}
