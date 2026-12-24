// Import this first in every test. It points Rolebook at a throwaway folder, so tests never see your profile or data,
// and at a Claude command that doesn't exist, so no test can spend money.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

export const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolebook-test-'));
Object.assign(process.env, {
  ROLEBOOK_PROFILE: path.join(dir, 'profile'), ROLEBOOK_DATA: path.join(dir, 'data'), ROLEBOOK_DEMO: process.env.TEST_DEMO ?? '0', ROLEBOOK_DEMO_DELAY_MS: '0',
  CLAUDE_BIN: path.join(dir, 'no-such-claude'), CLAUDE_AUTH: 'api-key', ANTHROPIC_API_KEY: 'test-key', HOST: '127.0.0.1', PORT: '4321', ROLEBOOK_TOKEN: '', ROLEBOOK_ALLOWED_HOSTS: '',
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
  for (const name of ['settings.jsonc', 'about.md', 'resume.md'])
    fs.writeFileSync(path.join(config.profileDir, name), fs.readFileSync(path.join(config.exampleDir, name), 'utf8').replaceAll('Alex Rivera', 'Sam Example'));
}
