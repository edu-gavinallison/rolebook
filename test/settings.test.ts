import './setup.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { config, startupProblems } from '../server/config.ts';
import { createStarterFiles, DEFAULTS, loadProfile, parseSettings, stripComments } from '../server/settings.ts';
import { writeProfile } from './setup.ts';

const example = fs.readFileSync(path.join(config.exampleDir, 'settings.jsonc'), 'utf8');

test('the example settings are valid and show every option', () => {
  assert.deepEqual(parseSettings(example).problems, []);
  const keys = (o: any, at = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${at}${k}.`) : [`${at}${k}`],
    );
  assert.deepEqual(keys(JSON.parse(stripComments(example))).sort(), keys(DEFAULTS).sort());
});

test('docs/configuration.md mentions every option', () => {
  const docs = fs.readFileSync(path.join(config.promptsDir, '../docs/configuration.md'), 'utf8');
  const keys = (o: any, at = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' && !Array.isArray(v) && at === '' ? keys(v, `${k}.`) : [`${at}${k}`],
    );
  assert.deepEqual(
    keys(DEFAULTS).filter((k) => !docs.includes(`\`${k}\``)),
    [],
  );
});

test('comments and trailing commas are fine, and text that looks like a comment survives', () => {
  assert.deepEqual(JSON.parse(stripComments('{ "a": "http://x//y", /* no */ "b": [1, 2,], // no\n }')), {
    a: 'http://x//y',
    b: [1, 2],
  });
});

test('mistakes are explained', () => {
  const said = (json: string) => parseSettings(json).problems.join('\n');
  assert.match(said('{ "serch": {} }'), /"serch" isn't a setting/);
  assert.match(said('{ "search": { "roles": "Analyst" } }'), /"search.roles" should be a list/);
  assert.match(said('{ "search": { "helpers": 40 } }'), /from 1 to 8/);
  assert.match(said('{ "timezone": "Mars/Base" }'), /isn't a time zone/);
  assert.match(said('{ "companyCheck": { "enabled": true, "time": "6am" } }'), /24-hour time/);
  assert.match(said('{ "models": { "plan": "--dangerous" } }'), /isn't a model name/);
  assert.match(said('{ "name": "A" "b" }'), /can't be read/);
});

test('starter files are private, never overwrite yours, and never pass as a real profile', () => {
  assert.equal(createStarterFiles().length, 3);
  const resume = path.join(config.profileDir, 'resume.md');
  if (process.platform !== 'win32') assert.equal(fs.statSync(resume).mode & 0o077, 0);
  assert.match(loadProfile().problems.join('\n'), /still the made-up example/);
  fs.writeFileSync(resume, '# Me');
  assert.deepEqual(createStarterFiles(), []);
  assert.equal(fs.readFileSync(resume, 'utf8'), '# Me');
});

test('a finished profile has no problems', async () => {
  await writeProfile();
  assert.deepEqual(loadProfile().problems, []);
});

test('details left over from the example person are named', async () => {
  await writeProfile();
  for (const name of ['settings.jsonc', 'about.md', 'resume.md'])
    // Only the name was changed.
    fs.writeFileSync(
      path.join(config.profileDir, name),
      fs.readFileSync(path.join(config.exampleDir, name), 'utf8').replaceAll('Alex Rivera', 'Pat Tester'),
    );
  const said = loadProfile().problems.join('\n');
  for (const part of ['places', 'job titles', 'your school', 'about.md still has', 'resume.md still has'])
    assert.ok(said.includes(part), part);
  await writeProfile();
});

test('opening Rolebook to other devices needs a long token', () => {
  const base = { host: '127.0.0.1', token: '', port: 4321, claudeAuth: 'api-key', allowedHosts: [] as string[] };
  assert.deepEqual(startupProblems(base), []);
  assert.match(startupProblems({ ...base, host: '0.0.0.0' })[0], /ROLEBOOK_TOKEN/);
  assert.match(startupProblems({ ...base, host: '0.0.0.0', token: 'short' })[0], /ROLEBOOK_TOKEN/);
  assert.deepEqual(startupProblems({ ...base, host: '0.0.0.0', token: 'x'.repeat(16) }), []);
  assert.match(startupProblems({ ...base, allowedHosts: ['mac.local'] })[0], /ROLEBOOK_TOKEN/);
  assert.deepEqual(startupProblems({ ...base, allowedHosts: ['mac.local'], token: 'x'.repeat(16) }), []);
  assert.match(startupProblems({ ...base, claudeAuth: 'other' })[0], /CLAUDE_AUTH/);
});
