// The whole flow, with the demo's canned answers in place of Claude: search, résumé, review and outreach.
process.env.TEST_DEMO = '1';
await import('./setup.ts');
import assert from 'node:assert/strict';
import test from 'node:test';
const { all, get } = await import('../server/db.ts');
const { fillSampleBoard, DEMO_REWRITES, DEMO_SEARCH_ROWS } = await import('../server/demo-data.ts');
const { runSearch } = await import('../server/jobs/search.ts');
const { fetchText } = await import('../server/net.ts');
const { findPeople } = await import('../server/outreach.ts');
const { buildKit, kitFor } = await import('../server/resume/kit.ts');
const { resumeLines } = await import('../server/resume/parse.ts');

fillSampleBoard();

test('the demo never uses the network', async () => {
  await assert.rejects(fetchText('https://example.com/'), /never uses the network/);
});

test('every company, link and person in the demo is marked as made up', () => {
  for (const j of all('SELECT company, url FROM jobs')) assert.ok(j.company.endsWith('(demo)') && j.url.startsWith('https://example.com/'), j.company);
  for (const c of all('SELECT why, url FROM contacts')) assert.ok(c.why.includes('Made up') && c.url.startsWith('https://example.com/'));
});

test('a search adds ranked roles, and running it again adds none', async () => {
  assert.equal((await runSearch()).added, DEMO_SEARCH_ROWS.length);
  assert.ok(get(`SELECT rank, fit FROM jobs WHERE company = 'Maple County (demo)'`).fit);
  assert.equal((await runSearch()).added, 0);
});

test('the review sends an overstated line back, and the fixed one is used', async () => {
  await buildKit(2);
  const { status, kit } = kitFor(2)!;
  assert.equal(status, 'ready');
  const line = resumeLines(kit!.resume).find((l) => l.id === 'experience.1.2')!.text;
  assert.equal(line, DEMO_REWRITES.good['experience.1.2']);
  assert.ok(!JSON.stringify(kit).includes('Led the team'));
  assert.ok(get(`SELECT 1 FROM events WHERE part = 'review' AND message LIKE 'Brightpath%sent back 1 line'`));
  assert.ok(kit!.beforeYouApply.includes('The posting asks for two references'), 'what the review noticed is on the list');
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
  assert.deepEqual(kit.putBack.map((p) => p.id), ['experience.1.2']);
  assert.match(resumeLines(kit.resume).find((l) => l.id === 'experience.1.2')!.text, /^Helped the team move/);
});

test('outreach drafts notes for up to three people and marks none as contacted', async () => {
  await findPeople(4);
  const people = all('SELECT * FROM contacts WHERE job_id = 4');
  assert.equal(people.length, 3);
  assert.ok(people.every((p) => p.status === 'to_contact' && p.note.length <= 300));
});
