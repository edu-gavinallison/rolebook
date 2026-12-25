// Things running in the background. One of each at a time, so a double click can't pay for the same work twice.
import { log, type Part } from './db.ts';

export interface Work {
  key: string;
  part: Part;
  label: string;
  step: string;
}
const running = new Map<string, Work>();
export const listWork = () => [...running.values()];

export function startWork(
  key: string,
  part: Part,
  label: string,
  task: (progress: (step: string) => void) => Promise<unknown>,
): Promise<void> {
  if (running.has(key)) throw new Error("That's already running.");
  const work: Work = { key, part, label, step: '' };
  running.set(key, work);
  return task((step) => void (work.step = step))
    .then(
      () => {},
      (e: Error) => log(part, `${label}: ${e.message}`, 'warn'),
    )
    .finally(() => running.delete(key));
}
