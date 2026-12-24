<p align="center"><img src="web/icon.svg" alt="" width="88"></p>
<h1 align="center">Rolebook</h1>
<p align="center">AI that handles the busywork of a job search, while you make the calls.<br>
It searches, ranks, tailors and drafts. <strong>You apply, and you press Send.</strong></p>
<p align="center"><a href="https://rolebook.gavinallison.com"><strong>Watch the video</strong></a> · <a href="#quick-start">Quick start</a> · <a href="docs/configuration.md">Configuration</a> · <a href="docs/privacy.md">Privacy</a></p>

![The Today screen: new roles ranked by fit, what is waiting on you, and recent activity](docs/images/today.png)

Rolebook is a small web app that runs on your own computer. Your résumé, job list and notes stay in two folders there.
The AI steps run through your own copy of [Claude Code](https://code.claude.com/docs), with your own Claude access.

## What it does

- **Search.** Once a week, or when you ask, several AI helpers search the web side by side. Rolebook opens what they
  find, drops postings that have closed, and ranks the rest by how well they fit you.
- **Daily check.** It reads the public job boards of companies you name. This is plain code and costs nothing.
- **Résumé.** For a role you pick, it rewords lines you already have to bring out what the job asks for. Every line of your
  résumé stays, in your order: it doesn't cut, move or add lines. A second AI pass
  compares every changed line with your original and sends weak ones back. If a line still fails, your own wording stays.
- **Before you apply.** It lists what only you can confirm, such as a start date, a transcript or references.
- **Outreach.** It looks for up to three people tied to a role and drafts a short note to each.
- **Board.** It keeps every role in one place, from New to Offer, with your next step and date.

Rolebook has no code that submits an application or sends a message. That is a design rule, and a test checks it.

![A role: why it fits, each reworded résumé line beside the original, and what only you can confirm](docs/images/role.png)

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer, and git.

```bash
git clone https://github.com/edu-gavinallison/rolebook.git
cd rolebook
npm run demo
```

Open <http://localhost:4320>. The demo is a full copy of the app with a made-up person, made-up jobs and canned AI answers.
It needs no account and never goes online. Press Ctrl+C to stop it.

### Use it for your own search

1. Make your own files:

   ```bash
   npm run setup
   ```

2. Replace the example details in these three files. They're ignored by git, so they can't be committed by accident.

   | File | What goes in it |
   |---|---|
   | `profile/resume.md` | Your résumé, in a simple [layout](docs/configuration.md#your-résumé) |
   | `profile/about.md` | A few lines about you and what you want |
   | `profile/settings.jsonc` | Roles, places, companies, schedule, models |

3. For the AI steps, install [Claude Code](https://code.claude.com/docs), then put an API key in `.env`. An API key is pay
   as you go. [Claude access](docs/claude-access.md) explains the options and what they cost. Without Claude, the board and
   the daily check still work.

4. Start it, and open <http://localhost:4321>:

   ```bash
   npm start
   ```

The Setup screen shows anything that's still missing, including details left over from the example person. Schedules run only while Rolebook is running.

### What it costs

Rolebook is free. The AI steps use Claude, which you pay for. In our small tests, at API prices, a search with two helpers
cost $0.10 to $0.20, a tailored résumé $0.07 to $0.08, and a round of outreach about $0.05. The outreach and the cheaper
search used the smallest model. Longer postings, more helpers and stronger models cost more. The Setup screen adds up what
you've used, and [Claude access](docs/claude-access.md#what-it-costs) explains how to keep it low.

## Configuration

Everything about your search is in `profile/settings.jsonc`, with a note beside each option. The
[configuration guide](docs/configuration.md) covers all of it, including how to change the AI's instructions, which are
plain Markdown files in [`prompts/`](prompts).

## How it works

```mermaid
flowchart LR
  A[Search helpers] --> C[Live check]
  B[Company job boards] --> E
  C --> D[Rank by fit] --> E[Board]
  E --> F[Reword résumé] --> G[Code checks] --> H[Review each line]
  H -- weak line --> F
  H --> I[You read it and apply]
  E --> J[Find people, draft notes] --> K[You send them]
```

Rolebook uses AI only where judgment is needed. Finding duplicates, checking that postings are open and refusing rewrites
that add a number are plain code. It has no runtime dependencies and no build step: Node runs the TypeScript directly, and
data goes into SQLite, which is built into Node. [How it works](docs/how-it-works.md) has the details and a map of the code.

## Privacy

- Your files and job list are stored only on your computer. There is no Rolebook server, account or tracking.
- AI steps send text to Claude: your résumé and notes when tailoring, and your name and notes when drafting outreach. The
  search helpers get only the roles and places you want.
- The app answers only on your own computer unless you change that.

[Privacy](docs/privacy.md) lists exactly what each step sends.

## Limits

- **Check everything.** The review catches a lot, but AI makes mistakes. You're responsible for what's on your résumé.
- **It won't find every job.** It sees public web search results and three hiring systems: Greenhouse, Lever and Ashby.
  [Job sources](docs/job-sources.md) explains why others are left out.
- **Some postings can't be read** by a program. Rolebook says so, and you can paste the text in.
- **It writes a clean, plain résumé** as a Word file or PDF. It doesn't keep the design of a résumé you already have.
- **It's new.** Version 0.1 is used and tested mainly on a Mac. The automated tests are set up to run on Linux and
  Windows too, but it has had little real use there.

## Roadmap

Ideas, not promises: more job sources that allow it, other AI providers, your own Word template, import from an existing
résumé, and an installer. [Contributing](CONTRIBUTING.md) explains how to help.

## Help and security

Ask questions or report bugs in [Issues](https://github.com/edu-gavinallison/rolebook/issues). Please leave personal
details out. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License and credits

[MIT](LICENSE). Made by Gavin Allison. The icon was drawn for this project. The app uses fonts already on your computer and
includes no one else's code or images.

Rolebook runs Claude Code but isn't made or endorsed by Anthropic. It isn't connected to other projects named Rolebook.
