// Setting Rolebook up inside the app: reading a résumé file, sorting it, the settings form and the questions.
// test/files/ holds the résumé of a made-up person, saved by Chrome (.pdf) and LibreOffice (.docx).
import './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { aboutFromAnswers } from '../server/about.ts';
import { config } from '../server/config.ts';
import { resumeDocx, zip } from '../server/resume/document.ts';
import { checkedDraft, cleanDraft, compareWords, layOutByRules, toMarkdown } from '../server/resume/layout.ts';
import { parseResume, resumeLines } from '../server/resume/parse.ts';
import { readResumeFile } from '../server/resume/read.ts';
import { changeSettings, saveSettingsForm, settingsForm } from '../server/settings-edit.ts';
import {
  createStarterFiles,
  exampleFile,
  loadProfile,
  parseSettings,
  readProfileFile,
  writeProfileFile,
} from '../server/settings.ts';

const file = (name: string) => fs.readFileSync(path.join(import.meta.dirname, 'files', name));
const resumeFile = path.join(config.profileDir, 'resume.md');

test('a contact section goes to the top, where Claude never sees it for a job', () => {
  const contact = ['jo@example.com', '555-010-4477', '12 Made Up Street, Leeds'];
  const work = ['EXPERIENCE', 'Bread Co, Baker, 2024 - 2025', '• Baked 40 loaves a day for the shop'];
  const orders = [
    ['Jo Park', '', ...work, '', 'CONTACT', ...contact, '', 'SKILLS', 'Baking, Sales'],
    ['Jo Park', '', 'Contact', ...contact, '', ...work, '', 'SKILLS', 'Baking, Sales'],
    ['CONTACT', ...contact, '', 'Jo Park', '', ...work, '', 'SKILLS', 'Baking, Sales'],
  ];
  for (const lines of orders) {
    const original = lines.join('\n');
    const markdown = toMarkdown(layOutByRules(original));
    const r = parseResume(markdown);
    for (const detail of contact) assert.ok(r.contact.includes(detail), `${detail} in ${markdown}`);
    assert.deepEqual(
      r.sections.map((s) => s.title),
      ['EXPERIENCE', 'SKILLS'],
    );
    assert.deepEqual(compareWords(markdown, original), { changed: [], leftOut: [] });
  }
});

for (const name of ['morgan-tate.pdf', 'morgan-tate.docx'])
  test(`${name} becomes a résumé with every word in place`, () => {
    const original = readResumeFile(file(name));
    const markdown = toMarkdown(layOutByRules(original));
    assert.deepEqual(compareWords(markdown, original), { changed: [], leftOut: [] });
    const r = parseResume(markdown);
    assert.equal(r.name, 'Morgan Tate');
    assert.match(r.contact, /morgan\.tate@example\.com/);
    assert.deepEqual(
      r.sections.map((s) => s.title),
      ['Education', 'Experience', 'Skills'],
    );
    assert.equal(r.sections[1].entries.length, 2);
    assert.equal(r.sections[1].entries[0].heading.at(-1), 'Sept 2024 – Present');
    assert.ok(
      resumeLines(r).some(
        (l) => l.text === 'Collected 212 water samples at 18 sites & logged results in a shared Airtable base',
      ),
    );
  });

test('a PDF that lost its bullet marks keeps duties out of the job heading', () => {
  const lay = (...lines: string[]) =>
    parseResume(toMarkdown(layOutByRules(['Jo Park', 'jo@example.com', '', 'EXPERIENCE', ...lines].join('\n'))))
      .sections[0].entries[0];
  const one = lay(
    'Radio Hollow | Events Coordinator | Aug 2024 – May 2026',
    'Planned 6 live events with a budget of $1,800',
  );
  assert.deepEqual(
    [one.heading, one.lines.map((l) => l.text)],
    [['Radio Hollow', 'Events Coordinator', 'Aug 2024 – May 2026'], ['Planned 6 live events with a budget of $1,800']],
  );
  assert.deepEqual(
    lay('Corner Cafe\t2025', 'Trained new staff').lines.map((l) => l.text),
    ['Trained new staff'],
  );
  assert.deepEqual(
    lay('Corner Cafe\t2025', 'Marketing Assistant', '• Trained new staff').heading,
    ['Corner Cafe', 'Marketing Assistant', '2025'],
    'a title on its own line still counts',
  );
});

test('Rolebook can read back the Word file it makes', () => {
  const r = parseResume(exampleFile('resume'));
  const original = readResumeFile(resumeDocx(r, 'letter'));
  for (const l of resumeLines(r)) assert.ok(original.includes(l.text), l.text);
});

