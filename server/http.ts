// The web server: the app's files, and a small JSON API that only the app itself may use.
import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { aboutFromAnswers, QUESTIONS } from './about.ts';
import { aiProblem } from './ai/claude.ts';
import { spentToday } from './spending.ts';
import { usage } from './usage.ts';
import { hostAllowed, originAllowed, signedIn, signIn } from './auth.ts';
import { config, ROOT } from './config.ts';
import { all, get } from './db.ts';
import { DEMO_RESUME_TEXT } from './demo-data.ts';
import { addCompany, deleteCompany, listCompanies } from './jobs/companies.ts';
import { toJobRow, text } from './jobs/format.ts';
import { checkPosting, saveVerdict } from './jobs/livecheck.ts';
import {
  addJobs,
  deleteContact,
  deleteJob,
  jobById,
  listContacts,
  listJobs,
  updateContact,
  updateJob,
} from './jobs/tracker.ts';
import { findPeople } from './outreach.ts';
import { letterDocx, letterHtml, resumeDocx, resumeHtml } from './resume/document.ts';
import { buildKit, kitFor, outdated } from './resume/kit.ts';
import { checkedDraft, layOutByRules, layOutWithClaude, toMarkdown } from './resume/layout.ts';
import { parseResume } from './resume/parse.ts';
import { checkLength, MOST_FILE_BYTES, tidy } from './resume/read.ts';
import { readSafely } from './resume/read-safely.ts';
import { startCompanyCheck, startEverything, startSearch } from './scheduler.ts';
import { saveSettingsForm, settingsForm } from './settings-edit.ts';
import {
  fileStatus,
  isProfileFile,
  loadProfile,
  parseSettings,
  PROFILE_FILES,
  readProfileFile,
  writeProfileFile,
  type ProfileFile,
} from './settings.ts';
import { listWork, startWork } from './work.ts';

const WEB = path.join(ROOT, 'web');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
/** The sign-in page and what it needs. Nothing here says anything about you. */
const PUBLIC = new Set(['/signin.html', '/signin.js', '/styles.css', '/icon.svg']);

const HEADERS = {
  // Only our own files run. Text from a posting can't turn into a script, a style or a request elsewhere.
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** What the system says when a file can't be written, in words that say what to do. Our own messages pass through. */
function inPlainWords(e: Error & { code?: string }): string {
  if (['ENOSPC', 'EDQUOT'].includes(e.code ?? '') || /disk is full/i.test(e.message))
    return "This computer's disk is full, so nothing was saved. Free some space, then try again.";
  if (['EACCES', 'EPERM', 'EROFS'].includes(e.code ?? '') || /readonly database/i.test(e.message))
    return "Rolebook isn't allowed to write to its folder, so nothing was saved. Check the permissions of the data and profile folders.";
  if (/database is locked/i.test(e.message))
    return "Another program is using Rolebook's database, such as a backup. Nothing was saved. Try again in a moment.";
  if (e.code?.startsWith('ERR_SQLITE') || e.code?.startsWith('E'))
    return 'Something went wrong while saving. Reload the page and try again.';
  return e.message;
}

function send(
  res: ServerResponse,
  status: number,
  type: string,
  body: string | Buffer,
  extra: Record<string, string> = {},
) {
  res.writeHead(status, { ...HEADERS, 'content-type': type, ...extra }).end(body);
}
const sendJson = (res: ServerResponse, body: unknown, status = 200) =>
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(body));

