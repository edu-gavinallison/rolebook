import './setup.ts';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { after, before } from 'node:test';
import {
  checkPosting,
  embeddedPosting,
  htmlToText,
  isJobList,
  judgePage,
  movedToList,
} from '../server/jobs/livecheck.ts';
import { checkUrl, fetchText, isPublicAddress, robotsAllows, testing } from '../server/net.ts';

const body = `<h1>Data Analyst</h1><p>${'You will study how work is done and write it down. '.repeat(20)}</p>`;
const judge = (over: object) =>
  judgePage(
    {
      requested: 'https://a.example/jobs/7',
      final: 'https://a.example/jobs/7',
      status: 200,
      html: body,
      title: 'Data Analyst',
      ...over,
    },
    new Date('2027-03-01'),
  );

test('a page is judged open, closed or unclear', () => {
  assert.equal(judge({}).status, 'live');
  assert.equal(judge({ status: 404 }).status, 'closed');
  assert.equal(judge({ status: 403 }).status, 'unverified');
  assert.equal(judge({ final: 'https://a.example/careers' }).status, 'closed');
  assert.equal(judge({ html: `${body}<p>This position has been filled.</p>` }).status, 'closed');
  assert.equal(judge({ html: `${body}<p>Open until the position is filled.</p>` }).status, 'live');
  assert.equal(judge({ html: '<div id="app"></div>' }).status, 'unverified');
  assert.equal(judge({ title: 'Pastry Chef' }).status, 'unverified');
  assert.equal(
    judge({
      html: `<script type="application/ld+json">{"@type":"JobPosting","title":"Data Analyst","validThrough":"2027-01-01"}</script>${body}`,
    }).status,
    'closed',
  );
});

test('a tidy redirect is not mistaken for a general page', () => {
  assert.ok(!movedToList('https://a.example/jobs/7', 'https://a.example/jobs/7/?utm_source=x'));
  assert.ok(!movedToList('https://a.example/j/7', 'https://a.example/jobs/data-analyst-7'));
  assert.ok(movedToList('https://a.example/jobs/7', 'https://a.example/jobs?error=true'));
});

test('HTML becomes readable text without scripts', () => {
  assert.equal(
    htmlToText('<style>x{}</style><p>Fish &amp; chips&#33;</p><ul><li>One</li></ul><script>bad()</script>'),
    'Fish & chips!\n\n• One',
  );
});

test('text that looks like a tag survives, and unfinished or hidden parts do not', () => {
  assert.equal(htmlToText('Teams < 10 people<br>Pay > $20 <!-- a > b --><b>ok</b>'), 'Teams < 10 people\nPay > $20 ok');
  assert.equal(htmlToText('<p>Kept</p><script>var a = "</p>";'), 'Kept');
});

test('a hostile page or robots.txt cannot freeze Rolebook', () => {
  const start = performance.now();
  const fill = (s: string) => s.repeat(Math.ceil((3 * 1024 * 1024) / s.length));
  for (const s of [
    '<div ',
    '<',
    '</',
    '<!--',
    '<script>',
    '<script',
    '<svg><script>',
    '<script type="application/ld+json">',
    '<script application/ld+json ',
    '&',
    '&#',
    ' ',
    '\n ',
    '<br> ',
  ]) {
    htmlToText(fill(s));
    embeddedPosting(fill(s));
    judge({ html: fill(s) });
  }
  robotsAllows(`User-agent: *\nDisallow: /${'*a'.repeat(200_000)}$`, `/${'a'.repeat(2000)}b`);
  robotsAllows(`User-agent: *\n${' '.repeat(400_000)}x`, '/a');
  assert.ok(performance.now() - start < 15_000, `took ${Math.round(performance.now() - start)} ms`);
});

