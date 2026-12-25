import './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { config } from '../server/config.ts';
import { resumeDocx, resumeHtml } from '../server/resume/document.ts';
import { checkDraft, lineProblem } from '../server/resume/kit.ts';
import { linesForClaude, parseResume, resumeLines, withChanges } from '../server/resume/parse.ts';

const resume = parseResume(fs.readFileSync(path.join(config.exampleDir, 'resume.md'), 'utf8'));
const original = 'Helped the team move its ticket reports from paper forms to a shared spreadsheet with weekly charts';

test('the example résumé is read into lines with stable IDs', () => {
  assert.equal(resume.name, 'Alex Rivera');
  assert.deepEqual(
    resume.sections.map((s) => s.title),
    ['Summary', 'Education', 'Experience', 'Projects', 'Skills'],
  );
  assert.equal(resumeLines(resume).find((l) => l.id === 'experience.1.2')?.text, original);
  assert.deepEqual(resumeLines(resume).find((l) => l.id === 'skills.1.1')?.items, [
    'Excel',
    'SQL',
    'Python',
    'Google Sheets',
    'Jira',
  ]);
});

test('a layout that would go wrong is refused with a reason', () => {
  assert.throws(() => parseResume('## Experience\n- x'), /needs your name/);
  assert.throws(() => parseResume('# A\ncontact'), /no lines/);
  assert.throws(() => parseResume('# A\n## Work\n- x\n## Work\n- y'), /same name/);
});

test('contact details are kept apart from the lines Claude rewords, wherever they are written', () => {
  const work = '## Work\n- Baked bread every day\n- Ask Sam Example at sam@bakery.example';
  for (const title of ['Contact', 'CONTACT', 'Contact information', 'Contact Me:', 'Personal details']) {
    const r = parseResume(
      `# Sam Example\nLeeds\n${work}\n## ${title}\n### sam@example.com | Leeds\n- 555 010 4477\n12 Made Up Street\n## Skills\n- Baking`,
    );
    assert.equal(r.contact, 'Leeds | sam@example.com | Leeds | 555 010 4477 | 12 Made Up Street', title);
    assert.deepEqual(
      r.sections.map((s) => s.title),
      ['Work', 'Skills'],
    );
    assert.deepEqual(
      linesForClaude(r).map((l) => l.text),
      ['Baked bread every day', 'Baking'],
    );
  }
  assert.equal(parseResume('# A\nx\n## Contact Center Work\n- Took calls').sections.length, 1);
});

test('names and Markdown marks come through as plain text', () => {
  const r = parseResume(
    '# Zoë Ångström\nx\n## Work\n- Ran **two** _pilots_ with [Acme](https://example.com) and snake_case_names',
  );
  assert.equal(r.name, 'Zoë Ångström');
  assert.equal(resumeLines(r)[0].text, 'Ran two pilots with Acme and snake_case_names');
});

test('code refuses rewrites that add anything', () => {
  const refused = (id: string, value: string) => checkDraft(resume, { [id]: value }, ['expert']).refused[id];
  assert.match(refused('experience.1.2', `${original} and more`), /over the original/);
  assert.match(
    refused('experience.1.2', 'Helped move 25 ticket reports to a shared spreadsheet'),
    /number the original doesn't: 25/,
  );
  assert.match(refused('experience.1.2', 'Helped move hundreds of ticket reports to a spreadsheet'), /hundred/);
  assert.match(refused('experience.1.2', 'Moved reports to example www.example.com'), /link/);
  assert.match(refused('experience.1.2', 'Expert in moving ticket reports to a spreadsheet'), /rule out/);
  assert.match(refused('skills.1.1', 'Excel, SQL, Python, Google Sheets, Tableau'), /not added, removed or renamed/);
  assert.match(refused('skills.1.1', 'Excel, SQL'), /not added, removed or renamed/);
});

test('fair rewrites pass, and unknown or unchanged lines are ignored', () => {
  const { changes, refused } = checkDraft(
    resume,
    {
      'experience.1.2': "Helped move the team's ticket reports to a shared spreadsheet",
      'skills.1.1': 'SQL, Excel, Jira, Python, Google Sheets',
      'made.up.1': 'x',
      'experience.1.1': '',
    },
    [],
  );
  assert.deepEqual(refused, {});
  assert.deepEqual(Object.keys(changes), ['experience.1.2', 'skills.1.1']);
  assert.equal(changes['skills.1.1'], 'Tools: SQL, Excel, Jira, Python, Google Sheets');
  const next = withChanges(resume, changes);
  assert.equal(
    resumeLines(resume).find((l) => l.id === 'experience.1.2')?.text,
    original,
    'the original is left alone',
  );
  assert.notEqual(resumeLines(next).find((l) => l.id === 'experience.1.2')?.text, original);
});

test('a number may not come back as a different claim', () => {
  const before = 'Answered about 40 support requests a week, trained 60+ people and saved $1,800 over two years';
  const line = { id: 'x', kind: 'line', text: before } as unknown as Parameters<typeof lineProblem>[0];
  for (const after of [
    'Cut support requests by 40%',
    'Cut support requests by 40 percent',
    'Answered 40+ requests a week',
    'Led a dozen people',
    'Saved $40 a week',
    'Doubled support speed',
  ])
    assert.match(lineProblem(line, after, [])!, /number/, after);
  for (const after of [
    'Answered 40 support requests a week',
    'Trained 60 people',
    'Saved $1,800 in 2 years',
    'Trained 60+ people over two years',
  ])
    assert.equal(lineProblem(line, after, []), null, after);
});

/** Read our own .docx back, checking sizes and checksums on the way. */
function unzip(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const [crc, packed, size, nameLength, offset] = [
      buf.readUInt32LE(at + 16),
      buf.readUInt32LE(at + 20),
      buf.readUInt32LE(at + 24),
      buf.readUInt16LE(at + 28),
      buf.readUInt32LE(at + 42),
    ];
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    const start = offset + 30 + buf.readUInt16LE(offset + 26);
    const data = zlib.inflateRawSync(buf.subarray(start, start + packed));
    assert.equal(data.length, size);
    assert.equal(zlib.crc32(data), crc);
    out[name] = data.toString('utf8');
    at += 46 + nameLength;
  }
  return out;
}

test('the Word file holds every line, safely escaped', () => {
  const r = parseResume(
    '# A & B\nx\n## Work\n### Acme <Labs> | Analyst | Jan 2024 – Present\n- Cut "R&D" cost by 5% \u0007',
  );
  const files = unzip(resumeDocx(r, 'a4'));
  assert.match(files['word/document.xml'], /Acme &lt;Labs&gt;/);
  assert.match(files['word/document.xml'], /&quot;R&amp;D&quot; cost by 5%/);
  assert.doesNotMatch(files['word/document.xml'], /\u0007/);
  assert.match(files['word/document.xml'], /w:w="11906"/);
  const whole = unzip(resumeDocx(resume, 'letter'))['word/document.xml'];
  for (const l of resumeLines(resume).filter((l) => l.kind !== 'skills')) assert.ok(whole.includes(l.text), l.text);
});

test('the print page treats résumé text as text', () => {
  const html = resumeHtml(parseResume('# A\nx\n## Work\n- <img src=x onerror=alert(1)>'), 'letter');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img'));
});
