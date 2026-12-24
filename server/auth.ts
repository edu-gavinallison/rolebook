// Who may talk to the server.
//
// On this computer only (the default) there is no password, so two checks stop other websites you visit from reaching
// it through your browser: the Host header must be a name we expect, and a change must come from our own pages.
// With ROLEBOOK_TOKEN set, everyone signs in once and keeps a cookie. The cookie is made from the token, never the token
// itself, so changing the token signs every device out.
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { config, isLoopback } from './config.ts';

const COOKIE = 'rolebook_session';
const sha = (s: string) => crypto.createHash('sha256').update(s).digest();
/** Compare without revealing, through timing, how much of the value was right. */
const same = (a: string, b: string) => crypto.timingSafeEqual(sha(a), sha(b));
export const sessionValue = (token: string) => crypto.createHmac('sha256', token).update('rolebook session v1').digest('base64url');

/** Host header without its port, e.g. "localhost:4321" → "localhost". */
const hostName = (host: string) => host.toLowerCase().replace(/:\d+$/, '');

export function hostAllowed(req: IncomingMessage, c: Pick<typeof config, 'token' | 'host' | 'allowedHosts'> = config): boolean {
  const name = hostName(req.headers.host ?? '');
  if (!name) return false;
  // With a token, a page that tricks its way to this address still has no cookie, so other names are fine.
  return isLoopback(name) || c.allowedHosts.includes(name) || Boolean(c.token);
}

/** A change must be sent by our own page: browsers add Origin to these requests and pages can't fake it. */
export function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === undefined || req.headers['sec-fetch-site'] === 'same-origin';
  try {
    return new URL(origin).host.toLowerCase() === (req.headers.host ?? '').toLowerCase();
  } catch {
    return false;
  }
}

export function signedIn(req: IncomingMessage, token = config.token): boolean {
  if (!token) return true;
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (bearer && same(bearer.trim(), token)) return true;
  const cookie = (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  return Boolean(cookie) && same(cookie!.slice(COOKIE.length + 1), sessionValue(token));
}

const MAX_TRIES = 5;
const WAIT_MS = 60_000;
let tries = 0;
let blockedUntil = 0;

/** Check a typed token. Five wrong tries, then a minute's wait for everyone. */
export function signIn(req: IncomingMessage, typed: string, token = config.token, now = Date.now()): { status: number; error?: string; cookie?: string } {
  if (now < blockedUntil) return { status: 429, error: `Too many tries. Wait ${Math.ceil((blockedUntil - now) / 1000)} seconds.` };
  if (!same(typed.trim(), token)) {
    if (++tries >= MAX_TRIES) {
      tries = 0;
      blockedUntil = now + WAIT_MS;
    }
    return { status: 401, error: "That isn't the token. Check ROLEBOOK_TOKEN in your .env file." };
  }
  tries = 0;
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return { status: 200, cookie: `${COOKIE}=${sessionValue(token)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict${secure}` };
}