test('the check finds anything added, changed or dropped', () => {
  const original = 'Jo Park\nExperience\nCafe\t2025\n• Helped train 4 new staff\n• Assembled 30 orders a day';
  const say = (...lines: string[]) =>
    compareWords(`# Jo Park\n\n## Experience\n\n### Cafe | 2025\n\n${lines.map((l) => `- ${l}`).join('\n')}`, original);
  assert.deepEqual(say('Helped train 4 new staff', 'Assembled 30 orders a day'), { changed: [], leftOut: [] });
  assert.deepEqual(say('Led training for 4 new staff', 'Assembled 30 orders a day'), {
    changed: ['Led training for 4 new staff'],
    leftOut: ['Helped train 4 new staff'],
  });
  assert.deepEqual(say('Helped train 14 new staff', 'Assembled 30 orders a day').changed, [
    'Helped train 14 new staff',
  ]);
  assert.deepEqual(say('Helped train 4 new staff').leftOut, ['Assembled 30 orders a day']);
  assert.deepEqual(
    say('Helped train 4 new staff', 'Assembled 30 orders a day', 'led').changed,
    ['led'],
    'part of a word is not a match',
  );
});

test('a sorted résumé is only text, whatever the AI sends', () => {
  assert.deepEqual(cleanDraft('nonsense'), { name: '', contact: [], sections: [] });
  const d = cleanDraft({
    name: '# Jo',
    contact: [null, 'jo@example.com'],
    sections: [
      {
        title: 'Skills',
        entries: [{ heading: ['A | B', 7], lines: [{ text: '<!-- hidden -->' }, { text: '## Not a section' }, null] }],
      },
      { title: 'skills', entries: [{ lines: [{ text: 'Tools: Excel' }] }] },
    ],
  });
  const r = parseResume(toMarkdown(d));
  assert.deepEqual(
    r.sections.map((s) => s.title),
    ['Skills'],
    'sections with one name are joined, and a line cannot start one',
  );
  assert.deepEqual(r.sections[0].entries[0].heading, ['A, B', '7']);
  assert.match(checkedDraft('no name', 'x').problem!, /needs your name/);
});

test('files that cannot be read say what to do instead', () => {
  const pdf = file('morgan-tate.pdf');
  const said = (b: Buffer | string) => {
    try {
      return readResumeFile(Buffer.from(b as string)) && 'read';
    } catch (e) {
      return (e as Error).message;
    }
  };
  assert.match(said(''), /empty/);
  assert.match(said(Buffer.alloc(5_000_001)), /larger than 5 MB/);
  assert.match(said(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(600)])), /older Word file/);
  assert.match(said('{\\rtf1 hello}'), /rich text/);
  assert.match(said(zip({ 'xl/workbook.xml': '<x/>' })), /isn't a Word document/);
  assert.match(said(Buffer.concat([pdf, Buffer.from('\ntrailer << /Encrypt 9 0 R >>')])), /locked/);
  assert.match(
    said(
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj 2 0 obj << /Type /Pages /Kids [3 0 R 2 0 R] >> endobj 3 0 obj << /Type /Page /Parent 2 0 R >> endobj',
    ),
    /scan/,
    'and a loop of pages ends',
  );
  assert.match(said(Buffer.from([1, 2, 3, 0, 0xff])), /paste it instead/);
});

test('a small file that unpacks into a huge one is stopped', () => {
  const start = Date.now();
  assert.throws(() => readResumeFile(zip({ 'word/document.xml': 'a'.repeat(30_000_000) })), /couldn't be read/);
  const packed = zlib.deflateSync(Buffer.alloc(60_000_000, 0x20));
  const bomb = Buffer.concat([
    Buffer.from(
      `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj 2 0 obj << /Kids [3 0 R] >> endobj 3 0 obj << /Contents 4 0 R >> endobj 4 0 obj << /Filter /FlateDecode /Length ${packed.length} >> stream\n`,
    ),
    packed,
    Buffer.from('\nendstream endobj'),
  ]);
  assert.throws(() => readResumeFile(bomb), /too large/);
  assert.ok(Date.now() - start < 5000);
});

test('a damaged file gives a message, never a crash or a long wait', () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (const name of ['morgan-tate.pdf', 'morgan-tate.docx'])
    for (let k = 0; k < 60; k++) {
      const b = Buffer.from(file(name));
      for (let j = 0; j < 30; j++) b[random(b.length)] = random(256);
      const start = Date.now();
      try {
        readResumeFile(k % 3 ? b : b.subarray(0, random(b.length)));
      } catch (e) {
        assert.match((e as Error).message, /paste|save|empty/i);
      }
      assert.ok(Date.now() - start < 3000);
    }
});

