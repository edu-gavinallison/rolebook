// Every request Rolebook makes to the web goes through here. Links come from search results and job boards, so
// they are treated as untrusted: only public http(s) addresses, checked again at each redirect and at the moment of
// connecting (so a name can't point somewhere safe first and somewhere private later).
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import { config } from './config.ts';

export const USER_AGENT = 'Rolebook/0.1 (personal job search helper)';
const ROBOT_NAME = 'rolebook';
const MAX_PAGE = 3 * 1024 * 1024;
const MAX_ROBOTS = 500 * 1024;
const MAX_REDIRECTS = 5;

/** Tests talk to a server on this computer; nothing else should turn this on. */
export const testing = { allowPrivate: false };

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(ip, bits, 'ipv4');

/** Is this address on the open internet, rather than this computer or a home or office network? */
export function isPublicAddress(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return !blocked.check(ip, 'ipv4');
  // Only the global IPv6 range, minus the prefixes that wrap an IPv4 address or are set aside for documentation.
  if (kind === 6)
    return (
      /^[23]/i.test(ip) && ip.split(':')[0].length === 4 && !/^(2002|2001:0{0,3}:|2001::|2001:0?db8|3fff)/i.test(ip)
    );
  return false;
}

/** The link as a URL, or an error saying why it isn't allowed. */
export function checkUrl(link: string): URL {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Error("That isn't a web address.");
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http and https links can be opened.');
  if (url.username || url.password) throw new Error("Links that contain a sign-in aren't allowed.");
  if (testing.allowPrivate) return url;
  if (url.port && !['80', '443'].includes(url.port)) throw new Error("Links to unusual ports aren't allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error("Links to private addresses aren't allowed.");
  return url;
}

/** DNS lookup that refuses private addresses. Node calls it as part of connecting. */
const safeLookup: net.LookupFunction = (hostname, options, done) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return done(err, '', 4);
    if (!testing.allowPrivate && addresses.some((a) => !isPublicAddress(a.address)))
      return done(new Error("Links to private addresses aren't allowed."), '', 4);
    if ((options as dns.LookupOptions).all) return (done as any)(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
};

export interface Page {
  status: number;
  url: string;
  body: string;
}

function requestOnce(
  url: URL,
  accept: string,
  timeoutMs: number,
  maxBytes: number,
): Promise<{ status: number; location?: string; body: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': USER_AGENT, accept, 'accept-encoding': 'gzip, br', 'accept-language': 'en' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return resolve({ status, location: res.headers.location, body: '' });
        }
        const encoding = res.headers['content-encoding'];
        const stream =
          encoding === 'gzip'
            ? res.pipe(zlib.createGunzip())
            : encoding === 'br'
              ? res.pipe(zlib.createBrotliDecompress())
              : res;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (c: Buffer) => {
          // Counted after unpacking, so a small file can't unpack into a huge one.
          if ((size += c.length) > maxBytes) {
            req.destroy();
            return reject(new Error('That page is too large to read.'));
          }
          chunks.push(c);
        });
        stream.on('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8') }));
        stream.on('error', reject);
        res.on('error', reject);
      },
    );
    req.on('error', reject);
  });
}

/** Fetch a page or API answer. Throws when the address isn't allowed or can't be reached. */
export async function fetchText(
  link: string,
  opts: {
    accept?: string;
    timeoutMs?: number;
    maxBytes?: number;
    /** Check each site's robots.txt first, including any site the link sends on to. */
    askFirst?: boolean;
  } = {},
): Promise<Page> {
  if (config.demo) throw new Error('The demo never uses the network.');
  let url = checkUrl(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (opts.askFirst) {
      const answer = await robotsAnswer(url.href);
      if (answer !== 'yes')
        throw new Error(
          answer === 'no' ? 'the site asks programs not to read this page' : "the site can't be reached right now",
        );
    }
    const res = await requestOnce(
      url,
      opts.accept ?? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      opts.timeoutMs ?? 20_000,
      opts.maxBytes ?? MAX_PAGE,
    );
    if (!res.location) return { status: res.status, url: url.href, body: res.body };
    url = checkUrl(new URL(res.location, url).href);
  }
  throw new Error('That link redirects too many times.');
}

// ───────── robots.txt ─────────

/** Does a robots.txt path match? "*" stands for anything and "$" for the end. Takes the first fit each time, so it can't be made slow. */
function ruleMatches(rule: string, pathname: string): boolean {
  const toEnd = rule.endsWith('$');
  const [first, ...rest] = (toEnd ? rule.slice(0, -1) : rule).split('*');
  if (!pathname.startsWith(first)) return false;
  let at = first.length;
  for (const [i, part] of rest.entries()) {
    const found = toEnd && i === rest.length - 1 ? pathname.length - part.length : pathname.indexOf(part, at);
    if (found < at || !pathname.startsWith(part, found)) return false;
    at = found + part.length;
  }
  return !toEnd || at === pathname.length;
}

/** Does this robots.txt let Rolebook read the path? The longest matching rule wins, and a tie goes to Allow. */
export function robotsAllows(robots: string, pathname: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.split('#', 1)[0];
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      if (groups.length && value) groups.at(-1)!.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(ROBOT_NAME));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const matches = rules.filter((r) => ruleMatches(r.path, pathname));
  matches.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return matches[0]?.allow ?? true;
}

const robotsCache = new Map<string, { at: number; text: string | null }>();

/** An answer is kept for a day. "Couldn't ask" is only kept for ten minutes, because it says nothing about the site. */
const KEEP_MS = 24 * 3_600_000;
const KEEP_FAILURE_MS = 10 * 60_000;

/** Ask the site's robots.txt before reading one of its pages. No file means yes; a server error means not now. */
export async function robotsAnswer(link: string): Promise<'yes' | 'no' | 'not now'> {
  const url = checkUrl(link);
  let entry = robotsCache.get(url.origin);
  if (!entry || Date.now() - entry.at > (entry.text === null ? KEEP_FAILURE_MS : KEEP_MS)) {
    let text: string | null = null;
    try {
      const r = await fetchText(`${url.origin}/robots.txt`, {
        accept: 'text/plain,*/*',
        timeoutMs: 10_000,
        maxBytes: MAX_ROBOTS,
      });
      text = r.status === 200 ? r.body : r.status >= 500 || r.status === 429 ? null : '';
    } catch {
      /* Unreachable: treated as "not now". */
    }
    entry = { at: Date.now(), text };
    robotsCache.set(url.origin, entry);
  }
  if (entry.text === null) return 'not now';
  return robotsAllows(entry.text, url.pathname + url.search) ? 'yes' : 'no';
}
