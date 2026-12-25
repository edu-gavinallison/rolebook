// The daily limit on what Rolebook spends by itself.
import { get } from './db.ts';
import type { Settings } from './settings.ts';

export const spentToday = () =>
  get<{ cost: number }>(
    `SELECT COALESCE(SUM(cost_usd), 0) AS cost FROM runs WHERE date(created_at, 'localtime') = date('now', 'localtime')`,
  )!.cost;

/** Checked before each new step. A step that has begun is finished, so a day can end a little over. */
export const canSpend = (s: Settings) => spentToday() < s.autopilot.maxCostPerDayUsd;
