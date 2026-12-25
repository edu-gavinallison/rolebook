// The daily check when something changes or goes wrong: no connection, new settings, odd answers.
import { dir } from './setup.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';
import { all, get, run } from '../server/db.ts';
import { detectBoard } from '../server/jobs/boards.ts';
import { checkCompanies } from '../server/jobs/companies.ts';
import { matches, yearsRequired } from '../server/jobs/fit.ts';
import { judgePage, saveVerdict } from '../server/jobs/livecheck.ts';
import { addJobs, deleteJob, jobById, updateJob } from '../server/jobs/tracker.ts';
import { DEFAULTS, type Settings } from '../server/settings.ts';

let settings: Settings;
beforeEach(() => {
  for (const t of ['companies', 'jobs', 'skipped', 'events', 'kv']) run(`DELETE FROM ${t}`);
  settings = structuredClone(DEFAULTS);
  settings.companyCheck.starterList = false;
  settings.search.roles = ['Baker'];
  settings.companies = [{ name: 'Acme Bread', careersUrl: 'https://jobs.lever.co/acme' }];
});
const lever = (...jobs: { title: string; descriptionPlain?: string }[]) => ({
  status: 200,
  json: jobs.map((j, i) => ({ text: j.title, hostedUrl: `https://jobs.lever.co/acme/${i}`, ...j })),
});
const checked = () => get('SELECT last_checked_at FROM companies').last_checked_at;
const messages = () => all('SELECT message FROM events').map((e) => e.message);

test('a list that could not be reached is still due', async () => {
  const offline = async () => {
    throw new Error('getaddrinfo ENOTFOUND');
  };
  await checkCompanies(settings, { get: offline });
  assert.equal(checked(), null);
  assert.equal((await checkCompanies(settings, { get: async () => lever({ title: 'Baker' }) })).added, 1);
});

test('with no connection, the check stops early and says so', async () => {
  settings.companies = Array.from({ length: 40 }, (_, i) => ({
    name: `Acme ${i}`,
    careersUrl: `https://jobs.lever.co/acme${i}`,
  }));
  let asked = 0;
  await checkCompanies(settings, {
    get: async () => {
      asked++;
      throw new Error('offline');
    },
  });
  assert.equal(asked, 5);
  assert.ok(messages().some((m) => /internet connection/.test(m)));
});

test('a list that does not exist is not asked for again every day', async () => {
  await checkCompanies(settings, { get: async () => ({ status: 404, json: null }) });
  assert.ok(checked());
});

test('a few broken lists do not keep the others from being read, on any day', async () => {
  settings.companies = Array.from({ length: 30 }, (_, i) => ({
    name: `Acme ${i}`,
    careersUrl: `https://jobs.lever.co/acme${i}`,
  }));
  const broken = (url: string) => Number(url.match(/acme(\d+)/)![1]) < 8;
  for (const failure of [403, 500, 'timeout']) {
    run('DELETE FROM companies');
    run('DELETE FROM events');
    const board = async (url: string) => {
      if (!broken(url)) return lever({ title: 'Baker' });
      if (failure === 'timeout') throw new Error('timed out');
      return { status: failure as number, json: null };
    };
    // The first day may stop early. After that the broken ones wait at the end of the line.
    const read = [];
    for (let day = 0; day < 3; day++)
      read.push((await checkCompanies(settings, { get: board, now: new Date(Date.now() + day * 86_400_000) })).read);
    assert.deepEqual(read.slice(1), [22, 22], String(failure));
    if (failure !== 'timeout') assert.ok(!messages().some((m) => /internet connection/.test(m)));
  }
});

test('an error page marked as fine does not close saved jobs', async () => {
  await checkCompanies(settings, { get: async () => lever({ title: 'Baker' }) });
  for (const json of [{}, { error: 'oops' }, 'busy', null]) {
    run('UPDATE companies SET last_checked_at = NULL');
    assert.equal((await checkCompanies(settings, { get: async () => ({ status: 200, json }) })).failed, 1);
    assert.equal(get('SELECT stage FROM jobs').stage, 'new', JSON.stringify(json));
  }
  await checkCompanies(settings, { get: async () => lever() });
  assert.equal(get('SELECT stage FROM jobs').stage, 'closed', 'an empty list is an answer');
});

