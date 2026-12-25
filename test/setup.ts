// Import this first in every test. It points Rolebook at a throwaway folder, so tests never see your profile or data,
// at a Claude command that doesn't exist, so no test can spend money, and away from the internet.
import dns from 'node:dns';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { after } from 'node:test';

export const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolebook-test-'));
Object.assign(process.env, {
  ROLEBOOK_PROFILE: path.join(dir, 'profile'),
  ROLEBOOK_DATA: path.join(dir, 'data'),
  ROLEBOOK_DEMO: process.env.TEST_DEMO ?? '0',
  ROLEBOOK_DEMO_DELAY_MS: '0',
  CLAUDE_BIN: path.join(dir, 'no-such-claude'),
  CLAUDE_AUTH: 'api-key',
  ANTHROPIC_API_KEY: 'test-key',
  HOST: '127.0.0.1',
  PORT: '4321',
  ROLEBOOK_TOKEN: '',
  ROLEBOOK_ALLOWED_HOSTS: '',
});
// A test that forgets its stand-in must not read real websites: names aren't looked up, and the test file fails.
const lookedUp: string[] = [];
const lookup = dns.lookup;
dns.lookup = ((name: string, ...rest: any[]) => {
  if (name === 'localhost' || net.isIP(name)) return (lookup as any)(name, ...rest);
  lookedUp.push(name);
  const refused = Object.assign(new Error(`Tests don't use the internet (${name})`), { code: 'ENOTFOUND' });
  process.nextTick(rest.at(-1), refused);
}) as typeof dns.lookup;

after(() => {
  const names = [...new Set(lookedUp)];
  if (names.length) throw new Error(`A test tried to reach the internet: ${names.slice(0, 5).join(', ')}`);
});
after(() => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* Windows keeps the open database file; the system clears its temp folder. */
  }
});

/** A complete profile that isn't the example one. */
export async function writeProfile() {
  const { config } = await import('../server/config.ts');
  fs.mkdirSync(config.profileDir, { recursive: true });
  const read = (name: string) =>
    fs.readFileSync(path.join(config.exampleDir, name), 'utf8').replaceAll('Alex Rivera', 'Sam Example');
  const write = (name: string, text: string) => fs.writeFileSync(path.join(config.profileDir, name), text);
  // The example's shape, with every line and personal setting changed.
  for (const name of ['about.md', 'resume.md']) write(name, read(name).replace(/^(### .*|[^#\n<].*)$/gm, '$1 too'));
  const { stripComments } = await import('../server/settings.ts');
  const s = JSON.parse(stripComments(read('settings.jsonc')));
  Object.assign(s.search, { roles: ['Baker'], locations: ['Leeds'], notes: '' });
  Object.assign(s.filter, { titleHasAny: ['baker'], locationHasAny: [] });
  Object.assign(s, { alreadySettled: [] });
  s.outreach.school = '';
  write('settings.jsonc', JSON.stringify(s, null, 2));
}
