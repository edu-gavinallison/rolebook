# Privacy

Rolebook runs on your computer. The person who makes it receives nothing: there's no account, tracking or crash reporting.

## What's stored, and where

| Where | What |
|---|---|
| `profile/` | Your résumé, notes, settings, the version of each before your last save, and any prompts you changed |
| `data/rolebook.db` | Roles with your notes and next steps, tailored résumés, drafted messages, people, companies, openings that were left out and why, recent search queries, what each AI call cost, and an activity list |
| `.env` | Your API key and sign-in token, if you use them |

Git ignores all three. They aren't encrypted, so anyone who can use your account on this computer can read them. The app has
no sign-in on your own computer either, so while it's running, other accounts on a shared computer can open it too. To
prevent that, set `ROLEBOOK_TOKEN` in `.env`.

What you delete in the app is also cleared from the database file. Copies you made, and your computer's own backups, keep it.

A résumé file you drop in is read in memory on your computer. The file isn't kept. Nothing in it is run, and its links aren't opened.

## What's sent to Claude

| Step | Sent | Can search the web |
|---|---|---|
| Sort your résumé, if you choose Claude for it | The whole text of your résumé, with your name and contact details | No |
| Plan the search | Roles, level, places, industries, what to avoid, your search notes, and recent search queries | No |
| Search helpers | The same, with the queries for their part of the search | Yes |
| Rank | Roles, level, places, industries, what to avoid, your search notes, `about.md`, and for each new opening its title, company, place, pay, date and part of the posting | No |
| Résumé | Your résumé lines without your name and contact details, `about.md`, the job title, company and posting, words you ruled out (`neverSay`), and what you've already decided (`alreadySettled`) | No |
| Review | The same without the ruled-out words, plus the reworded lines, the cover letter and the "Before you apply" list | No |
| Finding people | Your name, school, `about.md`, who to look for (`lookFor`), your tone (`tone`), the job title, company and place | Yes |

Contact details can stand at the top of your résumé or in a section called Contact or Personal details. In the résumé and review
steps, lines anywhere else that hold your full name, an email address, a phone number or a LinkedIn profile aren't sent either, and stay as you
wrote them. Rolebook can't recognize every private detail, such as a street address under another title, so keep those with your contact details.

Your notes on a role, your next steps and your list of people are never sent.

A step that can search the web sends its queries to Claude's search tool. They hold job titles, places, companies and your
school. The instructions say to keep private worries out of the messages, but they can't rule out that a word from your
notes ends up in a query, so leave out of `about.md` what you wouldn't want sent.

Claude Code also tells the model basic facts about where it runs: the system type, the date, and the path of an empty working
folder. That path can include your computer's user name.

Rolebook asks Claude Code not to keep a copy of these conversations on your computer. How long Anthropic keeps them, and how they're used, depends
on your account type: see [Claude Code data usage](https://code.claude.com/docs/en/data-usage).

## Other places Rolebook connects to

- The public job lists of employers on your list, including the ones that come with Rolebook.
- Each posting the search finds, to see if it's open, along with that site's robots.txt.

These sites see your internet address and `Rolebook/0.1`. Nothing about you or your search is added.

## Other people's details

Finding people saves names, job titles and public profile links of real people. It happens by itself for the roles Rolebook
prepares, unless you set `autopilot.findPeople` to `false`. Use them only for your own job search, and remove
the ones you don't need. Rolebook doesn't look for private details or guess email addresses.
