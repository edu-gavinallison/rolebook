// Starts Rolebook.
import http from 'node:http';
import { config, startupProblems, isLoopback } from './config.ts';

const problems = startupProblems();
if (problems.length) {
  console.error(`Rolebook can't start yet:\n${problems.map((p) => `  • ${p}`).join('\n')}`);
  process.exit(1);
}

const cannotStart = (e: NodeJS.ErrnoException) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? `Port ${config.port} is already in use. Is Rolebook already running? Set PORT in .env to use another.`
      : `Rolebook couldn't start: ${e.message}`,
  );
  process.exit(1);
};
// Before the database is opened: starting tidies up after the last run, which would disturb a Rolebook that's running.
await new Promise<void>((done) => {
  const probe = http.createServer().on('error', cannotStart);
  probe.listen(config.port, config.host, () => probe.close(() => done()));
});

// Loaded after the checks above, so a wrong setting gives a message rather than a stack trace.
const { createServer } = await import('./http.ts');
const { startScheduler } = await import('./scheduler.ts');
if (config.demo) (await import('./demo-data.ts')).fillSampleBoard();

const server = createServer();
server.on('error', cannotStart);
server.listen(config.port, config.host, () => {
  console.log(
    `Rolebook is running${config.demo ? ' with made-up demo data' : ''}. Open http://${isLoopback(config.host) ? 'localhost' : config.host}:${config.port}\nPress Ctrl+C to stop.`,
  );
  if (!config.demo) startScheduler();
});