test('adding a closed role again keeps what is new, and what was there', () => {
  const row = {
    company: 'Q',
    title: 'Baker',
    url: null,
    location: null,
    work_mode: null,
    salary: null,
    posted_at: null,
  };
  const [id] = addJobs([{ ...row, url: 'https://q.example/1', posting_text: 'Old', posting_typed: 1 }], 'you').ids;
  updateJob(id, { stage: 'closed' });
  addJobs([{ ...row, posting_text: 'Found', url: 'https://q.example/2' }], 'search');
  assert.equal(jobById(id)!.posting_text, 'Old', 'text you pasted is not replaced by a check');
  assert.equal(jobById(id)!.url, 'https://q.example/2');
  updateJob(id, { stage: 'closed' });
  addJobs([{ ...row, location: 'Leeds', posting_text: 'New', posting_typed: 1 }], 'you');
  const j = jobById(id)!;
  assert.deepEqual([j.stage, j.posting_text, j.location, j.url], ['new', 'New', 'Leeds', 'https://q.example/2']);
});

test('the number of a deleted role is never used again', () => {
  const add = (company: string) =>
    addJobs(
      [{ company, title: 'Baker', url: null, location: null, work_mode: null, salary: null, posted_at: null }],
      'you',
    ).ids[0];
  const first = add('One');
  deleteJob(first);
  const second = add('Two');
  assert.equal(second, first + 1);
  run('DELETE FROM jobs');
  assert.equal(add('Three'), second + 1);
});

test('a provider that only gives errors is left alone, and the connection is not blamed', async () => {
  settings.companies = Array.from({ length: 60 }, (_, i) => ({
    name: `Acme ${i}`,
    careersUrl: `https://jobs.lever.co/acme${i}`,
  }));
  let asked = 0;
  await checkCompanies(settings, { get: async () => ({ status: (asked++, 503), json: null }) });
  assert.equal(asked, 20);
  assert.ok(messages().some((m) => /Lever only gave errors/.test(m)));
  assert.ok(!messages().some((m) => /internet connection/.test(m)));
});

test('new job titles are looked for straight away', async () => {
  const board = async () => lever({ title: 'Baker' }, { title: 'Gardener' });
  assert.equal((await checkCompanies(settings, { get: board })).added, 1);
  settings.search.roles = ['Gardener'];
  assert.equal((await checkCompanies(settings, { get: board, everyone: true })).added, 1);
});

test('jobs left out for their level come back when the level changes', async () => {
  const board = async () => lever({ title: 'Baker', descriptionPlain: 'We want 5+ years of experience.' });
  assert.equal((await checkCompanies(settings, { get: board })).added, 0);
  settings.filter.maxYears = 6;
  assert.equal((await checkCompanies(settings, { get: board })).added, 1);
});

test('a role you deleted stays away when settings change', async () => {
  const board = async () => lever({ title: 'Baker' });
  await checkCompanies(settings, { get: board });
  const { deleteJob } = await import('../server/jobs/tracker.ts');
  deleteJob(get('SELECT id FROM jobs').id);
  settings.search.roles = ['Baker', 'Gardener'];
  assert.equal((await checkCompanies(settings, { get: board })).added, 0);
});

test('pressing the button again too soon says why nothing happened', async () => {
  const board = async () => lever({ title: 'Baker' });
  await checkCompanies(settings, { get: board, everyone: true });
  await checkCompanies(settings, { get: board, everyone: true });
  assert.match(messages().at(-1), /last 6 hours/);
});

test('jobs shown on the employer’s own site are read too, so their level is checked', async () => {
  settings.companies = [{ name: 'Own Site', careersUrl: 'https://job-boards.greenhouse.io/own' }];
  const list = [1, 2].map((id) => ({ id, title: 'Baker', absolute_url: `https://own.example/careers?gh_jid=${id}` }));
  await checkCompanies(settings, {
    get: async (url) => ({
      status: 200,
      json: url.endsWith('/1')
        ? { content: 'You need 9+ years of experience.' }
        : url.endsWith('/2')
          ? { content: 'You will learn on the job.' }
          : { jobs: list },
    }),
  });
  const kept = all('SELECT url, posting_text FROM jobs');
  assert.equal(kept.length, 1);
  assert.match(kept[0].posting_text, /learn on the job/);
});

test('a link written wrongly is not a board, and does not stop anything', () => {
  assert.equal(detectBoard('https://jobs.ashbyhq.com/%E0%A4%A/1'), null);
});

