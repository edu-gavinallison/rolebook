// Starts one of Rolebook's TypeScript files. An older Node.js can't read those at all and stops with a long error, so this
// file is plain JavaScript that any version can run, and says what to do instead.
const [major] = process.versions.node.split('.').map(Number);
if (major < 24) {
  console.error(`Rolebook needs Node.js 24 or newer. This is ${process.version}. Get it from https://nodejs.org.`);
  process.exit(1);
}
import(new URL(`../${process.argv[2]}`, import.meta.url).href);
