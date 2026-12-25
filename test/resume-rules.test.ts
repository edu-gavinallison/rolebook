// The rules that keep a tailored résumé true, in the odd cases: amounts in words, words inside words, order, old copies.
import './setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letterDocx, letterHtml, resumeHtml } from '../server/resume/document.ts';
import { lineProblem, outdated, type Kit } from '../server/resume/kit.ts';
import { cleanDraft, layOutByRules } from '../server/resume/layout.ts';
import { parseResume, resumeLines, withChanges, type Line } from '../server/resume/parse.ts';
import { readSafely } from '../server/resume/read-safely.ts';
import { unzip } from '../server/resume/read.ts';

const line = (text: string): Line => ({ id: 'x.1.1', kind: 'bullet', text });
const problem = (before: string, after: string, never: string[] = []) => lineProblem(line(before), after, never);

test('an amount cannot come back larger, however it is written', () => {
  const room = ' and kept the records in order for the whole team every week';
  for (const [before, after] of [
    ['Trained 6 volunteers', 'Trained sixteen volunteers'],
    ['Saved $5 a week', 'Saved $5B a week'],
    ['Saved $40 a week', 'Saved £40 a week'],
    ['Cut errors by 40', 'Cut errors 40x'],
    ['Cut errors by 40', 'Cut errors by 40 per cent'],
    ['Cut the wait', 'Cut the wait by a quarter'],
    ['Cut the wait', 'Cut the wait by two thirds'],
    ['Raised sign-ups', 'Quadrupled sign-ups'],
    ['Raised sign-ups', 'Raised sign-ups tenfold'],
    ['Reached 10k readers', 'Reached 10k+ readers'],
    ['Reached 3 million readers', 'Reached 3 billion readers'],
  ])
    assert.match(problem(before + room, after) ?? 'allowed', /number the original doesn't/, after);
});

test('the same amount in the same words is fine', () => {
  for (const s of ['Trained sixteen volunteers', 'Saved £40 a week', 'Grew sales 40x', 'Reached 10k+ readers'])
    assert.equal(problem(`${s} at the front desk`, `${s} at the desk`), null, s);
  assert.equal(problem('Answered 60+ requests a week', 'Answered 60 requests a week'), null);
});

test('currency, multiples and "over" count, on either side of the number', () => {
  const before = 'Raised 40 for the local club during one long spring season with the whole team';
  for (const amount of [
    '40€',
    '40 euros',
    'EUR 40',
    '40 dollars',
    'over 40',
    'under 40',
    'over forty',
    'more than 40',
    '40 times',
    '40-fold',
    '40 pct',
    '40 mil',
    '40T',
  ])
    assert.match(
      problem(before, `Raised ${amount} for the local club`) ?? 'allowed',
      /number the original doesn't/,
      amount,
    );
  for (const [was, now] of [
    ['Saved $40 a week for the shop on the corner', 'Saved 40 dollars a week'],
    ['Grew sales 40 times over for the small shop', 'Grew sales 40x'],
    ['Reached 3 million readers in one single month', 'Reached 3M readers'],
    ['Trained over 40 people for the front desk', 'Trained 40+ people'],
    ['Trained over 40 people for the front desk', 'Trained 40 people'],
    ['Trained 40 people in 2 years at the front desk', 'Trained 40 people over 2 years'],
  ])
    assert.equal(problem(was, now), null, now);
});

test('a number stays with what it counted', () => {
  const before = 'Trained 6 volunteers on 14 tasks each week, and answered 40 calls within five days';
  for (const after of ['Trained 14 volunteers on 6 tasks', 'Answered 40 calls within 5 hours', 'Trained 40 volunteers'])
    assert.match(problem(before, after) ?? 'allowed', /counts something else/, after);
  for (const after of [
    'Covered 14 tasks with 6 volunteers',
    'Trained 6 new volunteers on 14 weekly tasks',
    'Trained 6 people, and answered 40 customer calls in 5 days',
    'Taught six volunteers fourteen tasks',
  ])
    assert.equal(problem(before, after), null, after);
});

test('a ruled-out word is matched whole, in any case', () => {
  assert.equal(problem('Maintained the daily records', 'Maintained daily records', ['AI']), null);
  assert.match(problem('Used a chat tool for the daily records', 'Used an ai tool for records', ['AI'])!, /rule out/);
  assert.match(problem('Was a good team player at work', 'Was a team  player', ['team player'])!, /rule out/);
  assert.match(problem('Wrote programs in many languages', 'Wrote C++ programs', ['C++'])!, /rule out/);
});

test('the print page keeps your lines in your order', () => {
  const r = parseResume('# A B\nx\n## Experience\n### Acme\nFirst\n- Second\n- Third\nFourth\n- Fifth');
  const body = resumeHtml(r, 'a4').split('<h3>')[1];
  assert.match(body, /<p>First<\/p><ul><li>Second<\/li><li>Third<\/li><\/ul><p>Fourth<\/p><ul><li>Fifth<\/li><\/ul>/);
});

test('a letter is signed once, with the name you use now', () => {
  const r = parseResume('# New Name\nx\n## Work\n- y');
  const signed = (letter: string) => (letterHtml(r, letter, 'a4').match(/<p>New Name<\/p>/g) ?? []).length;
  assert.equal(signed('Dear team.'), 1);
  assert.equal(signed('Dear team.\n\nNew Name'), 1, 'a letter from the first release has its name already');
  const xml = unzip(letterDocx(r, 'Dear team.', 'a4'), /document\.xml$/).get('word/document.xml')!;
  assert.equal(xml.match(/New Name/g)!.length, 2, 'at the top, and as the signature');
});

test('Rolebook notices when your résumé has changed since a tailored one was made', () => {
  const md = '# A\na@example.com\n## Work\n- Baked bread every day\n- Sold bread';
  const mine = parseResume(md);
  const id = resumeLines(mine)[0].id;
  const kit = {
    resume: withChanges(mine, { [id]: 'Baked bread daily' }),
    changes: [{ id, before: 'Baked bread every day', after: 'Baked bread daily' }],
  } as Kit;
  assert.equal(outdated(kit, mine), false);
  assert.equal(outdated(kit, parseResume(md.replace('a@', 'b@'))), false, 'contact details are always current');
  assert.equal(outdated(kit, parseResume(md.replace('Sold', 'Sold and wrapped'))), true);
});

test('two long section titles that start alike stay apart', () => {
  const md = '# A\nx\n## Leadership and Volunteering at School\n- a\n## Leadership and Volunteering at Home\n- b';
  assert.equal(new Set(resumeLines(parseResume(md)).map((l) => l.id)).size, 2);
  const sections = ['School', 'Home'].map((x) => ({
    title: `Leadership and Volunteering at ${x}`,
    entries: [{ lines: [{ text: x }] }],
  }));
  assert.equal(cleanDraft({ name: 'A', sections }).sections.length, 2);
});

test('a date or an email above the name is not taken as the name', () => {
  const d = layOutByRules('May 2026\nsam@example.com\nSam Example\n\nExperience\n• Baked bread');
  assert.equal(d.name, 'Sam Example');
  assert.deepEqual(d.contact, ['sam@example.com']);
});

test('a file that takes too long to read is given up on, and the app keeps working', async () => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 20);
  // One tag 2 million letters long, in a file of a few kilobytes.
  const { zip } = await import('../server/resume/document.ts');
  const file = zip({ 'word/document.xml': `<${'a'.repeat(2_000_000)}` });
  assert.ok(file.length < 10_000);
  await assert.rejects(readSafely(file, 400), /takes too long to read/);
  clearInterval(timer);
  assert.ok(ticks > 5, 'the app went on while the file was being read');
  assert.match(await readSafely(Buffer.from(`Sam Example\n${'Baked bread every day. '.repeat(5)}`)), /^Sam Example/);
});