test('a setting changes in place, and every note stays', () => {
  const before = exampleFile('settings');
  const after = changeSettings(before, {
    'search.roles': ['Baker "of // bread"', 'Cook'],
    'autopilot.maxCostPerDayUsd': 1.5,
    'search.weekly.enabled': false,
  });
  const { settings, problems } = parseSettings(after);
  assert.deepEqual(problems, []);
  assert.deepEqual(
    [settings.search.roles, settings.autopilot.maxCostPerDayUsd, settings.search.weekly.enabled],
    [['Baker "of // bread"', 'Cook'], 1.5, false],
  );
  const notes = (s: string) => s.split('\n').filter((l) => l.trim().startsWith('//'));
  assert.deepEqual(notes(after), notes(before));
  assert.equal(
    after.split('\n').filter((l, i) => l !== before.split('\n')[i]).length,
    3,
    'only those three lines differ',
  );
});

test('a setting that is not in the file yet is added', () => {
  for (const text of ['{}', '{ // mine\n "name": "Jo", }', '{"search": {"roles": ["Cook"]}}']) {
    const { settings, problems } = parseSettings(changeSettings(text, { 'search.weekly.time': '08:00', name: 'Jo' }));
    assert.deepEqual([problems, settings.search.weekly.time, settings.name], [[], '08:00', 'Jo'], text);
  }
});

test('the form refuses what the file would refuse', () => {
  const text = exampleFile('settings');
  for (const [key, value, why] of [
    ['search.helpers', 90, /from 1 to 8/],
    ['name', 5, /should be text/],
    ['autopilot.rolesPerDay', null, /should be a number/],
    ['nope', 1, /can't be changed/],
    ['search', {}, /can't be changed/],
    ['__proto__.x', 1, /can't be changed/],
    ['companies', [], /can't be changed/],
  ] as const)
    assert.throws(() => changeSettings(text, { [key]: value }), why, key);
});

test("the example person's details never reach your settings through the form", () => {
  fs.rmSync(config.profileDir, { recursive: true, force: true });
  createStarterFiles();
  const { values } = settingsForm(false);
  assert.deepEqual(
    [values.name, values.search.roles, values.search.locations, values.outreach.school, values.alreadySettled],
    ['', [], [], '', []],
  );
  saveSettingsForm({ name: 'Jo Park', 'search.roles': ['Cook'] }, false);
  const { settings, problems } = loadProfile();
  assert.deepEqual(
    [settings.name, settings.search.locations, settings.outreach.school, settings.search.notes],
    ['Jo Park', [], '', ''],
  );
  assert.ok(!problems.some((p) => /ettings/.test(p)), problems.join());
  saveSettingsForm({ 'outreach.school': 'Fernhill' }, false);
  assert.deepEqual(
    [loadProfile().settings.search.roles, loadProfile().settings.outreach.school],
    [['Cook'], 'Fernhill'],
    'a second save leaves the first alone',
  );
});

test('an answer that happens to match the example is still your answer', () => {
  saveSettingsForm({ 'search.notes': parseSettings(exampleFile('settings')).settings.search.notes }, false);
  assert.ok(!loadProfile().problems.some((p) => /ettings/.test(p)), loadProfile().problems.join());
  assert.equal(settingsForm(false).values.search.notes, 'Can start two weeks after an offer.');
});

test('the version before a save is kept, except the example', () => {
  const backup = path.join(config.profileDir, 'resume.backup.md');
  writeProfileFile('resume', '# One');
  assert.ok(!fs.existsSync(backup), 'the example is not worth keeping');
  writeProfileFile('resume', '# Two');
  assert.deepEqual([fs.readFileSync(backup, 'utf8'), fs.readFileSync(resumeFile, 'utf8')], ['# One', '# Two']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(backup).mode & 0o077, 0);
});

test('answers become an "About you" page and nothing else is added', () => {
  const text = aboutFromAnswers({
    now: 'Biology graduate\nWorking in a cafe',
    start: 'In June',
    avoid: '# No sales <!-- x -->',
    other: 'ignored',
  });
  assert.equal(
    text,
    '# About me\n\n- Biology graduate\n- Working in a cafe\n\n## What I want\n\n- When I can start: In June\n\n## Watch out for\n\n- No sales  x\n',
  );
  assert.throws(() => aboutFromAnswers({}), /at least one/);
});

test('saving does not need Claude, and nothing is read from the example', () => {
  writeProfileFile('about', aboutFromAnswers({ want: 'A first job' }));
  writeProfileFile('resume', toMarkdown(layOutByRules(readResumeFile(file('morgan-tate.docx')))));
  assert.deepEqual(loadProfile().problems, []);
  assert.ok(!readProfileFile('settings')!.includes('Lakeview'));
});
