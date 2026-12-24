# Privacy

Rolebook runs on your computer. The person who makes it receives nothing: there's no account, tracking or crash reporting.

## What's stored, and where

| Where | What |
|---|---|
| `profile/` | Your résumé, notes, settings, the version of each before your last save, and any prompts you changed |
| `data/rolebook.db` | Roles, tailored résumés, drafted messages, people, companies and an activity list |
| `.env` | Your API key and sign-in token, if you use them |

Git ignores all three. They aren't encrypted, so anyone who can use your account on this computer can read them.

A résumé file you drop in is read in memory on your computer. The file isn't kept. Nothing in it is run, and its links aren't opened.

## What's sent to Claude

| Step | Sent | Can search the web |
|---|---|---|
| Sort your résumé, if you choose Claude for it | The whole text of your résumé, with your name and contact details | No |
| Plan the search | Roles, level, places, industries, what to avoid, your search notes | No |
| Search helpers | The same, plus their queries | Yes |
| Rank | The same, `about.md`, and part of each new posting | No |
| Résumé | Your résumé lines without your name and contact line, `about.md`, the posting | No |
| Review | The same, plus the reworded lines | No |
| Outreach | Your name, school, `about.md`, the job title, company and place | Yes |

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
