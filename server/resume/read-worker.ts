// Reads one file away from the rest of the app. See readSafely() in read-safely.ts.
import { parentPort, workerData } from 'node:worker_threads';
import { readResumeFile } from './read.ts';

try {
  parentPort!.postMessage({ text: readResumeFile(Buffer.from(workerData)) });
} catch (e) {
  parentPort!.postMessage({ error: (e as Error).message });
}
