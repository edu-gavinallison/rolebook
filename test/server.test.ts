import './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { signedIn, signIn } from '../server/auth.ts';
import { config } from '../server/config.ts';
import { createServer } from '../server/http.ts';

const server = createServer();
let port = 0;
before(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
});
after(() => server.close());

type Reply = { status: number; headers: http.IncomingHttpHeaders; body: string };
const ask = (path: string, o: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) =>
  new Promise<Reply>((resolve, reject) => {
    const body = o.body === undefined ? '' : JSON.stringify(o.body);
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: o.method ?? 'GET',
        headers: {
          host: `localhost:${port}`,
          ...(o.method && o.method !== 'GET'
            ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) }
            : {}),
          ...o.headers,
        },
      },
      (res) => {
        let answer = '';
        res
          .on('data', (d) => (answer += d))
          .on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: answer }));
      },
    );
    req.on('error', reject).end(body);
  });
const add = { method: 'POST', body: { company: 'Acme', title: 'Analyst', url: 'https://acme.example/1' } };

test('the app and its files are served with a strict policy', async () => {
  const page = await ask('/');
  assert.equal(page.status, 200);
  assert.match(String(page.headers['content-security-policy']), /script-src 'self'/);
  assert.doesNotMatch(String(page.headers['content-security-policy']), /unsafe/);
  assert.doesNotMatch(
    page.body,
    /<script(?![^>]*src=)|<style|\sstyle=|\son\w+=/,
    'nothing inline, or the policy would block it',
  );
});

test('only files in web/ can be read', async () => {
  for (const path of [
    '/../.env',
    '/%2e%2e/.env',
    '/..%2f.env',
    '/.env',
    '/web/app.js',
    '/screens/../../.env',
    '/screens/',
    '/other/today.js',
    '/server/config.ts',
    '/package.json',
    '//etc/passwd',
  ])
    assert.equal((await ask(path)).status, 404, path);
  assert.equal((await ask('/api/files/..%2f..%2f.env')).status, 404);
  assert.equal((await ask('/api/files/constructor')).status, 404);
});

test('every file the pages ask for is served', async () => {
  const wanted = ['/index.html', '/signin.html'];
  for (const file of wanted) {
    const { status, body } = await ask(file);
    assert.equal(status, 200, file);
    const links = [...body.matchAll(/(?:src|href)="(\/[\w./-]+)"|from '(\.[^']+)'/g)].map(
      (m) => m[1] ?? new URL(m[2], `http://x${file}`).pathname,
    );
    for (const l of links) if (l !== '/' && !wanted.includes(l)) wanted.push(l);
  }
  assert.ok(wanted.includes('/screens/setup.js'), wanted.join(' '));
});

