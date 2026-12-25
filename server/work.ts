// Things running in the background. One of each at a time, so a double click can't pay for the same work twice.
import { log, type Part } from './db.ts';

export interface Work {
  key: string;
  part: Part;
  label: string;
  step: string;
}
const running = new Map<string, Work>();
const endings = new Map<string, Promise<void>>();
export const listWork = () => [...running.values()];
export const isWorking = (key: string) => running.has(key);
/** Resolves when that work is over, or at once when there is none. */
export const whenDone = (key: string): Promise<void> => endings.get(key) ?? Promise.resolve();

export function startWork(
  key: string,
  part: Part,
  label: string,
  task: (progress: (step: string) => void) => Promise<unknown>,
): Promise<void> {
  if (running.has(key)) throw new Error("That's already running.");
  const work: Work = { key, part, label, step: '' };
  running.set(key, work);
  const ending = task((step) => void (work.step = step))
    .then(
      () => {},
      (e: Error) => {
        try {
          log(part, `${label}: ${e.message}`, 'warn');
        } catch (second) {
          // The database itself is the problem, such as a full disk. Say so where it can still be read, and carry on.
          console.error(`${label}: ${e.message} (and that couldn't be saved: ${(second as Error).message})`);
        }
      },
    )
    .finally(() => {
      running.delete(key);
      endings.delete(key);
    });
  endings.set(key, ending);
  return ending;
}
