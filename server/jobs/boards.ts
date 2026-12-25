// The job boards Rolebook can read directly: each is a public list the hiring system publishes for an employer.
// docs/job-sources.md records what each provider says about reading it. A source ships switched on only when its
// provider documents the list for public use.
import { fetchText } from '../net.ts';
import { isoDate, text, webUrl } from './format.ts';

export type System = 'greenhouse' | 'lever' | 'ashby' | 'workable';

export interface Opening {
  title: string;
  url: string;
  location: string | null;
  posted_at: string | null;
  remote: boolean;
  /** The posting itself, when the list includes it. */
  text: string | null;
  /** Where to read the posting, when the list leaves it out. It works for employers that show jobs on their own site too. */
  textApi?: string;
}

/** A name from a link. One that isn't written correctly is used as it stands, and then matches nothing. */
function decoded(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Which board a careers or posting link belongs to. Null when it isn't one we can read. */
export function detectBoard(link: string | null | undefined): { system: System; board: string } | null {
  let u: URL;
  try {
    u = new URL(link ?? '');
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const first = u.pathname.split('/').filter(Boolean)[0];
  const eu = host.includes('.eu.') ? 'eu:' : '';
  const found = (system: System, id: string | null | undefined) =>
    id && /^[\w.-]+$/.test(id) ? { system, board: eu + id } : null;
  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host))
    return found('greenhouse', first === 'embed' ? u.searchParams.get('for') : first);
  if (/^jobs(\.eu)?\.lever\.co$/.test(host)) return found('lever', first);
  if (host === 'jobs.ashbyhq.com') return found('ashby', first && decoded(first));
  if (host === 'apply.workable.com') return found('workable', first);
  return null;
}

const bare = (board: string) => board.replace(/^eu:/, '');
const eu = (board: string) => (board.startsWith('eu:') ? '.eu' : '');

/** Large employers' lists run to about 15 MB, because they include every full job description. */
const MAX_BOARD = 40 * 1024 * 1024;

export type GetJson = (url: string) => Promise<{ status: number; json: any }>;
export const getJson: GetJson = async (url) => {
  const r = await fetchText(url, { accept: 'application/json', maxBytes: MAX_BOARD, timeoutMs: 60_000 });
  if (r.status !== 200) return { status: r.status, json: null };
  try {
    return { status: 200, json: JSON.parse(r.body) };
  } catch {
    throw new BadAnswer("the board's answer couldn't be read");
  }
};

const place = (...parts: unknown[]) => text(parts.filter(Boolean).join(', '));

/** The provider answered, and there is no such list. Anything else that goes wrong may work next time. */
export class NoSuchBoard extends Error {}

/** The provider was reached, but this list gave an error. That says something about the list, not about your connection. */
export class BadAnswer extends Error {}

/** The provider said "too many requests". Rolebook then leaves that provider alone until the next run. */
export class SlowDown extends Error {}

/** How gently each provider is read: lists at a time, and the pause after each one. Greenhouse limits visitors the most. */
export const PACE: Record<System, { width: number; pauseMs: number }> = {
  greenhouse: { width: 1, pauseMs: 1000 },
  lever: { width: 1, pauseMs: 1000 },
  ashby: { width: 3, pauseMs: 300 },
  workable: { width: 1, pauseMs: 1000 },
};

/** Lever keeps the requirements in separate lists beside the description. */
const leverText = (x: any) =>
  [
    x.descriptionPlain,
    ...(Array.isArray(x.lists) ? x.lists : []).map(
      (l: any) =>
        `${l?.text ?? ''}\n${String(l?.content ?? '')
          .replace(/<li>/g, '\n• ')
          .replace(/<[^<>]{0,200}>/g, ' ')}`,
    ),
    x.additionalPlain,
  ]
    .filter(Boolean)
    .join('\n\n');

