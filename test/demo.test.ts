// The whole flow, with the demo's canned answers in place of Claude: search, résumé, review and outreach.
process.env.TEST_DEMO = '1';
await import('./setup.ts');
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
const { all, get, run } = await import('../server/db.ts');
const { fillSampleBoard, DEMO_RESUME_TEXT, DEMO_REWRITES, DEMO_SEARCH_ROWS } = await import('../server/demo-data.ts');
const { runAutopilot, GOOD_FIT } = await import('../server/autopilot.ts');
const { runSearch } = await import('../server/jobs/search.ts');
const { fetchText } = await import('../server/net.ts');
const { findPeople } = await import('../server/outreach.ts');
const { usage } = await import('../server/usage.ts');
const { buildKit, kitFor } = await import('../server/resume/kit.ts');
const { checkedDraft, layOutWithClaude, toMarkdown } = await import('../server/resume/layout.ts');
const { resumeLines } = await import('../server/resume/parse.ts');
const { config } = await import('../server/config.ts');
const { loadProfile, writeProfileFile } = await import('../server/settings.ts');

fillSampleBoard();

test('the demo never uses the network', async () => {
  await assert.rejects(fetchText('https://example.com/'), /never uses the network/);
});

test('every company, link and person in the demo is marked as made up', () => {
  for (const j of all('SELECT company, url FROM jobs'))
    assert.ok(j.company.endsWith('(demo)') && j.url.startsWith('https://example.com/'), j.company);
  for (const c of all('SELECT why, url FROM contacts'))
    assert.ok(c.why.includes('Made up') && c.url.startsWith('https://example.com/'));
});

test('a search adds ranked roles, and running it again adds none', async () => {
  assert.equal((await runSearch()).added, DEMO_SEARCH_ROWS.length);
  assert.ok(get(`SELECT score, fit FROM jobs WHERE company = 'Maplecrest (demo)' AND score > 0`).fit);
  assert.equal((await runSearch()).added, 0);
});

test('the review sends an overstated line back, and the fixed one is used', async () => {
  await buildKit(2);
  const { status, kit } = kitFor(2)!;
  assert.equal(status, 'ready');
  assert.equal(get('SELECT stage FROM jobs WHERE id = 2').stage, 'to_apply');
  const line = resumeLines(kit!.resume).find((l) => l.id === 'experience.1.2')!.text;
  assert.equal(line, DEMO_REWRITES.good['experience.1.2']);
  assert.ok(!JSON.stringify(kit).includes('Led the team'));
  assert.ok(get(`SELECT 1 FROM events WHERE part = 'review' AND message LIKE 'Brightpath%sent back 1 line'`));
  assert.ok(
    kit!.beforeYouApply.includes('The posting asks for two references'),
    'what the review noticed is on the list',
  );
});

test('a line that keeps failing goes back to your own words', async () => {
  const kept = DEMO_REWRITES.good['experience.1.2'];
  DEMO_REWRITES.good['experience.1.2'] = DEMO_REWRITES.overstated['experience.1.2'];
  try {
    await buildKit(3);
  } finally {
    DEMO_REWRITES.good['experience.1.2'] = kept;
  }
  const kit = kitFor(3)!.kit!;
  assert.deepEqual(
    kit.putBack.map((p) => p.id),
    ['experience.1.2'],
  );
  assert.match(resumeLines(kit.resume).find((l) => l.id === 'experience.1.2')!.text, /^Helped the team move/);
});

