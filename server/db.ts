// The SQLite database, built into Node. One file in data/, and nothing leaves your computer.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config, ensureDataDir } from './config.ts';

ensureDataDir();
const file = path.join(config.dataDir, 'rolebook.db');
/** How long a write waits when another program, such as a backup, has the file. */
const PATIENCE_MS = 5000;
if (config.demo) for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true }); // The demo starts fresh each time.

// Private from the start: SQLite gives its two side files (-wal and -shm) the same permissions as the main one.
fs.closeSync(fs.openSync(file, 'a', 0o600));
if (process.platform !== 'win32')
  for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.chmodSync(f, 0o600);

export const db = new DatabaseSync(file, { timeout: PATIENCE_MS });
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;                -- what you delete is overwritten, not just marked as free

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  company TEXT NOT NULL,
  title TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'new',      -- see STAGES in jobs/tracker.ts
  url TEXT, location TEXT, work_mode TEXT, salary TEXT, posted_at TEXT,
  score INTEGER, fit TEXT,                -- set by the ranking step: 0 to 100, and why
  source TEXT NOT NULL DEFAULT 'you',     -- search | company-check | you
  live_status TEXT, live_note TEXT, live_checked_at TEXT,   -- live | closed | unverified
  posting_text TEXT, posting_typed INTEGER NOT NULL DEFAULT 0,   -- 1 when you typed or pasted it, so nothing replaces it
  people_looked_at TEXT, people_problem TEXT,
  applied_on TEXT, next_step TEXT, next_date TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kits (
  job_id INTEGER PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
  status TEXT NOT NULL,                   -- building | ready | failed
  kit TEXT, error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  name TEXT NOT NULL, title TEXT, company TEXT, url TEXT,
  why TEXT, note TEXT, email_subject TEXT, email_draft TEXT,
  status TEXT NOT NULL DEFAULT 'to_contact',  -- to_contact | contacted | replied | not_now
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,               -- simplified name, so "Acme, Inc." and "Acme" are one company
  careers_url TEXT, system TEXT, board TEXT,
  last_match_at TEXT, last_checked_at TEXT, last_result TEXT,
  open_total INTEGER, open_matching INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0,      -- you removed it, so the starter list won't bring it back
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS skipped (       -- openings that were looked at and left out, so they aren't read again
  url TEXT PRIMARY KEY,
  company TEXT NOT NULL, title TEXT NOT NULL, reason TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other',     -- level | rank | repeat | you | other. The first two are looked at again when your settings change
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS runs (          -- one row per AI call. The prompt itself is not stored.
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL, model TEXT NOT NULL,
  cost_usd REAL NOT NULL DEFAULT 0, duration_ms INTEGER NOT NULL DEFAULT 0, error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  part TEXT NOT NULL,                     -- search | resume | review | outreach | app
  level TEXT NOT NULL DEFAULT 'info', message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Remembers the highest number a deleted role had. New roles count on from there: see addJobs in jobs/tracker.ts.
CREATE TRIGGER IF NOT EXISTS keep_job_number AFTER DELETE ON jobs BEGIN
  INSERT INTO kv(key, value) VALUES('last_job', OLD.id)
    ON CONFLICT(key) DO UPDATE SET value = MAX(CAST(value AS INTEGER), OLD.id);
END;
`);
/** Columns added after the first release, for databases made before them. */
function addColumn(table: string, column: string, type: string): boolean {
  const there = db.prepare(`SELECT 1 FROM pragma_table_info(?) WHERE name = ?`).get(table, column);
  if (!there) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  return !there;
}
addColumn('jobs', 'posting_typed', 'INTEGER NOT NULL DEFAULT 0');
addColumn('jobs', 'people_problem', 'TEXT');
if (addColumn('skipped', 'kind', `TEXT NOT NULL DEFAULT 'other'`))
  db.exec(`UPDATE skipped SET kind = 'level' WHERE reason LIKE 'It asks for % years of experience'
    OR reason IN ('It is an internship', 'The title is for someone more senior')`);

// A résumé that was being written when the app closed won't finish on its own.
db.exec(
  `UPDATE kits SET status = 'failed', error = 'Rolebook closed before this finished. Try again.' WHERE status = 'building'`,
);
// A new job whose résumé is ready belongs on the board.
db.exec(
  `UPDATE jobs SET stage = 'to_apply' WHERE stage = 'new' AND id IN (SELECT job_id FROM kits WHERE status = 'ready')`,
);

export const all = <T = any>(sql: string, ...args: SQLInputValue[]) => db.prepare(sql).all(...args) as T[];
export const get = <T = any>(sql: string, ...args: SQLInputValue[]) => db.prepare(sql).get(...args) as T | undefined;
export const run = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args);

export const kv = {
  get: <T>(key: string, fallback: T): T => {
    const row = get<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
    return row ? JSON.parse(row.value) : fallback;
  },
  set: (key: string, value: unknown) =>
    void run(
      'INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value),
    ),
};

export type Part = 'search' | 'resume' | 'review' | 'outreach' | 'app';
/** Add a line to the activity list on the Today screen. */
export function log(part: Part, message: string, level: 'info' | 'warn' = 'info') {
  run('INSERT INTO events(part, level, message) VALUES(?, ?, ?)', part, level, message.slice(0, 500));
  run('DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - 1000');
}
