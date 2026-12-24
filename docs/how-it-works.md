# How it works

Rolebook is one Node.js program: a small web server, a set of background steps and a SQLite file.

## The search

1. One AI call splits your search into angles, such as "hospitals" or "city government".
2. One helper per angle searches the web, all at the same time.
3. Code merges the results. It drops duplicates, sites that copy other employers' jobs, and roles already on your board.
4. Code opens each posting. Closed ones are dropped. Ones it can't read are kept and marked.
5. One AI call ranks what's left and says why each role fits.

The daily company check is simpler: it reads each public job list and keeps titles that pass your filter. No AI.

## The résumé

1. The posting is checked again. If it has closed, nothing is made.
2. One AI call suggests new wording for some lines, by line ID.
3. Code refuses a line that is longer than the original, adds a number or a link, uses a word you ruled out, or changes a skills list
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
| `server/jobs/` | Search, job boards, live check, company list, board |
| `server/resume/` | Reading `resume.md`, tailoring and review, Word and print files |
| `server/outreach.ts` | People and drafted notes |
| `server/demo-*.ts` | Made-up data for the demo |
| `prompts/` | The AI's instructions |
| `profile.example/` | The made-up profile that setup copies |
| `web/` | The app's pages: plain HTML, CSS and JavaScript |
| `test/` | Tests. They use temporary folders and never call Claude |