test('text you pasted is never replaced by a check', () => {
  const [id] = addJobs(
    [
      {
        company: 'A',
        title: 'Baker',
        url: 'https://a.example/1',
        location: null,
        work_mode: null,
        salary: null,
        posted_at: null,
      },
    ],
    'you',
  ).ids;
  saveVerdict(id, { status: 'live', reason: 'Open', text: 'From the site' });
  assert.equal(jobById(id)!.posting_text, 'From the site');
  updateJob(id, { posting_text: 'The full text I pasted' });
  saveVerdict(id, { status: 'live', reason: 'Open', text: 'Cookie notice' });
  assert.equal(jobById(id)!.posting_text, 'The full text I pasted');
});

test('text too long to save is refused, not cut', () => {
  const [id] = addJobs(
    [{ company: 'B', title: 'Baker', url: null, location: null, work_mode: null, salary: null, posted_at: null }],
    'you',
  ).ids;
  updateJob(id, { notes: 'x'.repeat(9000) });
  assert.equal(jobById(id)!.notes!.length, 9000);
  assert.throws(() => updateJob(id, { notes: 'x'.repeat(20_001) }), /too long/);
});

test('American towns with foreign names are kept, and Latin America is not America', () => {
  settings.filter.earlyCareer = false;
  const ok = (location: string, remote: boolean, wanted: string) => {
    settings.search.locations = [wanted];
    return matches({ title: 'Baker', location, remote }, settings);
  };
  for (const town of ['Dublin, OH', 'Athens, GA', 'Vancouver, WA', 'Dublin, Ohio', 'Dublin, CA'])
    assert.ok(ok(town, true, 'Remote (US)'), town);
  for (const place of ['Dublin, Ireland', 'Berlin, DE', 'Bangalore, IN', 'Toronto, CA', 'Tel Aviv, IL', 'Bogota, CO'])
    assert.ok(!ok(place, true, 'Remote (US)'), place);
  for (const place of ['Latin America', 'South America', 'Remote, Latin America'])
    assert.ok(!ok(place, true, 'United States'), place);
  assert.ok(ok('North America', true, 'United States'));
});

test('a wish about a degree does not cancel the years a posting asks for', () => {
  assert.equal(yearsRequired('5+ years of experience in sales, MBA preferred.'), 5);
  assert.equal(yearsRequired('4 years of experience and a master’s degree is a plus.'.replace('’', "'")), 4);
  assert.equal(yearsRequired('3+ years of experience in sales, support or marketing preferred.'), 0);
  assert.equal(yearsRequired('Preferred: 5 years of experience.'), 0);
  assert.equal(yearsRequired("Master's degree with 5 years of experience preferred."), 0);
});

test('a posting is open on its last day, and may turn down paper applications', () => {
  const page = (extra: string) =>
    judgePage(
      {
        requested: 'https://a.example/1',
        final: 'https://a.example/1',
        status: 200,
        title: 'Baker',
        html: `<h1>Baker</h1>${extra}<p>${'You will bake bread every morning. '.repeat(30)}</p>`,
      },
      new Date('2027-01-31T20:00:00Z'),
    ).status;
  const until = (day: string) =>
    `<script type="application/ld+json">{"@type":"JobPosting","validThrough":"${day}"}</script>`;
  assert.equal(page(until('2027-01-31')), 'live');
  assert.equal(page(until('2027-01-29')), 'closed');
  assert.equal(page('<p>We are no longer accepting paper applications.</p>'), 'live');
  assert.equal(page('<p>We are no longer accepting applications.</p>'), 'closed');
});

test('a database made by the first release still opens, and keeps its rows', () => {
  const data = path.join(dir, 'old-data');
  fs.mkdirSync(data);
  const old = new DatabaseSync(path.join(data, 'rolebook.db'));
  old.exec(`CREATE TABLE skipped (url TEXT PRIMARY KEY, company TEXT NOT NULL, title TEXT NOT NULL, reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO skipped(url, company, title, reason) VALUES
      ('a', 'A', 'Baker', 'It asks for 5 years of experience'), ('b', 'B', 'Baker', 'You deleted it');`);
  old.close();
  const script = `const { all } = await import('./server/db.ts');
    console.log(JSON.stringify(all('SELECT url, kind FROM skipped ORDER BY url').map((r) => r.url + r.kind)));`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { ...process.env, ROLEBOOK_DATA: data },
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(out), ['alevel', 'bother']);
});
