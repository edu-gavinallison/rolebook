# Contributing

Thanks for helping. Bug reports, clearer wording and small fixes are as welcome as features.

## Before you start

For anything bigger than a small fix, open an issue first so we can agree on the approach.

Some things are part of what Rolebook is, and won't change:

- It never submits an application, sends a message or signs in to a site for someone.
- It never adds a fact to a résumé, and a person can always see what changed.
- It reads only job sources that allow it. See [job sources](docs/job-sources.md).
- AI calls get no tools beyond web search, and personal data is stored only on the person's computer. What each
  step sends to Claude is listed in [privacy](docs/privacy.md), which has to stay true.

## Set up

You need Node.js 24 or newer.

```bash
npm install
npm run dev
```

`npm run dev` runs the demo at <http://localhost:4320> and restarts when a server file changes. Reload the page after changing something in
`web/`. You don't need a Claude account. If the port is taken, use another, such as `PORT=4330 npm run dev` on a Mac or Linux.

[How it works](docs/how-it-works.md#map-of-the-code) has a map of the code.

## Before you open a pull request

```bash
npm run check
```

That runs the same things as the check on GitHub: the formatting, the types and the tests. `npm run format` fixes the
formatting for you. A single test file runs with `node --test test/resume.test.ts`.

- Add a test for a bug you fix or a rule you add. Tests can't use the internet or call Claude: `test/setup.ts` sees to that, so
  import it first. `test/screens.test.ts` runs the browser code without a browser.
- Check screens at phone width and with the keyboard alone.
- Use made-up people and companies, marked "(demo)", with example.com links. Never include a real résumé, contact or key.
- If you add a setting, add it to `profile.example/settings.jsonc` and `docs/configuration.md`. A test checks both.
- To add an employer to `companies.json`, put `["Name", "greenhouse", "board"]` in alphabetical order, using the last part of its
  job page's address. It should have early-career jobs. No staffing agencies or sites that repost other employers' jobs.
- Say in the pull request if AI wrote part of it, and make sure you understand all of it.

## Style

- Plain words, in the app and in the docs. An error should say what to do next.
- Small files and few layers. Comments explain why, not what.
- No runtime dependencies. If you think one is worth it, make the case in an issue.

By contributing, you agree that your work is shared under the [MIT license](LICENSE), and to follow the
[code of conduct](CODE_OF_CONDUCT.md).
