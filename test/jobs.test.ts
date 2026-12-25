import './setup.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { all, get, run } from '../server/db.ts';
import { detectBoard, postingApi, readBoard, type GetJson } from '../server/jobs/boards.ts';
import { addCompany, checkCompanies, checkEvery, deleteCompany, isDue, starterList } from '../server/jobs/companies.ts';
import { matches } from '../server/jobs/fit.ts';
import { dedupe, isoDate, isReposter, plainUrl, sameJob, toJobRow } from '../server/jobs/format.ts';
import { addJobs, updateJob } from '../server/jobs/tracker.ts';
import { DEFAULTS, type Settings } from '../server/settings.ts';

const row = (over: object = {}) => ({
  company: 'Acme',
  title: 'Analyst',
  url: 'https://acme.example/jobs/1',
  location: 'Leeds',
  work_mode: null,
  salary: null,
  posted_at: null,
  ...over,
});

test('rows are tidied, and ones without a usable link are dropped', () => {
  const today = new Date('2027-03-10T12:00:00Z');
  assert.deepEqual(
    toJobRow(
      {
        company: ' Acme ',
        title: 'Analyst',
        url: 'https://a.example/1',
        location: 'Hybrid, Leeds',
        salary: 'unknown',
        posted_at: '3 days ago',
      },
      today,
    ),
    {
      company: 'Acme',
      title: 'Analyst',
      url: 'https://a.example/1',
      location: 'Hybrid, Leeds',
      work_mode: 'hybrid',
      salary: null,
      posted_at: '2027-03-07',
    },
  );
  assert.equal(toJobRow({ company: 'Acme', title: 'Analyst', url: 'javascript:alert(1)' }), null);
  assert.equal(isoDate('someday'), null);
});

test('one posting is recognised under different links', () => {
  assert.equal(plainUrl('https://www.a.example/jobs/1/?utm_source=x#apply'), plainUrl('https://a.example/jobs/1'));
  assert.ok(sameJob(row(), row({ url: 'https://other.example/9', company: 'ACME, Inc.' })));
  assert.ok(
    !sameJob(row(), row({ url: 'https://other.example/9', location: 'York' })),
    'one role in two cities is two postings',
  );
  assert.equal(dedupe([row(), row(), row({ title: 'Buyer', url: 'https://acme.example/jobs/2' })]).length, 2);
  assert.ok(isReposter('https://www.linkedin.com/jobs/1') && !isReposter('https://jobs.lever.co/acme/1'));
});

test('job boards are recognised from their links', () => {
  assert.deepEqual(detectBoard('https://job-boards.greenhouse.io/acme/jobs/123'), {
    system: 'greenhouse',
    board: 'acme',
  });
  assert.deepEqual(detectBoard('https://boards.greenhouse.io/embed/job_board?for=acme'), {
    system: 'greenhouse',
    board: 'acme',
  });
  assert.deepEqual(detectBoard('https://jobs.eu.lever.co/acme'), { system: 'lever', board: 'eu:acme' });
  assert.deepEqual(detectBoard('https://jobs.ashbyhq.com/acme/abc'), { system: 'ashby', board: 'acme' });
  assert.equal(detectBoard('https://jobs.lever.co.evil.example/acme'), null);
  assert.equal(detectBoard('not a link'), null);
  assert.equal(
    postingApi('https://job-boards.greenhouse.io/acme/jobs/123')?.api,
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs/123',
  );
  assert.equal(postingApi('https://jobs.lever.co/acme/a-1')?.api, 'https://api.lever.co/v0/postings/acme/a-1');
});

test('each board is read into the same shape', async () => {
  const answer =
    (json: unknown): GetJson =>
    async () => ({ status: 200, json });
  assert.deepEqual(
    await readBoard(
      'greenhouse',
      'a',
      answer({
        jobs: [
          {
            id: 5,
            title: 'Analyst',
            absolute_url: 'https://a.example/1',
            location: { name: 'Leeds' },
            first_published: '2027-01-02T00:00:00Z',
          },
          { title: 'No link' },
        ],
      }),
    ),
    [
      {
        title: 'Analyst',
        url: 'https://a.example/1',
        location: 'Leeds',
        posted_at: '2027-01-02',
        remote: false,
        textApi: 'https://boards-api.greenhouse.io/v1/boards/a/jobs/5',
        text: null,
      },
    ],
  );
  assert.equal(
    (
      await readBoard(
        'lever',
        'a',
        answer([
          { text: 'Analyst', hostedUrl: 'https://a.example/1', workplaceType: 'remote', createdAt: 1767225600000 },
        ]),
      )
    )[0].remote,
    true,
  );
  assert.deepEqual(
    (
      await readBoard(
        'ashby',
        'a',
        answer({
          jobs: [
            { title: 'Shown', jobUrl: 'https://a.example/1' },
            { title: 'Unlisted', jobUrl: 'https://a.example/2', isListed: false },
          ],
        }),
      )
    ).map((o) => o.title),
    ['Shown'],
  );
  assert.deepEqual(
    (
      await readBoard(
        'ashby',
        'a',
        answer({
          jobs: [
            { title: 'Office some days', jobUrl: 'https://a.example/1', isRemote: true, workplaceType: 'Hybrid' },
            { title: 'From home', jobUrl: 'https://a.example/2', isRemote: true, workplaceType: 'Remote' },
          ],
        }),
      )
    ).map((o) => o.remote),
    [false, true],
  );
  assert.equal(
    (
      await readBoard(
        'workable',
        'a',
        answer({ jobs: [{ title: 'Analyst', url: 'https://a.example/1', city: 'Leeds', country: 'UK' }] }),
      )
    )[0].location,
    'Leeds, UK',
  );
  await assert.rejects(
    readBoard('lever', 'a', async () => ({ status: 404, json: null })),
    /not found/,
  );
});