/** Every opening on one board. */
export async function readBoard(system: System, board: string, get: GetJson = getJson): Promise<Opening[]> {
  const id = encodeURIComponent(bare(board));
  const load = async (url: string) => {
    const r = await get(url);
    if (r.status === 404) throw new NoSuchBoard('board not found; check the careers link');
    if (r.status === 429) throw new SlowDown();
    if (r.status !== 200) throw new BadAnswer(`the board answered HTTP ${r.status}`);
    return r.json ?? {};
  };
  const rows: {
    title: unknown;
    url: unknown;
    location: string | null;
    posted: unknown;
    remote: boolean;
    text?: () => string;
    textApi?: string;
  }[] = [];
  /** An error page can arrive marked as fine. Taking it for an empty list would close every job you saved from there. */
  const list = (v: unknown): any[] => {
    if (!Array.isArray(v)) throw new BadAnswer("the board's answer wasn't a list of jobs");
    return v;
  };
  if (system === 'greenhouse') {
    const api = `https://boards-api${eu(board)}.greenhouse.io/v1/boards/${id}/jobs`;
    for (const x of list((await load(api)).jobs))
      rows.push({
        textApi: /^\d+$/.test(String(x.id)) ? `${api}/${x.id}` : undefined,
        title: x.title,
        url: x.absolute_url,
        location: text(x.location?.name),
        posted: x.first_published ?? x.updated_at,
        remote: false,
      });
  } else if (system === 'lever') {
    for (const x of list(await load(`https://api${eu(board)}.lever.co/v0/postings/${id}?mode=json`)))
      rows.push({
        title: x.text,
        url: x.hostedUrl,
        location: text(x.categories?.location),
        posted: x.createdAt ? new Date(x.createdAt).toISOString() : null,
        remote: x.workplaceType === 'remote',
        text: () => leverText(x),
      });
  } else if (system === 'ashby') {
    // Unlisted Ashby jobs are meant to be reached by direct link only, so they are skipped.
    for (const x of list((await load(`https://api.ashbyhq.com/posting-api/job-board/${id}`)).jobs).filter(
      (x) => x.isListed !== false,
    ))
      // isRemote is also true for hybrid jobs, so the workplace type comes first.
      rows.push({
        title: x.title,
        url: x.jobUrl,
        location: text(x.location),
        posted: x.publishedAt,
        remote: x.workplaceType ? x.workplaceType === 'Remote' : Boolean(x.isRemote),
        text: () => String(x.descriptionPlain ?? ''),
      });
  } else {
    for (const x of list((await load(`https://apply.workable.com/api/v1/widget/accounts/${id}`)).jobs))
      rows.push({
        title: x.title,
        url: x.url,
        location: place(x.city, x.state, x.country),
        posted: x.published_on ?? x.created_at,
        remote: Boolean(x.telecommuting),
      });
  }
  return rows.flatMap((r) => {
    const title = text(r.title);
    const url = webUrl(r.url);
    return title && url
      ? [
          {
            title,
            url,
            location: r.location,
            posted_at: isoDate(r.posted),
            remote: r.remote,
            textApi: r.textApi,
            get text() {
              return r.text?.() || null;
            },
          },
        ]
      : [];
  });
}

/** The API address for one posting, for the systems that have one. Gives an exact "open or closed" answer. */
export function postingApi(link: string): { system: System; api: string; id: string } | null {
  const b = detectBoard(link);
  if (!b) return null;
  const u = new URL(link);
  const seg = u.pathname.split('/').filter(Boolean);
  const board = encodeURIComponent(bare(b.board));
  if (b.system === 'greenhouse') {
    const id = seg.includes('jobs') ? seg[seg.indexOf('jobs') + 1] : u.searchParams.get('token');
    return id && /^\d+$/.test(id)
      ? { system: b.system, api: `https://boards-api${eu(b.board)}.greenhouse.io/v1/boards/${board}/jobs/${id}`, id }
      : null;
  }
  const id = seg[1];
  if (!id || !/^[\w-]+$/.test(id)) return null;
  if (b.system === 'lever')
    return { system: b.system, api: `https://api${eu(b.board)}.lever.co/v0/postings/${board}/${id}`, id };
  if (b.system === 'ashby')
    return { system: b.system, api: `https://api.ashbyhq.com/posting-api/job-board/${board}`, id };
  return null;
}
