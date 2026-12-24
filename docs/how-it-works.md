# How it works

Rolebook is one Node.js program: a small web server, a set of background steps and a SQLite file.

## Each day

1. Code reads the job list of every employer that's due. It keeps titles and places you asked for.
2. For each new match, code reads the posting and drops it if it insists on more experience than you allow. It remembers
   what it dropped, so nothing is read twice.
3. An AI step scores what's left, 25 at a time and up to 100 a run, newest first. Roles under 40 are dropped. The rest wait on the New jobs page.
4. The best few are prepared: a résumé, then people and messages. If a posting turns out to be closed or unreadable, the next
   best takes its place. One that failed is tried again over the next few days.
5. It stops at your daily limit. When an employer takes a posting down, a new job moves to Closed, and one on your board is marked "Posting closed".

## The weekly web search

1. One AI call splits your search into angles, such as "hospitals" or "city government".
2. One helper per angle searches the web, all at the same time.
3. Code merges the results. It drops duplicates, sites that copy other employers' jobs, and roles it has seen before.
4. Code opens each posting. Closed ones and ones at the wrong level are dropped. Ones it can't read are kept and marked.
5. The same AI step scores what's left, and the best are prepared as above.

## The résumé

1. The posting is checked again. If it has closed, nothing is made.
2. One AI call suggests new wording for some lines, by line ID.
3. Code refuses a line that is longer than the original, adds or changes a number, adds a link, uses a word you ruled out, or changes a skills list
   beyond its order.
4. A separate AI call compares every remaining line with its original.
5. Lines that failed go back once, with the reason, and are reviewed again.
6. If a line fails twice, or the review skips it, your original wording is used.

Code can't judge meaning, and the review can be wrong. That's why the app shows each change beside your original.

## Untrusted text

Postings and search results are written by strangers, and one could try to give the AI instructions. Four things limit that:

- Steps that read postings have no tools, so there's nothing to misuse.
- Text from the web is wrapped in tags with a random name and labelled as information, not instructions.
- Outreach can search the web, so it isn't given the posting.
- The app shows everything as plain text, under a policy that blocks scripts it didn't ship with.

A bad posting could still affect the wording of a draft, so read before you send. Links are checked too: Rolebook won't open addresses on
your own computer or network.

## Map of the code

| Path | What's there |
|---|---|
| `server/index.ts`, `http.ts`, `auth.ts` | Start-up, the web server, who may use it |
| `server/config.ts`, `settings.ts` | `.env`, and your profile files |
| `server/db.ts` | Tables and small query helpers |
| `server/net.ts` | Every request to the web, with its safety checks |
| `server/scheduler.ts`, `work.ts` | Daily and weekly runs, and what's running now |
| `server/ai/` | Starting Claude Code, filling prompts, the demo's canned answers |
| `server/autopilot.ts` | What happens by itself after each check, and when it stops |
| `server/jobs/` | Company check, web search, level and place rules (`fit.ts`), ranking, live check, board |
| `companies.json` | The employers that come with Rolebook |
| `server/resume/` | Reading PDF and Word files, sorting them into `resume.md`, tailoring and review, Word and print files |
| `server/settings-edit.ts` | Changing one setting without touching the rest of the file |
| `server/outreach.ts` | People and drafted messages |
| `server/demo-*.ts` | Made-up data for the demo |
| `prompts/` | The AI's instructions |
| `profile.example/` | The made-up profile that setup copies |
| `web/` | The app's pages: plain HTML, CSS and JavaScript |
| `test/` | Tests. They use temporary folders and never call Claude |
