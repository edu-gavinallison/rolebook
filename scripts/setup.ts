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
  execFileSync(config.claudeBin, ['--version'], { stdio: 'ignore' }); // Started the way the app starts it, so a pass here means the AI steps can run.
} catch {
  todo.push(
    (aiProblem()?.includes('CLAUDE_BIN')
      ? aiProblem()!
      : 'Install Claude Code (https://code.claude.com/docs) for ranking, résumés and messages. Finding jobs works without it.') +
      (process.platform === 'win32'
        ? " If you installed it with npm, set CLAUDE_BIN in .env to the full path of claude.exe: Rolebook can't start the .cmd file npm makes."
        : ''),
  );
}
if (config.claudeAuth === 'api-key' && !config.hasApiKey)
  todo.push('Rolebook needs an API key to use Claude. The Setup screen shows how to add one.');

const { autopilot, search } = loadProfile().settings;
const cost =
  autopilot.enabled || search.weekly.enabled
    ? `\nGood to know: once it's set up, Rolebook uses Claude by itself, up to about $${autopilot.maxCostPerDayUsd} a day${search.weekly.enabled ? ', including a weekly web search' : ''}. To change that, see "Each day" in Settings on the Setup screen.`
    : '';

const page = `http://localhost:${config.port}/#/setup`;
console.log(
  todo.length
    ? `\nNext: run npm start, then open ${page}\nYou can drop in your résumé, fill in your settings and answer a few questions there. No files to edit.\n\nStill to do:\n${todo.map((t) => `  • ${t}`).join('\n')}\n${cost}`
    : `\nAll set. Run: npm start\n${cost}`,
);
