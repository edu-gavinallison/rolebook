// Where Rolebook keeps things, and the few options that belong to the machine rather than to you.
// Everything about your search (roles, places, schedule, models…) lives in profile/settings.jsonc instead.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  /* No .env file: the defaults below apply. */
}

const env = (key: string, fallback = '') => process.env[key]?.trim() || fallback;

/** Demo mode: made-up data, its own database, no network and no AI calls. */
export const demo = process.argv.includes('--demo') || env('ROLEBOOK_DEMO') === '1';

/** Demo mode reads the example profile and keeps its own data, so it can never touch yours. */
export const config = {
  demo,
  port: Number(env('PORT', demo ? '4320' : '4321')),
  host: env('HOST', '127.0.0.1'),
  token: env('ROLEBOOK_TOKEN'),
  /** Extra host names the app may be opened under, for people who put it behind a proxy. */
  allowedHosts: env('ROLEBOOK_ALLOWED_HOSTS')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
  claudeBin: env('CLAUDE_BIN', 'claude'),
  /** "api-key" (default) or "claude-code". See docs/claude-access.md. */
  claudeAuth: env('CLAUDE_AUTH', 'api-key'),
  hasApiKey: Boolean(env('ANTHROPIC_API_KEY')),
  promptsDir: path.join(ROOT, 'prompts'),
  exampleDir: path.join(ROOT, 'profile.example'),
  profileDir: demo ? path.join(ROOT, 'profile.example') : path.resolve(ROOT, env('ROLEBOOK_PROFILE', 'profile')),
  dataDir: path.resolve(ROOT, env('ROLEBOOK_DATA', 'data'), demo ? 'demo' : ''),
};

export const isLoopback = (host: string) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);

/** Problems that must stop the server from starting, in words that say what to do. */
export function startupProblems(
  c: Pick<typeof config, 'host' | 'token' | 'port' | 'claudeAuth' | 'allowedHosts'> = config,
): string[] {
  const out: string[] = [];
  if (!Number.isInteger(c.port) || c.port < 1 || c.port > 65535)
    out.push('PORT in .env must be a number from 1 to 65535.');
  if (!isLoopback(c.host) && c.token.length < 16)
    out.push(
      `HOST is ${c.host}, which lets other devices reach Rolebook. Set ROLEBOOK_TOKEN in .env to a secret of at least 16 characters first, or remove HOST to keep it on this computer.`,
    );
  if (c.allowedHosts.length && c.token.length < 16)
    out.push(
      'ROLEBOOK_ALLOWED_HOSTS lets Rolebook be opened under another name, often from other devices. Set ROLEBOOK_TOKEN in .env to a secret of at least 16 characters first, or remove ROLEBOOK_ALLOWED_HOSTS.',
    );
  if (!['api-key', 'claude-code'].includes(c.claudeAuth))
    out.push('CLAUDE_AUTH in .env must be "api-key" or "claude-code".');
  return out;
}

export function ensureDataDir() {
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
}