test('the filter matches whole words', () => {
  const f = {
    ...DEFAULTS,
    filter: { ...DEFAULTS.filter, titleHasAny: ['analyst'], titleHasNone: ['data entry'], locationHasAny: ['ma'] },
  };
  assert.ok(matches({ title: 'Data Analyst', location: 'Boston, MA' }, f));
  assert.ok(matches({ title: 'Data Analyst', location: null }, f), 'an unknown place is kept');
  assert.ok(!matches({ title: 'Data Analyst', location: 'Panama' }, f));
  assert.ok(!matches({ title: 'Senior Analyst', location: 'MA' }, f));
  assert.ok(!matches({ title: 'Data Entry Analyst', location: 'MA' }, f));
  assert.ok(!matches({ title: 'Analysts of old', location: 'MA' }, f));
});

test('quiet companies are checked less often', () => {
  const now = new Date('2027-06-01T08:00:00Z');
  const c = (last_match_at: string, last_checked_at: string | null = null) => ({
    last_match_at,
    last_checked_at,
    created_at: '2027-01-01 00:00:00',
  });
  assert.deepEqual(
    ['2027-05-20', '2027-04-15', '2027-01-15'].map((d) => checkEvery(c(`${d} 08:00:00`), now)),
    [1, 7, 30],
  );
  assert.ok(isDue(c('2027-05-20 08:00:00', '2027-05-31 08:10:00'), now));
  assert.ok(!isDue(c('2027-04-15 08:00:00', '2027-05-28 08:00:00'), now));
});

const settings0: Settings = {
  ...structuredClone(DEFAULTS),
  companyCheck: { ...DEFAULTS.companyCheck, starterList: false },
};
const saved = (name: string) => get('SELECT * FROM companies WHERE name = ?', name);

test('the company check adds only new, matching roles and survives a broken board', async () => {
  const settings: Settings = structuredClone(DEFAULTS);
  settings.filter.titleHasAny = ['analyst'];
  settings.companyCheck.starterList = false;
  settings.companies = [
    { name: 'Good Co', careersUrl: 'https://job-boards.greenhouse.io/good' },
    { name: 'Bad Co', careersUrl: 'https://jobs.lever.co/bad' },
    { name: 'Off Co', careersUrl: 'https://apply.workable.com/off' },
  ];
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    return url.includes('good')
      ? {
          status: 200,
          json: { jobs: ['Analyst', 'Chef'].map((title, i) => ({ title, absolute_url: `https://good.example/${i}` })) },
        }
      : { status: 500, json: null };
  };
  assert.deepEqual(await checkCompanies(settings, { get }), { read: 1, failed: 1, added: 1, offline: false });
  assert.ok(!asked.some((u) => u.includes('workable')), 'a source that is switched off is never contacted');
  assert.equal(all('SELECT last_result FROM companies WHERE name = ?', 'Good Co')[0].last_result, '2 open, 1 match');
  assert.equal((await checkCompanies(settings, { get, everyone: true })).added, 0);
  await assert.rejects(checkCompanies(settings0), /search.roles/);
  assert.throws(() => addCompany('X', 'ftp://x'), /http/);
  assert.equal(
    addCompany('Good Co', 'https://jobs.lever.co/other'),
    'known',
    'a link from a search never replaces a saved one',
  );
  settings.companies = [{ name: 'Bad Co', careersUrl: 'https://job-boards.greenhouse.io/good-again' }];
  await checkCompanies(settings, { get, everyone: true });
  assert.equal(saved('Bad Co').board, 'good-again', 'a corrected link in settings is used');
  assert.equal(saved('Bad Co').last_result, '2 open, 1 match');
});