test('a list of jobs is not a posting', async () => {
  for (const link of [
    'https://jobs.lever.co/acme',
    'https://jobs.ashbyhq.com/acme',
    'https://boards.greenhouse.io/acme',
    'https://a.example/careers',
    'https://a.example/jobs/?team=ops',
  ])
    assert.ok(isJobList(link), link);
  for (const link of [
    'https://jobs.lever.co/acme/1b2c3d4e-0000-4000-8000-000000000000',
    'https://boards.greenhouse.io/acme/jobs/123',
    'https://a.example/careers?gh_jid=123',
    'https://a.example/jobs/data-analyst',
  ])
    assert.ok(!isJobList(link), link);
  const verdict = await checkPosting('https://jobs.lever.co/acme', 'Electrician', {
    greenhouse: true,
    lever: true,
    ashby: true,
    workable: false,
  });
  assert.equal(verdict.status, 'unverified');
  assert.match(verdict.reason, /list of jobs/);
});

test('only public addresses count as public', () => {
  for (const ip of [
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    'fe80::1',
    'fd00::1',
    '2002:7f00:1::',
    '64:ff9b::7f00:1',
    'nonsense',
  ])
    assert.ok(!isPublicAddress(ip), ip);
  for (const ip of ['1.1.1.1', '93.184.215.14', '2606:4700::1111']) assert.ok(isPublicAddress(ip), ip);
});

test('links to private places are refused however they are written', async () => {
  for (const link of [
    'http://127.0.0.1/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest',
    'file:///etc/passwd',
    'http://user:pw@a.example/',
    'http://a.example:8080/',
  ])
    assert.throws(() => checkUrl(link), Error, link);
  await assert.rejects(
    fetchText('http://localhost/'),
    /private addresses/,
    'a name that points here is caught when connecting',
  );
});

test('robots.txt rules are followed', () => {
  const robots =
    'User-agent: *\nDisallow: /private\nAllow: /private/jobs\nDisallow: /*.pdf$\n\nUser-agent: rolebook\nUser-agent: other\nDisallow: /all';
  assert.ok(
    robotsAllows(robots, '/private') && !robotsAllows(robots, '/all/x'),
    'a group that names Rolebook replaces the general one',
  );
  const general = robots.split('\n\n')[0];
  assert.ok(!robotsAllows(general, '/private/x'));
  assert.ok(robotsAllows(general, '/private/jobs/1'), 'the longer rule wins');
  assert.ok(!robotsAllows(general, '/a.pdf') && robotsAllows(general, '/a.pdf?x'));
  assert.ok(robotsAllows('User-agent: *\nDisallow:', '/anything'));
});

let server: http.Server;
let base = '';
let robots = '';
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/robots.txt') return res.end(robots);
    if (req.url === '/moved') return res.writeHead(302, { location: '/careers' }).end();
    if (req.url === '/to-hidden') return res.writeHead(302, { location: '/hidden/2' }).end();
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
    if (req.url === '/inside') return res.writeHead(302, { location: 'file:///etc/passwd' }).end();
    if (req.url === '/huge') return res.end('x'.repeat(4 * 1024 * 1024));
    if (req.url === '/jobs/9') return res.writeHead(404).end();
    res.setHeader('content-type', 'text/html');
    res.end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('postings are checked over a real connection', async () => {
  testing.allowPrivate = true;
  try {
    const sources = { greenhouse: true, lever: true, ashby: true, workable: false };
    const check = async (path: string) => (await checkPosting(base + path, 'Data Analyst', sources)).status;
    robots = 'User-agent: *\nDisallow: /hidden';
    assert.equal(await check('/jobs/7'), 'live');
    assert.equal(await check('/jobs/9'), 'closed');
    assert.equal(await check('/moved'), 'closed');
    assert.equal(await check('/hidden/1'), 'unverified');
    assert.equal(await check('/to-hidden'), 'unverified', 'the rules count after a redirect too');
    await assert.rejects(fetchText(`${base}/loop`), /redirects too many/);
    await assert.rejects(fetchText(`${base}/inside`), /Only http/);
    await assert.rejects(fetchText(`${base}/huge`), /too large/);
  } finally {
    testing.allowPrivate = false;
  }
});
