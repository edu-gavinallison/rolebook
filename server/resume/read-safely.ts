// A small file can be built so that reading it takes minutes or fills the memory. So files are read in a thread of their
// own, with a time and memory limit, and the app keeps working whatever happens there.
import { Worker } from 'node:worker_threads';

const MOST_MS = 10_000;
const MOST_MEMORY_MB = 512;

export function readSafely(file: Buffer, mostMs = MOST_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./read-worker.ts', import.meta.url), {
      workerData: file,
      execArgv: [], // Options such as --watch are for the app, not for this.
      resourceLimits: { maxOldGenerationSizeMb: MOST_MEMORY_MB },
    });
    const fail = (why: string) => reject(new Error(`${why} Copy the text and paste it instead.`));
    const timer = setTimeout(() => {
      fail('This file takes too long to read.');
      void worker.terminate();
    }, mostMs);
    worker.on('message', (m: { text?: string; error?: string }) =>
      m.error ? reject(new Error(m.error)) : resolve(m.text!),
    );
    worker.on('error', () => fail("This file couldn't be read."));
    worker.on('exit', () => {
      clearTimeout(timer);
      fail("This file couldn't be read."); // Does nothing if there was already an answer.
    });
  });
}