test('a new résumé moves only a new job, and a failed one moves nothing', async () => {
  run(`UPDATE jobs SET stage = 'interviewing' WHERE id = 3`);
  await buildKit(3);
  assert.equal(get('SELECT stage FROM jobs WHERE id = 3').stage, 'interviewing');
  const { lastInsertRowid } = run(
    `INSERT INTO jobs(company, title, posting_text) VALUES('Short (demo)', 'Coordinator', 'Too short')`,
  );
  await assert.rejects(buildKit(Number(lastInsertRowid)), /couldn't read/);
  assert.equal(get('SELECT stage FROM jobs WHERE id = ?', lastInsertRowid).stage, 'new');
  run('DELETE FROM jobs WHERE id = ?', lastInsertRowid);
});

test('every employer in the demo has people of its own', async () => {
  const { demoAnswer } = await import('../server/ai/demo.ts');
  const at = async (company: string) =>
    ((await demoAnswer({ kind: 'outreach', about: { job: { company, title: 'Analyst' } } } as any)) as any).people;
  const names = [];
  for (const c of 'ABCDEFGHA') names.push(...(await at(`${c} (demo)`)));
  assert.equal(new Set(names.map((p) => p.name)).size, 8 * 3);
  assert.equal((await at('Harborline Software (demo)'))[0].name, 'Maya Okafor', 'as in the video');
  assert.ok(names.every((p) => !p.note.includes('(demo)') && p.note.length <= 300));
});

test('outreach drafts notes for up to three people and marks none as contacted', async () => {
  await findPeople(4);
  const people = all('SELECT * FROM contacts WHERE job_id = 4');
  assert.equal(people.length, 3);
  assert.ok(people.every((p) => p.status === 'to_contact' && p.note.length <= 300));
});

test('left alone, Rolebook prepares the best roles with a résumé and messages, and applies to none', async () => {
  const before = all('SELECT job_id FROM kits').map((k) => k.job_id);
  const result = await runAutopilot();
  assert.equal(result.ready, 3);
  assert.ok(result.people >= 3);
  const made = all('SELECT jobs.* FROM jobs JOIN kits ON kits.job_id = jobs.id').filter((j) => !before.includes(j.id));
  assert.equal(made.length, 3);
  assert.equal(new Set(made.map((j) => j.company)).size, 3, 'one role for each company');
  assert.ok(
    made.every((j) => j.score >= GOOD_FIT && j.stage === 'to_apply' && !j.applied_on),
    'ready ones move to the board, and no further',
  );
  for (const j of made)
    assert.ok(
      get(
        'SELECT 1 FROM contacts WHERE job_id = ? AND note IS NOT NULL AND email_subject IS NOT NULL AND email_draft IS NOT NULL',
        j.id,
      ),
      j.company,
    );
});

test('it gives up after a few failures and leaves the other roles for next time', async () => {
  for (let i = 0; i < 8; i++)
    run(
      `INSERT INTO jobs(company, title, url, score, source, posting_text) VALUES(?, 'Coordinator', ?, 99, 'search', 'Too short to use')`,
      `Broken ${i} (demo)`,
      `https://example.com/broken-${i}`,
    );
  assert.equal((await runAutopilot(undefined, true)).ready, 0);
  const tried = get(`SELECT COUNT(*) AS n FROM kits JOIN jobs ON jobs.id = job_id WHERE company LIKE 'Broken%'`).n;
  assert.ok(tried >= 4 && tried <= 5, `${tried} tried`);
  run(`DELETE FROM jobs WHERE company LIKE 'Broken%'`);
});

test('a role that failed gets another try on a later day, but not forever', async () => {
  run(`UPDATE jobs SET score = NULL WHERE stage = 'new'`);
  const add = (company: string, foundDaysAgo: number, triedHoursAgo: number) => {
    const { lastInsertRowid } = run(
      `INSERT INTO jobs(company, title, url, score, source, posting_text, created_at) VALUES(?, 'Coordinator', 'https://example.com/x', 99, 'search', 'Too short to use', datetime('now', ?))`,
      company,
      `-${foundDaysAgo} days`,
    );
    run(
      `INSERT INTO kits(job_id, status, error, updated_at) VALUES(?, 'failed', 'first try', datetime('now', ?))`,
      lastInsertRowid,
      `-${triedHoursAgo} hours`,
    );
    return () => get('SELECT error FROM kits WHERE job_id = ?', lastInsertRowid).error !== 'first try';
  };
  const [yesterday, today, old] = [
    add('Retry A (demo)', 1, 24),
    add('Retry B (demo)', 1, 1),
    add('Retry C (demo)', 9, 24),
  ];
  await runAutopilot(undefined, true);
  assert.deepEqual([yesterday(), today(), old()], [true, false, false]);
  run(`DELETE FROM jobs WHERE company LIKE 'Retry%'`);
});

test('what Claude cost is added up by purpose and by day', () => {
  const { purposes, days } = usage();
  assert.equal(days.length, 7);
  assert.equal(days[6].date, new Date().toLocaleDateString('en-CA'));
  assert.ok(
    purposes.every((p, i) => i === 0 || purposes[i - 1].cost >= p.cost),
    'most expensive first',
  );
  assert.equal(purposes.filter((p) => p.label === 'Tailored résumés').length, 1, 'writing and reviewing are one line');
  const total = (list: { cost: number }[]) => list.reduce((sum, x) => sum + x.cost, 0);
  assert.ok(total(purposes) > 1 && Math.abs(total(purposes) - total(days)) < 1e-9);
});

test('it stops at the daily spending limit', async () => {
  run(`INSERT INTO runs(kind, model, cost_usd) VALUES('rank', 'x', 50)`);
  assert.deepEqual(await runAutopilot(), { ready: 0, people: 0 });
  assert.ok(get(`SELECT 1 FROM events WHERE message LIKE 'Paused for today%'`));
});

test('setup can be tried in the demo, and no file changes', async () => {
  const before = fs.readFileSync(path.join(config.exampleDir, 'resume.md'), 'utf8');
  const draft = checkedDraft(
    toMarkdown(await layOutWithClaude(DEMO_RESUME_TEXT, loadProfile().settings)),
    DEMO_RESUME_TEXT,
  );
  assert.deepEqual(
    [draft.problem, draft.changed, draft.leftOut],
    [null, [], ['References available on request']],
    'one line is left out on purpose, for the check to find',
  );
  writeProfileFile('resume', draft.markdown);
  assert.equal(loadProfile().resume!.sections[0].title, 'SUMMARY');
  await buildKit(5);
  assert.equal(kitFor(5)!.status, 'ready');
  assert.ok(kitFor(5)!.kit!.changes.length > 3, 'the canned rewrites still fit');
  assert.equal(fs.readFileSync(path.join(config.exampleDir, 'resume.md'), 'utf8'), before);
});

test('the reason beside a demo job can be found in its posting', async () => {
  const { demoPosting } = await import('../server/demo-posting.ts');
  const text = (link: string, title: string) => demoPosting(`https://example.com/jobs/${link}`, title);
  for (const [link, title, says] of [
    ['brightpath-health-tech', 'Implementation Specialist', /clinics[\s\S]*20%/],
    ['cobalt-ridge', 'Product Analyst, New Graduate', /new graduates[\s\S]*basic SQL[\s\S]*Salesforce/],
    ['saltmarsh-maps', 'Customer Success Associate', /East Coast/],
    ['pinegate-security', 'Technical Support Specialist', /networks/],
    ['junewell', 'Operations Analyst', /sales calls[\s\S]*Excel/],
    ['pennant-hill-demo-product-analyst-new-graduate', 'Product Analyst, New Graduate', /SQL test/],
    ['elmstead-demo-new', 'Customer Success Associate', /mentor[\s\S]*evening/],
  ] as const)
    assert.match(text(link, title), says, link);
  // What the demo asks you to confirm is in every posting.
  assert.match(text('anything', 'Baker'), /Two references[\s\S]*within four weeks of an offer[\s\S]*transcript/);
  assert.equal(get(`SELECT COUNT(*) AS n FROM contacts WHERE email_draft IS NULL`).n, 0);
});