test('a closed role that opens again comes back; one you passed on does not', () => {
  const {
    ids: [id],
  } = addJobs([row({ company: 'Reopen' })], 'search');
  assert.equal(addJobs([row({ company: 'Reopen' })], 'search').known, 1);
  run(`UPDATE jobs SET stage = 'closed' WHERE id = ?`, id);
  assert.deepEqual(addJobs([row({ company: 'Reopen' })], 'search').ids, [id]);
  updateJob(id, { stage: 'passed' });
  assert.deepEqual(addJobs([row({ company: 'Reopen' })], 'search').ids, []);
});

test('edits are checked, and applying is dated', () => {
  const {
    ids: [id],
  } = addJobs([row({ company: 'Edit', url: 'https://edit.example/1' })], 'you');
  assert.throws(() => updateJob(id, { stage: 'hired' }), /isn't a stage/);
  assert.throws(() => updateJob(id, { url: 'javascript:alert(1)' }), /http/);
  assert.throws(() => updateJob(id, { next_date: 'soon' }), /Dates look like/);
  updateJob(id, { stage: 'applied', id: 999, source: 'x' });
  const saved = get('SELECT * FROM jobs WHERE id = ?', id);
  assert.match(saved.applied_on, /^\d{4}-\d\d-\d\d$/);
  assert.equal(saved.source, 'you', 'only listed fields can change');
});

test('postings that ask for more experience are left out, and not read twice', async () => {
  const settings: Settings = structuredClone(settings0);
  run('DELETE FROM companies');
  settings.search.roles = ['Buyer'];
  settings.companies = [{ name: 'Level Co', careersUrl: 'https://job-boards.greenhouse.io/level' }];
  const text = ['We want 6+ years of experience in buying.', 'You will learn on the job.'];
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    const id = url.match(/jobs\/(\d)$/)?.[1];
    return {
      status: 200,
      json: id
        ? { title: 'Buyer', content: text[Number(id)] }
        : {
            jobs: [0, 1].map((i) => ({
              id: i,
              title: 'Buyer',
              absolute_url: `https://job-boards.greenhouse.io/level/jobs/${i}`,
              location: { name: `Town ${i}` },
            })),
          },
    };
  };
  assert.equal((await checkCompanies(settings, { get, everyone: true })).added, 1);
  const kept = all('SELECT * FROM jobs WHERE company = ?', 'Level Co');
  assert.equal(kept.length, 1);
  assert.match(kept[0].posting_text, /learn on the job/);
  assert.match(all('SELECT reason FROM skipped WHERE company = ?', 'Level Co')[0].reason, /6 years/);
  asked.length = 0;
  assert.equal((await checkCompanies(settings, { get, everyone: true })).added, 0);
  assert.equal(asked.filter((u) => /jobs\/\d$/.test(u)).length, 0, 'neither posting is fetched again');
  // The list itself says when a saved role has gone.
  await checkCompanies(settings, {
    get: async () => ({ status: 200, json: { jobs: [] } }),
    everyone: true,
    now: new Date(Date.now() + 86_400_000),
  });
  assert.equal(all('SELECT stage FROM jobs WHERE company = ?', 'Level Co')[0].stage, 'closed');
});

test('a company you removed stays removed until you add it yourself', () => {
  addCompany('Gone Co', 'https://jobs.lever.co/gone');
  deleteCompany(saved('Gone Co').id);
  addCompany('Gone Co', 'https://jobs.lever.co/gone', true);
  assert.equal(saved('Gone Co').hidden, 1);
  assert.equal(addCompany('Gone Co', 'https://jobs.lever.co/gone', true, true), 'added');
  assert.equal(saved('Gone Co').hidden, 0);
});

test('the starter list is large, readable and has no repeats', () => {
  const list = starterList();
  assert.ok(list.length > 1000, `${list.length} companies`);
  assert.equal(new Set(list.map(([, system, board]) => `${system}/${board.toLowerCase()}`)).size, list.length);
  for (const [name, system, board] of list)
    assert.ok(
      name.trim() && ['greenhouse', 'lever', 'ashby'].includes(system) && /^[\w.-]+$/.test(board),
      `${name} ${board}`,
    );
});

test('a provider that asks for fewer requests is left alone until the next run', async () => {
  run('DELETE FROM companies');
  const settings: Settings = structuredClone(settings0);
  settings.search.roles = ['Baker'];
  settings.companies = ['a', 'b', 'c'].map((n) => ({
    name: `Busy ${n}`,
    careersUrl: `https://job-boards.greenhouse.io/busy-${n}`,
  }));
  let asked = 0;
  const get = async () => (++asked === 1 ? { status: 200, json: { jobs: [] } } : { status: 429, json: null });
  assert.equal((await checkCompanies(settings, { get })).read, 1);
  assert.equal(asked, 2, 'nothing more is asked after the refusal');
  assert.equal(all('SELECT id FROM companies WHERE last_checked_at IS NULL').length, 2, 'the rest are still due');
});
