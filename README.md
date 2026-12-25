<p align="center"><img src="web/icon.svg" alt="" width="88"></p>
<h1 align="center">Rolebook</h1>
<p align="center">For new graduates breaking into tech, whether or not you code.<br>
It finds jobs that fit you, prepares each application, and drafts messages to people who work there, by itself, every day.<br>
<strong>You read it, you apply, and you press Send.</strong></p>
<p align="center"><a href="https://rolebook.gavinallison.com"><strong>Watch the video</strong></a> · <a href="#quick-start">Quick start</a> · <a href="docs/configuration.md">Configuration</a> · <a href="docs/privacy.md">Privacy</a></p>

![The Today screen: new roles ranked by fit, and what is waiting on you](docs/images/today.png)

Rolebook is a small web app that runs on your own computer. Your résumé, job list and notes stay in two folders there.
The AI steps run through your own copy of [Claude Code](https://code.claude.com/docs), with your own Claude access.

It's made for recent graduates who want to work at a tech company, as an engineer or in the many jobs there that need no code:
customer success, implementation, support, operations, product and marketing. The list of employers it comes with leans
toward tech. You can point it at another field, or [more senior jobs](docs/configuration.md#which-jobs-you-see), in the settings.

## What it does

While Rolebook is running, this happens every morning:

1. **Finds jobs.** It reads employers' public job lists, from a list of more than 2,100, and keeps new roles with your titles, in
   your places, at your level. This is plain code and costs nothing. Employers with no match for you in a month are read less often. Once a week, AI helpers also search the wider web.
2. **Ranks them.** An AI step reads each new posting, scores how well it fits you from 0 to 100, and says why. Poor fits are
   dropped.
3. **Prepares the best three.** For each one:
   - **A résumé.** It rewords lines you already have to bring out what the job asks for. A second AI pass compares every
     changed line with your original. If a line fails twice, your own wording stays. It never adds, removes or reorders lines.
   - **What only you can confirm,** such as a start date, a transcript or references.
   - **People.** It looks for up to three people at that employer: someone who does the job, a recruiter, or someone from
     your school. It drafts a LinkedIn message and an email to each.
4. **Leaves the rest to you.** New jobs wait on a page of their own. Once one has a résumé, it moves to your board, which runs from To apply to Offer, with
   your next step and date.

You choose how many roles it prepares and how much it may spend in a day. You can also start any step yourself.

Rolebook has no code that submits an application or sends a message. That is a design rule. Tests check that Rolebook
can only read web pages, and that the AI steps get no tool but web search.

![A role: why it fits, each reworded résumé line beside the original, and what only you can confirm](docs/images/role.png)

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer, and git. Open a terminal (Terminal on a Mac, PowerShell on Windows) and type
`node -v` to see which version you have. No git? Press **Code**, then **Download ZIP** at the top of this page, unpack it, and
start at `cd` with the name of that folder.

```bash
git clone https://github.com/edu-gavinallison/rolebook.git
cd rolebook
npm run demo
```

Open <http://localhost:4320>. The demo is a full copy of the app with a made-up person, made-up jobs and canned AI answers. You can try the setup steps there too.
It needs no account and never goes online. Press Ctrl+C to stop it. If something else already uses that port, pick another, such as
`PORT=4330 npm run demo` on a Mac or Linux.

### Use it for your own search

1. Set it up and start it:

   ```bash
   npm run setup
   npm start
   ```

2. Open <http://localhost:4321/#/setup> and do three short steps. There are no files to edit:

   | Step | What you do |
   |---|---|
   | **Résumé** | Drop in a PDF or Word file, or paste the text. Rolebook sorts it into its own layout, compares every word with your original, and shows you both before saving |
   | **Settings** | Fill in a form: job titles, places, level, daily time and spending limit |
   | **About you** | Answer six questions, or write it yourself |

   List 5 to 15 job titles. This matters most: with only two or three, few jobs will match.

3. For the AI steps, connect Claude. The Setup screen lists the steps: install [Claude Code](https://code.claude.com/docs), put an API
   key in the file named `.env`, and restart Rolebook. An API key works like a password, and is pay as you go. [Claude access](docs/claude-access.md) explains the options and what they cost. You can set everything up first
   without it. Without Claude, Rolebook still finds jobs every day, but doesn't rank them or prepare anything.

What you save goes into `profile/`, as plain text files you can also edit by hand. Git ignores that folder, so it can't be
committed by accident.

The Setup screen shows anything that's still missing, including details left over from the example person. When it's
clear, press **Find and prepare jobs** to start the first run, or wait for the next morning. A full check takes about 13 minutes,
because it reads job lists slowly on purpose. New roles appear as it finds them. Rolebook works only while it's
running and your computer is awake.

### Updating

Stop Rolebook with Ctrl+C, run `git pull` in its folder, and start it again with `npm start`. Your details stay where they are.

If you downloaded a ZIP file instead, unpack the new one and copy `profile`, `data` and `.env` into it from the old folder. Names
that start with a dot are hidden on a Mac until you press Cmd+Shift+. in Finder.

### If something goes wrong

| What you see | What to do |
|---|---|
| `command not found: npm`, or "Rolebook needs Node.js 24" | Install the newest Node.js from [nodejs.org](https://nodejs.org), then open a new terminal |
| "Port 4321 is already in use" | Rolebook may already be running, so open <http://localhost:4321>. If something else uses that port, set `PORT` in `.env` |
| "Claude Code isn't installed" | Install [Claude Code](https://code.claude.com/docs). If `claude --version` works in a terminal and Rolebook still can't find it, set `CLAUDE_BIN` in `.env` to its full path |
| "Credit balance is too low" | Add credit in the [Claude Console](https://platform.claude.com). An API key is paid for apart from a Claude subscription |
| No new jobs | Add more titles, and shorter ones. [Not enough jobs?](docs/configuration.md#which-jobs-you-see) has more |
| A résumé file can't be read | It may be a scan or locked. Copy the text and paste it instead |
| Nothing happened this morning | Rolebook has to be running and the computer awake. It catches up when both are true |

### What it costs

Rolebook is free, and so is finding jobs. The AI steps use Claude, which you pay for. **They run by themselves once you've set
Rolebook up**, and stop for the day at a limit you choose. It starts at $2. A step that has begun is finished, so a day
can end a little over. In my own small tests, at API prices:

| Step | About |
|---|---|
| Sorting your résumé, once. There's a free way too | $0.04 |
| Ranking 25 new roles | $0.09 |
| One role prepared: résumé, review, people and messages | $0.27 |
| The weekly web search | $0.20 |

So three roles a day come to about $0.90 a day. The first run costs a little more, because every job is new. To pay nothing
until you ask, set `autopilot.enabled` and `search.weekly.enabled` to `false`. [Claude access](docs/claude-access.md#what-it-costs)
has more ways to keep it low.

## Configuration

Most options are in Settings on the Setup screen. All of them are in `profile/settings.jsonc`, with a note beside each one. The
[configuration guide](docs/configuration.md) covers all of it, including how to change the AI's instructions, which are
plain Markdown files in [`prompts/`](prompts).

## How it works

```mermaid
flowchart LR
  A[Employers' job lists] --> C[Your titles, places and level]
  B[Weekly web search] --> C
  C --> L[Still open?]
  L --> D[Rank by fit] --> E[New jobs]
  E -- the best few --> F[Reword résumé] --> G[Code checks] --> H[Review each line]
  H -- weak line --> F
  H --> I[Find people, draft messages] --> K[You read, apply and send]
```

Rolebook uses AI only where judgment is needed. Reading job lists, judging a posting's level, finding duplicates and refusing
rewrites that add a number are plain code. It has no runtime dependencies and no build step: Node runs the TypeScript directly, and
data goes into SQLite, which is built into Node. [How it works](docs/how-it-works.md) has the details and a map of the code.

## Common questions

**Do I have to give it a list of companies?** No. It comes with one, in [`companies.json`](companies.json), and you can add
your own. How many jobs you see depends mostly on your titles and places.

**What are the AI helpers?** Each one is a single, short run of Claude Code on your computer, with one job to do. It gets a
prompt, gives an answer and stops. They don't keep running in the background or talk to each other.

**Can they see my screen, browser or accounts?** No. They can't open your browser, files or sign-ins. Two steps, the web
search and finding people, may use Claude's web search. The others have no tools at all.

**Is my email or LinkedIn connected?** No, neither. Rolebook writes the messages, and you copy and send them yourself.

**Can the person who made this see anything?** No. Your copy isn't connected to theirs or to any Rolebook server.

**Can it apply for me?** No, on purpose. You should read what goes out under your name.

## Privacy

- Your files and job list are stored only on your computer. There is no Rolebook server, account or tracking.
- AI steps send text to Claude. Tailoring sends your résumé without your name and contact details, and your "About you" notes.
  Finding people sends your name, school and those notes. The web search sends what you want: titles, level, places,
  industries, what to avoid and your search notes.
- The app answers only on your own computer unless you change that. Anyone who uses that computer while
  Rolebook is running can open it, unless you set a [sign-in token](docs/configuration.md#opening-rolebook-to-other-devices).

[Privacy](docs/privacy.md) lists exactly what each step sends.

## Limits

- **Check everything.** The review catches a lot, but AI makes mistakes. You're responsible for what's on your résumé.
- **It won't find every job.** It reads three hiring systems, Greenhouse, Lever and Ashby, and searches the web. Many big
  employers, hospitals and governments use other systems, so keep looking elsewhere too. The company list is mostly in the US
  and leans toward technology. [Job sources](docs/job-sources.md) explains why others are left out.
- **It finds public profiles, not email addresses.** It doesn't guess addresses, and the people it finds can be out of date.
- **Some postings can't be read** by a program. Rolebook says so, and you can paste the text in.
- **It writes a clean, plain résumé** as a Word file or PDF. It doesn't keep the design of a résumé you already have.
- **It's new.** Version 0.1 is used and tested mainly on a Mac. The automated tests are set up to run on Linux and
  Windows too, but it has had little real use there.

## Roadmap

Ideas, not promises: more job sources that allow it, other AI providers, your own Word template, and an
installer. [Contributing](CONTRIBUTING.md) explains how to help.

## Help and security

Ask questions or report bugs in [Issues](https://github.com/edu-gavinallison/rolebook/issues). Please leave personal
details out. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## How it was built

I built Rolebook with Claude Code. I decided what it should do and what it must never do: it doesn't apply or send
anything for you. Claude Code wrote most of the code. I tried it, sent back what didn't work, and had it reviewed before
and after publishing.

Rolebook was built before it was published, so the first commit holds most of the first version.

## License and credits

[MIT](LICENSE). Made by Gavin Allison with the help of Claude Code, as the commits show. The icon was drawn for this
project. The app uses fonts already on your computer and includes no one else's code or images.

Rolebook runs Claude Code but isn't made or endorsed by Anthropic. It isn't connected to other projects named Rolebook.
