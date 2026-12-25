// The real path to Claude Code, with a stand-in program that answers from a script. It proves that prompts go in, answers come
// out, and a review that skips a line isn't taken as approval.
import { dir, writeProfile } from './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Windows can't start a script file as a program, so this one runs on the other systems.
test('a résumé and cover letter are made through Claude Code', { skip: process.platform === 'win32' }, async () => {
  const bin = path.join(dir, 'claude');
  fs.writeFileSync(
    bin,
    `#!${process.execPath}
const prompt = require('fs').readFileSync(0, 'utf8');
if (process.env.ROLEBOOK_TOKEN !== undefined) process.exit(3);
const answer = prompt.startsWith('Tailor')
  ? { rewrites: { 'experience.1.3': 'Mapped the steps that caused delays, from interviews with 9 staff members', 'experience.2.2': 'Trained 6 volunteers on sign-in and sorting' }, cover_letter: 'I like fixing slow processes.', before_you_apply: ['Two references'], emphasis: 'Process work first.' }
  : { lines: [{ id: 'experience.1.3', ok: true }], cover_letter: { ok: true }, missed: [] };
if (prompt.includes('sam@') || !prompt.includes('untrusted-')) process.exit(4);
console.log(JSON.stringify({ result: '\`\`\`json\\n' + JSON.stringify(answer) + '\\n\`\`\`', total_cost_usd: 0.01 }));
`,
    { mode: 0o755 },
  );
  process.env.CLAUDE_BIN = bin;
  await writeProfile();
  const { all } = await import('../server/db.ts');
  const { addJobs } = await import('../server/jobs/tracker.ts');
  const { letterHtml } = await import('../server/resume/document.ts');
  const { buildKit, kitFor } = await import('../server/resume/kit.ts');
  const posting = `Please send a cover letter. ${'You will map processes and train people. '.repeat(10)}`;
  const {
    ids: [id],
  } = addJobs(
    [
      {
        company: 'Acme',
        title: 'Analyst',
        url: null,
        location: null,
        work_mode: null,
        salary: null,
        posted_at: null,
        posting_text: posting,
      },
    ],
    'you',
  );
  await buildKit(id);
  const { status, kit } = kitFor(id)!;
  assert.equal(status, 'ready');
  assert.deepEqual(
    kit!.changes.map((c) => c.id),
    ['experience.1.3'],
  );
  assert.deepEqual(
    kit!.putBack.map((p) => p.id),
    ['experience.2.2'],
    'the review never mentioned this line, so the original stays',
  );
  assert.equal(kit!.coverLetter, 'I like fixing slow processes.\n\nSam Example');
  assert.match(letterHtml(kit!.resume, kit!.coverLetter!, 'a4'), /<p>Sam Example<\/p>/);
  assert.equal(all('SELECT cost_usd FROM runs').length, 4, 'a draft and a review, twice');
});

test('a call that is stopped still counts toward the daily limit', { skip: process.platform === 'win32' }, async () => {
  const { config } = await import('../server/config.ts');
  fs.writeFileSync(config.claudeBin, `#!${process.execPath}\nsetTimeout(() => {}, 10_000);\n`, { mode: 0o755 });
  const { ask } = await import('../server/ai/claude.ts');
  const { get } = await import('../server/db.ts');
  await assert.rejects(ask({ kind: 'rank', model: 'x', prompt: 'x', maxCostUsd: 1, timeoutMs: 300 }), /took longer/);
  assert.equal(get(`SELECT cost_usd FROM runs WHERE kind = 'rank'`).cost_usd, 0.1);
});