/** The bytes of a request. A form on another site can't send these types without the browser asking us first, and we never say yes. */
async function readBytes(req: IncomingMessage, type: string, most: number, tooLong: string): Promise<Buffer> {
  if ((req.headers['content-type'] ?? '').split(';')[0].trim() !== type) throw new HttpError(415, `Send ${type}.`);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    if ((size += c.length) > most) throw new HttpError(413, tooLong);
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readBody(req: IncomingMessage): Promise<Record<string, any>> {
  const bytes = await readBytes(req, 'application/json', 1_000_000, "That's too long.");
  try {
    const v = JSON.parse(bytes.toString('utf8') || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch {
    /* Reported below. */
  }
  throw new HttpError(400, "That request couldn't be read.");
}

const withAge = (row: ReturnType<typeof kitFor>) =>
  row && { ...row, outdated: Boolean(row.kit && outdated(row.kit, loadProfile().resume)) };

/** What the app shows on every screen. */
function state() {
  const { settings, resume, problems } = loadProfile();
  const spent = get<{ cost: number; calls: number }>(
    `SELECT COALESCE(SUM(cost_usd), 0) AS cost, COUNT(*) AS calls FROM runs WHERE created_at > datetime('now', '-30 days')`,
  )!;
  return {
    demo: config.demo,
    name: settings.name || resume?.name || '',
    school: settings.outreach.school,
    problems,
    aiProblem: aiProblem(),
    claudeAuth: config.claudeAuth,
    spent,
    jobs: listJobs(),
    contacts: listContacts(),
    companyCount: get<{ n: number }>('SELECT COUNT(*) AS n FROM companies WHERE hidden = 0')!.n,
    events: all('SELECT part, level, message, created_at FROM events ORDER BY id DESC LIMIT 40'),
    work: listWork(),
    schedule: {
      weekly: settings.search.weekly,
      companyCheck: settings.companyCheck,
      autopilot: settings.autopilot,
      spentToday: spentToday(),
      timezone: settings.timezone,
    },
  };
}

/** Check a file before saving it, so a typo is caught while you're still looking at it. */
function saveFile(file: ProfileFile, body: string) {
  if (file === 'settings') {
    const { problems } = parseSettings(body);
    if (problems.length) throw new HttpError(400, problems.join(' '));
  }
  if (file === 'resume') parseResume(body);
  writeProfileFile(file, body);
}

const needAi = () => {
  const problem = aiProblem();
  const setup = loadProfile().problems;
  if (setup.length) throw new HttpError(400, `Finish setup first. ${setup[0]}`);
  if (problem) throw new HttpError(400, problem);
};

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const [, , area, idText, action] = url.pathname.split('/');
  const route = `${req.method} ${area}${idText ? '/:id' : ''}${action ? `/${action}` : ''}`;
  const id = Number(idText);
  const numbered = ['jobs', 'contacts', 'companies'].includes(area);
  if (idText && numbered && !Number.isInteger(id)) throw new HttpError(404, 'Not found.');
  const job = () => {
    const found = jobById(id);
    if (!found) throw new HttpError(404, "That role isn't on the board any more.");
    return found;
  };
  if (route === 'POST resume-file')
    // The one request that carries a file. It's read in memory and never kept.
    return sendJson(res, {
      text: await readSafely(
        await readBytes(
          req,
          'application/octet-stream',
          MOST_FILE_BYTES,
          'That file is larger than 5 MB. Copy the text and paste it instead.',
        ),
      ),
    });
  const body = req.method === 'GET' ? {} : await readBody(req);
  const ok = (extra: object = {}) => sendJson(res, { ok: true, ...extra });

  switch (route) {
    case 'GET state':
      return sendJson(res, state());
    case 'GET export': {
      const data = {
        exported_at: new Date().toISOString(),
        jobs: all('SELECT * FROM jobs'),
        contacts: all('SELECT * FROM contacts'),
        companies: all('SELECT * FROM companies'),
      };
      return send(res, 200, 'application/json; charset=utf-8', JSON.stringify(data, null, 2), {
        'content-disposition': 'attachment; filename="rolebook-export.json"',
      });
    }

    case 'GET jobs/:id':
      return sendJson(res, {
        job: job(),
        kit: withAge(kitFor(id)),
        contacts: all('SELECT * FROM contacts WHERE job_id = ? ORDER BY id', id),
      });
    case 'POST jobs': {
      // The link is optional here, so a role someone told you about can go on the board too.
      const row = toJobRow({ ...body, url: body.url || 'https://example.com/' });
      if (!row) throw new HttpError(400, 'Add a company, a title, and a link that starts with http:// or https://.');
      const posting = String(body.posting_text ?? '').trim() || null;
      if (posting && posting.length > 60_000)
        throw new HttpError(400, 'That posting is too long to save. The most is 60,000 characters.');
      const { ids } = addJobs(
        [{ ...row, url: body.url ? row.url : null, posting_text: posting, posting_typed: posting ? 1 : 0 }],
        'you',
      );
      if (!ids.length) throw new HttpError(409, 'That role is already on your board.');
      return ok({ id: ids[0] });
    }
    case 'PATCH jobs/:id':
      job();
      updateJob(id, body);
      return ok();
    case 'DELETE jobs/:id':
      deleteJob(id);
      return ok();
    case 'POST jobs/:id/check': {
      const { url: link, title } = job();
      if (!link) throw new HttpError(400, 'Add a link to this role first.');
      const verdict = await checkPosting(link, title, loadProfile().settings.sources);
      saveVerdict(id, verdict);
      return ok({ status: verdict.status, reason: verdict.reason });
    }
    case 'POST jobs/:id/kit':
      needAi();
      void startWork(`kit-${id}`, 'resume', `Résumé for ${job().company}`, (p) => buildKit(id, p));
      return ok();
    case 'POST jobs/:id/people':
      needAi();
      void startWork(`people-${id}`, 'outreach', `People at ${job().company}`, () => findPeople(id));
      return ok();

    case 'PATCH contacts/:id':
      updateContact(id, body);
      return ok();
    case 'DELETE contacts/:id':
      deleteContact(id);
      return ok();

    case 'GET companies':
      return sendJson(res, { companies: listCompanies(loadProfile().settings.sources) });
    case 'POST companies':
      if (addCompany(text(body.name) ?? '', body.careers_url || null, true, true) === 'known')
        throw new HttpError(409, 'That company is already on the list.');
      return ok();
    case 'DELETE companies/:id':
      deleteCompany(id);
      return ok();

    case 'POST everything': {
      // Without Claude, this still finds jobs.
      const { settings, problems } = loadProfile();
      if (problems.length) throw new HttpError(400, `Finish setup first. ${problems[0]}`);
      startEverything(settings, true).catch(() => {}); // Already running; the page shows it.
      return ok();
    }
    case 'POST search':
      needAi();
      void startSearch();
      return ok();
    case 'POST company-check': {
      const { settings, problems } = loadProfile();
      if (problems.length) throw new HttpError(400, `Finish setup first. ${problems[0]}`);
      void startCompanyCheck(settings, true);
      return ok();
    }

    case 'GET setup':
      return sendJson(res, {
        usage: usage(),
        files: Object.fromEntries(
          (['resume', 'settings', 'about'] as const).map((f) => [
            f,
            { status: fileStatus(f), text: fileStatus(f) === 'example' ? '' : (readProfileFile(f) ?? '') },
          ]),
        ),
        form: settingsForm(config.demo),
        questions: QUESTIONS,
        sample: config.demo ? DEMO_RESUME_TEXT : null,
      });
    case 'PATCH settings':
      saveSettingsForm(body, config.demo);
      return ok();
    case 'POST about-draft':
      return sendJson(res, { text: aboutFromAnswers(body) });
    case 'POST resume-layout': {
      const original = tidy(checkLength(String(body.text ?? '')));
      if (!original) throw new HttpError(400, 'Add your résumé first.');
      if (body.with === 'claude' && aiProblem()) throw new HttpError(400, aiProblem()!);
      const draft =
        body.with === 'claude' ? await layOutWithClaude(original, loadProfile().settings) : layOutByRules(original);
      return sendJson(res, { original, ...checkedDraft(toMarkdown(draft), original) });
    }
    case 'POST resume-check':
      return sendJson(res, checkedDraft(String(body.markdown ?? ''), checkLength(String(body.original ?? ''))));
    case 'GET files/:id':
      if (!isProfileFile(idText)) break;
      return sendJson(res, { name: PROFILE_FILES[idText], text: readProfileFile(idText) ?? '' });
    case 'PUT files/:id':
      if (!isProfileFile(idText)) break;
      saveFile(idText, String(body.text ?? ''));
      return ok();
  }
  throw new HttpError(404, 'Not found.');
}

/** /documents/<job>/resume.docx, resume, letter.docx or letter */
function documents(res: ServerResponse, url: URL) {
  const [, , idText, name] = url.pathname.split('/');
  const kit = kitFor(Number(idText) || 0)?.kit;
  const letter = kit?.coverLetter;
  const isLetter = name?.startsWith('letter');
  if (!kit || !['resume', 'resume.docx', 'letter', 'letter.docx'].includes(name) || (isLetter && !letter))
    throw new HttpError(404, "That document isn't ready.");
  const { settings, resume: mine } = loadProfile();
  const size = settings.resume.pageSize as 'letter' | 'a4';
  // The way to reach you is always the current one, even on a résumé made before you changed it.
  const resume = { ...kit.resume, name: mine?.name ?? kit.resume.name, contact: mine?.contact ?? kit.resume.contact };
  if (!name.endsWith('.docx'))
    return send(res, 200, TYPES['.html'], isLetter ? letterHtml(resume, letter!, size) : resumeHtml(resume, size));
  // Employers see this name, so it says who you are and nothing about which kit it is.
  const file = `${resume.name} ${isLetter ? 'Cover Letter' : 'Resume'}.docx`;
  const ascii = file
    .normalize('NFKD')
    .replace(/[^\w .-]/g, '')
    .trim();
  send(
    res,
    200,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    isLetter ? letterDocx(resume, letter!, size) : resumeDocx(resume, size),
    {
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`,
    },
  );
}

function staticFile(res: ServerResponse, pathname: string) {
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  const type = TYPES[path.extname(name)];
  // web/, and the screens inside it. No other folder, and no name that starts with a dot, is ever looked up.
  if (!type || !/^(screens\/)?[a-z][\w-]*\.\w+$/.test(name) || !fs.existsSync(path.join(WEB, name)))
    throw new HttpError(404, 'Not found.');
  send(res, 200, type, fs.readFileSync(path.join(WEB, name)));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (!hostAllowed(req))
    throw new HttpError(
      403,
      'Rolebook only answers on localhost. To use another name, add it to ROLEBOOK_ALLOWED_HOSTS in .env.',
    );
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!['GET', 'HEAD'].includes(req.method ?? '') && !originAllowed(req))
    throw new HttpError(403, 'That request came from another site.');
  if (config.token && req.method === 'POST' && url.pathname === '/api/signin') {
    const r = signIn(req, String((await readBody(req)).token ?? ''));
    return send(
      res,
      r.status,
      'application/json',
      JSON.stringify({ ok: !r.error, error: r.error }),
      r.cookie ? { 'set-cookie': r.cookie } : {},
    );
  }
  if (!signedIn(req) && !PUBLIC.has(url.pathname)) {
    if (url.pathname === '/') return void res.writeHead(302, { location: '/signin.html' }).end();
    throw new HttpError(401, 'Sign in first.');
  }
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (!['GET', 'HEAD'].includes(req.method ?? '')) throw new HttpError(405, 'Not allowed.');
  if (url.pathname.startsWith('/documents/')) return documents(res, url);
  staticFile(res, url.pathname);
}

export const createServer = () =>
  http.createServer((req, res) => {
    handle(req, res).catch((e: Error) => {
      if (res.headersSent) return res.end();
      // Our own errors are written for people. They say what to fix, and hold no secrets.
      sendJson(res, { ok: false, error: inPlainWords(e) }, e instanceof HttpError ? e.status : 400);
    });
  });
