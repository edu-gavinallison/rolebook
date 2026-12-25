// The names of things, and dates in plain words.

export const STAGES = {
  new: 'New',
  to_apply: 'To apply',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
};
/** The board starts once a job has a résumé. New ones have their own page. */
export const BOARD = Object.fromEntries(Object.entries(STAGES).filter(([key]) => key !== 'new'));
export const DONE = { rejected: 'Not selected', passed: 'Passed on', closed: 'Posting closed' };
export const CONTACT = { to_contact: 'To contact', contacted: 'Contacted', replied: 'Replied', not_now: 'Not now' };
export const PARTS = { search: 'Search', resume: 'Résumé', review: 'Review', outreach: 'Outreach', app: 'Board' };

const today = () => new Date().toLocaleDateString('en-CA');
export const dayDiff = (date) =>
  Math.round((Date.parse(`${date}T12:00`) - Date.parse(`${today()}T12:00`)) / 86_400_000);
export function nearDay(date) {
  const d = dayDiff(date);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d} days late`;
  return new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
export const shortDate = (date) =>
  new Date(`${date}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export function ago(utc) {
  const min = Math.max(0, (Date.now() - Date.parse(utc.includes('T') ? utc : `${utc.replace(' ', 'T')}Z`)) / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} hr ago`;
  const days = Math.round(min / 1440);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
