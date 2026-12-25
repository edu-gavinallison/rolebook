// Prompts are Markdown files in prompts/. To change one without touching the original, copy it to profile/prompts/
// with the same name: your copy wins, and updates to Rolebook won't overwrite it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.ts';
import type { Settings } from '../settings.ts';

export function fillPrompt(name: string, values: Record<string, string>): string {
  const mine = path.join(config.profileDir, 'prompts', `${name}.md`);
  const text = fs.readFileSync(fs.existsSync(mine) ? mine : path.join(config.promptsDir, `${name}.md`), 'utf8');
  // One pass, so a {{word}} inside someone's posting is left as plain text.
  return text.replace(/<!--[\s\S]*?-->\s*/g, '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key))
      throw new Error(
        `prompts/${name}.md uses {{${key}}}, which Rolebook doesn't provide. Available: ${Object.keys(values).join(', ')}.`,
      );
    return values[key];
  });
}

/** Wrap text from the web in tags with a random name, so the text can't close them and pose as instructions. */
export function untrusted(text: string, maxLength = 9000): string {
  const tag = `untrusted-${crypto.randomBytes(6).toString('hex')}`;
  return `<${tag}>\n${text.slice(0, maxLength)}\n</${tag}>`;
}

export const bullets = (items: string[], empty = '(none)') =>
  items.length ? items.map((i) => `- ${i}`).join('\n') : empty;

/** What the person is looking for, from settings.jsonc. No name or résumé in it. */
export function targetsText(s: Settings): string {
  const { roles, level, locations, industries, avoid, notes } = s.search;
  return [
    `Roles: ${roles.join('; ')}`,
    level && `Level: ${level}`,
    locations.length && `Places: ${locations.join('; ')}`,
    `Industries: ${industries.length ? industries.join('; ') : 'any'}`,
    avoid.length && `Avoid: ${avoid.join('; ')}`,
    notes && `Notes: ${notes}`,
  ]
    .filter(Boolean)
    .join('\n');
}
