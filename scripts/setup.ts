// First-run setup: makes your own files and says what is still missing. Safe to run again; it never overwrites.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../server/config.ts';
import { aiProblem } from '../server/ai/claude.ts';
import { createStarterFiles, loadProfile } from '../server/settings.ts';

const envFile = path.join(ROOT, '.env');
if (!fs.existsSync(envFile)) {
  fs.copyFileSync(path.join(ROOT, '.env.example'), envFile);
  fs.chmodSync(envFile, 0o600);
  console.log('Made .env');
}
for (const name of createStarterFiles()) console.log(`Made ${path.relative(ROOT, path.join(config.profileDir, name))}`);

const todo = loadProfile().problems;
try {
  // Windows installs commands as .cmd files, which only start through a shell.
  execFileSync(config.claudeBin, ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' });
} catch {
  todo.push('Install Claude Code (https://code.claude.com/docs) to use search, résumé and outreach. The board and the company check work without it.');
}
const ai = aiProblem();
if (ai) todo.push(ai);

console.log(todo.length ? `\nStill to do:\n${todo.map((t) => `  • ${t}`).join('\n')}\n\nThen run: npm start` : '\nAll set. Run: npm start');
