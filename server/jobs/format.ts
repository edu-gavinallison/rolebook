// Tidying and comparing job rows, whichever source they came from.

export interface JobRow {
  company: string;
  title: string;
  url: string;
  location: string | null;
  work_mode: 'remote' | 'hybrid' | 'onsite' | null;
  salary: string | null;
  posted_at: string | null; // YYYY-MM-DD
}

export const text = (v: unknown, max = 300): string | null => {
  const s = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s && !/^(null|unknown|n\/a|none|not (shown|listed|stated))$/i.test(s) ? s.slice(0, max) : null;
};

/** A link that is safe to show and open, or null. */
export function webUrl(v: unknown): string | null {
  try {
    const u = new URL(String(v ?? '').trim());
    return ['http:', 'https:'].includes(u.protocol) && !u.username ? u.href : null;
  } catch {
    return null;
  }
}

function workMode(v: unknown): JobRow['work_mode'] {
  const s = String(v ?? '').toLowerCase();
  if (s.includes('hybrid')) return 'hybrid';
  if (s.includes('remote')) return 'remote';
  return /on-?site|in[- ]office|in person/.test(s) ? 'onsite' : null;
}

/** "2026-03-02", "Mar 2, 2026" or "3 days ago" → YYYY-MM-DD, else null. */
export function isoDate(v: unknown, today = new Date()): string | null {
  const s = text(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const ago = s.match(/(\d+)\+?\s*(hour|day|week|month)s?\s*ago/i);
  if (ago || /today|just posted/i.test(s)) {
    const size = { hour: 0, day: 1, week: 7, month: 30 }[(ago?.[2] ?? 'hour').toLowerCase()] ?? 0;
    return new Date(today.getTime() - Number(ago?.[1] ?? 0) * size * 86_400_000).toISOString().slice(0, 10);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** One row from an AI answer or a form. Null when the company, title or link is missing. */
export function toJobRow(r: any, today = new Date()): JobRow | null {
  const company = text(r?.company, 120);
  const title = text(r?.title, 200);
  const url = webUrl(r?.url);
  if (!company || !title || !url) return null;
  return {
    company,
    title,
    url,
    location: text(r.location),
    work_mode: workMode(r.work_mode ?? r.location),
    salary: text(r.salary),
    posted_at: isoDate(r.posted_at, today),
  };
}

/** Drop tracking codes, the # part and trailing slashes, so two links to one posting compare equal. */
export function plainUrl(link: string | null | undefined): string {
  try {
    const u = new URL(link ?? '');
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|gh_src|source$|src$|ref$|lever-source|trk)/i.test(k)) u.searchParams.delete(k);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase();
  } catch {
    return '';
  }
}

/** Letters and numbers only, without "Inc" and the like. Works for any alphabet. */
export const plainText = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|gmbh|plc|the)\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

type Same = { company: string; title: string; url: string | null; location: string | null };
/** The same posting? By link, else by company, title and place. One role in two cities is two postings. */
export function sameJob(a: Same, b: Same): boolean {
  if (a.url && plainUrl(a.url) === plainUrl(b.url)) return true;
  return (
    plainText(a.company) === plainText(b.company) &&
    plainText(a.title) === plainText(b.title) &&
    (!a.location || !b.location || plainText(a.location) === plainText(b.location))
  );
}

export function dedupe<T extends JobRow>(rows: T[]): T[] {
  const out: T[] = [];
  for (const r of rows) if (!out.some((o) => sameJob(o, r))) out.push(r);
  return out;
}

/** Sites that re-post other employers' jobs. Their copies go stale, so only the employer's own page is kept. */
const REPOSTERS =
  /(^|\.)(linkedin|indeed|glassdoor|ziprecruiter|simplyhired|monster|careerbuilder|talent|lensa|adzuna|careerjet|dice|tealhq|wellfound|joinhandshake|themuse|remotive|weworkremotely|jobgether|jooble|jobright|ycombinator|workatastartup|builtin[a-z]*)\.(com|org|ai|co\.uk)$|(^|\.)startup\.jobs$/i;
export function isReposter(link: string): boolean {
  try {
    return REPOSTERS.test(new URL(link).hostname);
  } catch {
    return false;
  }
}
