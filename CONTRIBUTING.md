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
`web/`. You don't need a Claude account.

## Before you open a pull request

```bash
npm run typecheck
npm test
```

- Add a test for a bug you fix or a rule you add. Tests must not use the network or call Claude.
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
