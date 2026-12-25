// docs/privacy.md lists what each AI step is sent. Here every personal field holds a word of its own, each step is run
// with a stand-in for Claude, and the words that arrive are compared with that list. If this test changes, so must the page.
import { dir, writeProfile } from './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const bin = path.join(dir, 'claude');
const calls = path.join(dir, 'calls');
process.env.CLAUDE_BIN = bin;

/** The first words of each prompt tell which step it is. */
const STEPS: Record<string, RegExp> = {
  layout: /^Sort the text of a résumé/,
  plan: /^Plan a web search/,
  search: /^You are one of several helpers/,
  rank: /^Score these job openings/,
  resume: /^Tailor a résumé/,
  review: /^Check a tailored résumé/,
  people: /^Find \d people/,
};
const WANTS = ['zzroles', 'zzlevel', 'zzplaces', 'zzindustries', 'zzavoid', 'zzsearchnotes'];
const JOB = ['zzjobtitle', 'zzcompany'];
const SENT: Record<string, string[]> = {
  layout: ['zzname', 'zzcontact', 'zzline', 'zzreference', 'zzstreet'],
  plan: WANTS,
  search: WANTS,
  rank: [...WANTS, 'zzabout', ...JOB, 'zzplace', 'zzposting'],
  resume: ['zzline', 'zzabout', ...JOB, 'zzposting', 'zzneversay', 'zzsettled'],
  review: ['zzline', 'zzabout', ...JOB, 'zzposting', 'zzsettled'],
  people: ['zzname', 'zzschool', 'zzabout', 'zzlookfor', 'zztone', ...JOB, 'zzplace'],
};

test(
  'each AI step is sent what the privacy page says, and nothing more',
  { skip: process.platform === 'win32' },
  async () => {
    fs.writeFileSync(
      bin,
      `#!${process.execPath}
const prompt = require('fs').readFileSync(0, 'utf8');
require('fs').appendFileSync(${JSON.stringify(calls)}, prompt + '\\n=====\\n');
const answer = prompt.startsWith('Sort') ? { name: 'A', sections: [{ title: 'Work', entries: [{ lines: [{ text: 'x' }] }] }] } : { angles: [], rows: [], roles: [], rewrites: {}, lines: [], people: [] };
console.log(JSON.stringify({ result: JSON.stringify(answer), total_cost_usd: 0 }));`,
      { mode: 0o755 },
    );
    await writeProfile();
    const file = (name: string) => path.join(dir, 'profile', name);
    const s = JSON.parse(fs.readFileSync(file('settings.jsonc'), 'utf8'));
    s.name = 'zzname';
    Object.assign(s.search, {
      roles: ['zzroles'],
      level: 'zzlevel',
      locations: ['zzplaces'],
      industries: ['zzindustries'],
      avoid: ['zzavoid'],
      notes: 'zzsearchnotes',
    });
    Object.assign(s.outreach, { school: 'zzschool', lookFor: ['zzlookfor'], tone: 'zztone' });
    s.resume.neverSay = ['zzneversay'];
    s.alreadySettled = ['zzsettled'];
    fs.writeFileSync(file('settings.jsonc'), JSON.stringify(s));
    fs.writeFileSync(file('about.md'), '# About me\n\nzzabout');
    const resume =
      '# zzname\n\nzzcontact@example.com\n\n## Work\n\n- zzline baked bread every day of the week\n- zzreference@example.com knows my work\n\n## Contact\n\n- 12 zzstreet';
    fs.writeFileSync(file('resume.md'), resume);

    const { run } = await import('../server/db.ts');
    const { loadProfile } = await import('../server/settings.ts');
    const { rankNew } = await import('../server/jobs/rank.ts');
    const { runSearch } = await import('../server/jobs/search.ts');
    const { findPeople } = await import('../server/outreach.ts');
    const { buildKit } = await import('../server/resume/kit.ts');
    const { layOutWithClaude } = await import('../server/resume/layout.ts');

    const id = Number(
      run(
        `INSERT INTO jobs(company, title, location, source, posting_text, notes, next_step)
       VALUES('zzcompany', 'zzjobtitle', 'zzplace', 'search', ?, 'zzmynotes', 'zznextstep')`,
        `zzposting ${'You will bake bread every day. '.repeat(20)}`,
      ).lastInsertRowid,
    );
    run(`INSERT INTO contacts(job_id, name, note) VALUES(?, 'zzcontactperson', 'zzdraft')`, id);
    const { settings } = loadProfile();
    await layOutWithClaude(resume, settings);
    await runSearch();
    await rankNew(settings, loadProfile().about!);
    await buildKit(id);
    await findPeople(id);

    const prompts = fs.readFileSync(calls, 'utf8').split('\n=====\n').filter(Boolean);
    for (const [step, starts] of Object.entries(STEPS)) {
      const mine = prompts.filter((p) => starts.test(p));
      assert.ok(mine.length, `${step} ran`);
      const words = new Set(mine.flatMap((p) => p.match(/zz[a-z]+/g) ?? []));
      assert.deepEqual([...words].sort(), [...SENT[step]].sort(), step);
    }
    assert.ok(
      prompts.every((p) => Object.values(STEPS).some((starts) => starts.test(p))),
      'no other kind of call',
    );
  },
);
