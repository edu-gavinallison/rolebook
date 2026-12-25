// What the AI steps have cost, for the card on the Setup screen. Every call is recorded in the "runs" table.
import { all } from './db.ts';

/** What each kind of call is for, in the words used on screen. */
const PURPOSE: Record<string, string> = {
  rank: 'Ranking new jobs',
  resume: 'Tailored résumés',
  review: 'Tailored résumés',
  outreach: 'People and messages',
  plan: 'Web search',
  search: 'Web search',
  layout: 'Sorting your résumé',
};

export function usage(now = new Date()) {
  const byPurpose = new Map<string, { label: string; cost: number; calls: number }>();
  for (const r of all<{ kind: string; cost: number; calls: number }>(
    `SELECT kind, SUM(cost_usd) AS cost, COUNT(*) AS calls FROM runs WHERE created_at > datetime('now', '-30 days') GROUP BY kind`,
  )) {
    const label = PURPOSE[r.kind] ?? 'Other';
    const row = byPurpose.get(label) ?? { label, cost: 0, calls: 0 };
    byPurpose.set(label, { label, cost: row.cost + r.cost, calls: row.calls + r.calls });
  }
  const spent = new Map(
    all<{ day: string; cost: number }>(
      `SELECT date(created_at, 'localtime') AS day, SUM(cost_usd) AS cost FROM runs WHERE created_at > datetime('now', '-9 days') GROUP BY day`,
    ).map((r) => [r.day, r.cost]),
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i).toLocaleDateString('en-CA');
    return { date, cost: spent.get(date) ?? 0 };
  });
  return { purposes: [...byPurpose.values()].sort((a, b) => b.cost - a.cost), days };
}
