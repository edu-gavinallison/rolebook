// Starts Rolebook.
import { config, startupProblems, isLoopback } from './config.ts';

const [major] = process.versions.node.split('.').map(Number);
if (major < 24) {
  console.error(`Rolebook needs Node.js 24 or newer. This is ${process.version}. Get it from https://nodejs.org.`);
  process.exit(1);
}
const problems = startupProblems();
if (problems.length) {
  console.error(`Rolebook can't start yet:\n${problems.map((p) => `  • ${p}`).join('\n')}`);
  process.exit(1);
}

// Loaded after the checks above, so a wrong setting gives a message rather than a stack trace.
const { createServer } = await import('./http.ts');
const { startScheduler } = await import('./scheduler.ts');
if (config.demo) (await import('./demo-data.ts')).fillSampleBoard();

const server = createServer();
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? `Port ${config.port} is already in use. Is Rolebook already running? Set PORT in .env to use another.`
      : `Rolebook couldn't start: ${e.message}`,
  );
  process.exit(1);
});
server.listen(config.port, config.host, () => {
  console.log(
    `Rolebook is running${config.demo ? ' with made-up demo data' : ''}. Open http://${isLoopback(config.host) ? 'localhost' : config.host}:${config.port}\nPress Ctrl+C to stop.`,
  );
  if (!config.demo) startScheduler();
});