test('other websites cannot use the server through your browser', async () => {
  assert.equal(
    (await ask('/api/state', { headers: { host: 'evil.example' } })).status,
    403,
    'a name that was pointed at this computer',
  );
  assert.equal((await ask('/api/jobs', { ...add, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await ask('/api/jobs', { ...add, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  assert.equal((await ask('/api/jobs', { ...add, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await ask('/api/jobs', { ...add, headers: { origin: `http://localhost:${port}` } })).status, 200);
});

test('roles can be added, changed, exported and deleted', async () => {
  assert.equal((await ask('/api/jobs', add)).status, 409, 'already added above');
  assert.equal((await ask('/api/jobs', { method: 'POST', body: { company: 'Acme' } })).status, 400);
  const { id } = JSON.parse(
    (await ask('/api/jobs', { method: 'POST', body: { company: 'No Link', title: 'Clerk', posting_text: 'Hello' } }))
      .body,
  );
  assert.equal(
    (await ask(`/api/jobs/${id}`, { method: 'PATCH', body: { stage: 'to_apply', notes: 'Call first' } })).status,
    200,
  );
  const { job } = JSON.parse((await ask(`/api/jobs/${id}`)).body);
  assert.deepEqual([job.url, job.stage, job.notes, job.posting_text], [null, 'to_apply', 'Call first', 'Hello']);
  assert.match((await ask('/api/export')).body, /No Link/);
  assert.equal((await ask(`/api/jobs/${id}`, { method: 'DELETE', body: {} })).status, 200);
  assert.equal((await ask(`/api/jobs/${id}`)).status, 404);
  assert.equal((await ask('/api/jobs/1/submit', { method: 'POST', body: {} })).status, 404, 'there is no way to apply');
});

test('AI work waits for setup, and a broken settings file is not saved', async () => {
  const search = await ask('/api/search', { method: 'POST', body: {} });
  assert.equal(search.status, 400);
  assert.match(search.body, /Finish setup first/);
  assert.match(
    (await ask('/api/files/settings', { method: 'PUT', body: { text: '{ "nope": 1 }' } })).body,
    /isn't a setting/,
  );
  assert.equal(JSON.parse((await ask('/api/files/settings')).body).text, '');
});

test('with a token set, everything but the sign-in page needs it', async () => {
  const token = 'a-long-test-token-123';
  config.token = token;
  try {
    assert.equal((await ask('/')).headers.location, '/signin.html');
    for (const path of ['/api/state', '/api/export', '/documents/1/resume', '/app.js'])
      assert.equal((await ask(path)).status, 401, path);
    assert.equal((await ask('/signin.html')).status, 200);
    assert.equal((await ask('/api/signin', { method: 'POST', body: { token: 'wrong' } })).status, 401);
    const ok = await ask('/api/signin', { method: 'POST', body: { token } });
    const cookie = String(ok.headers['set-cookie']);
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    assert.ok(!cookie.includes(token));
    assert.equal((await ask('/api/state', { headers: { cookie: cookie.split(';')[0] } })).status, 200);
    assert.equal((await ask('/api/state', { headers: { cookie: 'rolebook_session=guess' } })).status, 401);
  } finally {
    config.token = '';
  }
});

test('guessing the token is slowed down', () => {
  const from = (remoteAddress: string) =>
    ({ headers: {}, socket: { remoteAddress } }) as unknown as http.IncomingMessage;
  const guess = (t: string, now: number, ip = '192.168.1.9') => signIn(from(ip), t, 'the-right-token-000', now).status;
  for (let i = 0; i < 5; i++) assert.equal(guess('no', 1000), 401);
  assert.equal(guess('the-right-token-000', 2000), 429);
  assert.equal(guess('the-right-token-000', 2000, '192.168.1.10'), 200, 'someone else guessing does not lock you out');
  assert.equal(guess('the-right-token-000', 62_000), 200);
  for (let i = 0; i < 5; i++) guess('no', 1000, `2001:db8:1:1::${i}`);
  assert.equal(guess('no', 2000, '2001:db8:1:1::99'), 429, 'one device with many IPv6 addresses counts once');
});

test('a token works only on the sign-in page, where guesses are counted', () => {
  assert.ok(
    !signedIn(
      { headers: { authorization: 'Bearer the-right-token-000' } } as http.IncomingMessage,
      'the-right-token-000',
    ),
  );
});

test(
  'the database and its side files are private, even in a folder that is not',
  { skip: process.platform === 'win32' },
  () => {
    for (const f of ['rolebook.db', 'rolebook.db-wal', 'rolebook.db-shm'])
      assert.equal(fs.statSync(path.join(config.dataDir, f)).mode & 0o077, 0, f);
  },
);

test('a résumé can be uploaded only by the app itself, and is not kept', async () => {
  const send = (headers: Record<string, string>) =>
    ask('/api/resume-file', {
      method: 'POST',
      body: 'A made-up résumé with enough words in it to count as one, for this test.',
      headers,
    });
  assert.equal((await send({})).status, 415, 'a form cannot send it');
  assert.equal(
    (await send({ 'content-type': 'application/octet-stream', origin: 'https://evil.example' })).status,
    403,
  );
  const ok = await send({ 'content-type': 'application/octet-stream' });
  assert.match(JSON.parse(ok.body).text, /enough words/);
  assert.equal(JSON.parse((await ask('/api/setup')).body).files.resume.status, 'missing');
});
