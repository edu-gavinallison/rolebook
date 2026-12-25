# How it works

Rolebook is one Node.js program: a small web server, a set of background steps and a SQLite file.

## Each day

1. Code reads the job list of every employer that's due. It keeps titles and places you asked for.
2. For each new match, code reads the posting and drops it if it insists on more experience than you allow. It remembers
   what it dropped, so nothing is read twice.
3. An AI step scores what's left, 25 at a time and up to 100 a run, newest first. Roles under 40 are dropped. The rest wait on the New jobs page.
4. The best few are prepared, up to the number you chose for a day: a résumé, then people and messages. If a posting turns out to be closed or unreadable, the next
   best takes its place. One that failed is tried again over the next few days.
5. It stops at your daily limit, checked before each new step. That covers ranking and the weekly search too.

When an employer takes a posting down, a new job moves to the finished roles, and one on your board shows "Posting closed".

When you change your job titles, places or level, the next check reads every list again, and openings left out because of
the old level get another look.

## The weekly web search

1. One AI call splits your search into angles, such as "hospitals" or "city government".
2. One helper per angle searches the web, all at the same time.
3. Code merges the results. It drops duplicates, sites that copy other employers' jobs, and roles it has seen before.
4. Code opens each posting. Closed ones and ones at the wrong level are dropped. Ones it can't read are kept and marked.
5. The same AI step scores what's left, and the best are prepared as above.

## The résumé

1. The posting is checked again. If it has closed, nothing is made.
2. One AI call suggests new wording for some lines, by line ID.
3. Code refuses a line that is longer than the original, has an amount the original doesn't, puts a number with something else, adds a link, uses a word you ruled out, or changes a skills list
   beyond its order. Amounts in words, such as "sixteen" or "a quarter", count as numbers.
4. A separate AI call compares every remaining line with its original.
5. Lines that failed go back once, with the reason, and are reviewed again.
6. If a line fails twice, or the review skips it, your original wording is used, and the app shows which line and why.
7. Your name and contact details are added when you open the file, so they're always the current ones. If your résumé has
   changed since, the role's page says so.

Code can't judge meaning, and the review can be wrong. That's why the app shows each change beside your original.

## Untrusted text

Postings and search results are written by strangers, and one could try to give the AI instructions. Four things limit that:

- Steps that read postings have no tools, so there's nothing to misuse.
- Text from the web, including job titles and company names, is wrapped in tags with a random name and labelled as information, not instructions.
- Finding people can search the web, so it isn't given the posting, and gets only letters, digits and simple marks from the job
  title, company and place.
- The app shows everything as plain text, under a policy that blocks scripts it didn't ship with.

A bad posting could still affect the wording of a draft, so read before you send. Links are checked too: Rolebook won't open addresses on
your own computer or network.

A file you drop in is read in a thread of its own, with a time and memory limit, so a damaged or hostile one can't stop the app.

## Map of the code

| Path | What's there |
|---|---|
| `server/index.ts`, `http.ts`, `auth.ts` | Start-up, the web server, who may use it |
| `server/config.ts`, `settings.ts` | `.env`, and your profile files |
| `server/db.ts` | Tables and small query helpers |
| `server/net.ts` | Every request to the web, with its safety checks |
| `server/scheduler.ts`, `work.ts` | Daily and weekly runs, and what's running now |
| `server/ai/` | Starting Claude Code, filling prompts, the demo's canned answers |
| `server/autopilot.ts`, `spending.ts` | What happens by itself after each check, and when it stops |
| `server/jobs/` | Company check, web search, level and place rules (`fit.ts`), ranking, live check, board |
| `companies.json` | The employers that come with Rolebook |
| `server/resume/` | Reading PDF and Word files, sorting them into `resume.md`, tailoring and review, the number rules (`numbers.ts`), Word and print files |
| `server/settings-edit.ts` | Changing one setting without touching the rest of the file |
| `server/outreach.ts` | People and drafted messages |
| `server/demo-*.ts` | Made-up data for the demo |
| `prompts/` | The AI's instructions |
| `profile.example/` | The made-up profile that setup copies |
| `web/` | The app: plain HTML, CSS and JavaScript. One file for each screen in `web/screens/`, and what they share beside it. The parts of a big screen have files of their own that start with its name, such as `setup-resume.js` |
| `test/` | Tests. They use temporary folders, never call Claude and can't reach the internet. `screens.test.ts` opens every screen |
