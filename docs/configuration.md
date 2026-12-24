# Configuration

There are two places to set things:

- **`profile/`** is about you: `settings.jsonc`, `about.md`, `resume.md`, and optional prompts.
- **`.env`** is about this computer: how to reach Claude, the port, and who may connect.

`npm run setup` makes both. Git ignores them. You can edit the profile files in any text editor or on the Setup screen.
Changes to them count straight away. After changing `.env`, restart Rolebook.

## Your settings

`profile/settings.jsonc` is JSON that allows `//` notes. If something is misspelled or has the wrong type, the Setup screen
says which line to fix. Leave an option out to use its default.

| Option | What it does |
|---|---|
| `name` | Your name, used in outreach notes |
| `timezone` | `"auto"`, or a name such as `"Europe/London"` |

### Search

| Option | What it does |
|---|---|
| `search.roles` | Job titles to look for. Needs at least one |
| `search.level` | Your level, in your own words |
| `search.locations` | Places, including "Remote" |
| `search.industries` | Leave empty for any |
| `search.avoid` | What to skip |
| `search.notes` | Anything else, such as a start date |
| `search.helpers` | How many searches run side by side, 1 to 8. Starts at 2. More finds more, and costs more |
| `search.searchesPerHelper` | Web searches per helper, 1 to 12 |
| `search.maxAgeDays` | Skip postings older than this |
| `search.weekly` | `enabled`, `day` and `time`. Off to begin with, because each search uses Claude |

### Daily company check

| Option | What it does |
|---|---|
| `companies` | A list of `{ "name": "…", "careersUrl": "…" }`. Use the page that lists all the company's jobs |
| `companyCheck.enabled`, `companyCheck.time` | Whether and when it runs |
| `filter.titleHasAny` | Keep titles with any of these words. Needs at least one |
| `filter.levelHasAny` | If filled in, the title must also have one of these |
| `filter.titleHasNone` | Drop titles with any of these |
| `filter.locationHasAny` | Keep only these places. A posting with no place is kept |
| `sources.greenhouse`, `sources.lever`, `sources.ashby`, `sources.workable` | Which hiring systems may be read. See [job sources](job-sources.md) |

Companies from good search results join the list by themselves. One that hasn't had a match for a month is read weekly, and
after three months, monthly. A company you remove from the app comes back if it's still listed in `companies`.

### Résumé

| Option | What it does |
|---|---|
| `resume.pageSize` | `"letter"` or `"a4"` |
| `resume.coverLetter` | `"when-asked"`, `"always"` or `"never"` |
| `resume.neverSay` | Words that must not appear in a rewritten line |
| `alreadySettled` | Things you've decided, so they stay off the "Before you apply" list |

### Outreach

| Option | What it does |
|---|---|
| `outreach.maxPeople` | 1 to 3 for each role |
| `outreach.school` | Look for people who went there first. Leave empty to skip |
| `outreach.lookFor` | Who to look for, best first |
| `outreach.noteMaxCharacters` | Longest short note, 100 to 1000 |
| `outreach.tone` | How the notes should sound |

### Models and cost

| Option | What it does |
|---|---|
| `models.plan`, `models.search`, `models.rank` | Models for the three search steps |
| `models.resume`, `models.review` | Models for the résumé and its review |
| `models.outreach` | Model for finding people and drafting notes |
| `maxCostPerCallUsd` | A safety stop for each AI call, in US dollars. A search makes one call per helper, plus two |

`"opus"`, `"sonnet"` and `"haiku"` mean the newest of each. A full model name works too.

## Your résumé

`profile/resume.md` is your résumé as you want it to look. Every line in it is on every version, in the same order: Rolebook
rewords lines but doesn't choose between them. So keep it to the length you want to send. The layout:

```markdown
# Your Name

City | you@example.com | your-site.example

## Experience

### Company | Your title | Place | Aug 2025 – Present

- What you did, with a number if you have one

## Skills

- Tools: Excel, SQL, Python
```

- `#` is your name. The lines under it, before the first section, are your contact details.
- `##` starts a section. Each needs its own title.
- `###` is one job, school or project. Put `|` between the parts. If the last part has a year, it goes on the right.
- In a section with "skill" in its title, write `Label: item, item`. These can be reordered but never changed.
- Bold, italics and links become plain text.

Rolebook rewords one line at a time. A new line can't be longer than the original or contain a number the original doesn't.

## About you

`profile/about.md` is free text. Say what you want, what you're proud of, and what you don't have. "I haven't used Salesforce" is
useful: it stops the AI from guessing. Leave out anything you wouldn't want sent to Claude.

## Changing the AI's instructions

Each AI step has a Markdown file in [`prompts/`](../prompts). To change one, copy it to `profile/prompts/` under the same
name and edit the copy. Yours is used from then on, and updates to Rolebook won't overwrite it. Words in `{{double braces}}` are filled in by
Rolebook. Keep the "Reply with" part, because the code reads that shape.

Changing the prompts can't switch off the checks in code: length, numbers, links, and putting back lines that fail review.

## `.env`

| Variable | Default | What it does |
|---|---|---|
| `CLAUDE_AUTH` | `api-key` | `api-key` or `claude-code`. See [Claude access](claude-access.md) |
| `ANTHROPIC_API_KEY` | | Your key, for `api-key` |
| `CLAUDE_BIN` | `claude` | Full path to Claude Code, if it isn't found |
| `PORT` | `4321` | The app's port. The demo uses 4320 |
| `HOST` | `127.0.0.1` | Which network address to answer on |
| `ROLEBOOK_TOKEN` | | A secret for signing in. Required when `HOST` isn't this computer |
| `ROLEBOOK_ALLOWED_HOSTS` | | Extra names the app may be opened under, separated by commas |
| `ROLEBOOK_PROFILE`, `ROLEBOOK_DATA` | `profile`, `data` | Keep these folders somewhere else |

## Opening Rolebook to other devices

By default only this computer can open Rolebook, and there's nothing to sign in to. Rolebook holds your résumé and contacts, so think
before changing that. **Don't put it on the open internet.** To open it on your phone:

1. Use a private network such as a VPN between your own devices. It encrypts the connection, which Rolebook doesn't.
2. Make a long random token:

   ```bash
   node -e "console.log(crypto.randomBytes(24).toString('base64url'))"
   ```

3. In `.env`, set `ROLEBOOK_TOKEN` to it and `HOST` to this computer's address on that network. `0.0.0.0` answers on every
   network, including public Wi-Fi.
4. Restart Rolebook, open `http://<that address>:4321` on the other device, and sign in with the token.

Changing the token signs every device out. Without one of at least 16 characters, Rolebook won't start on an address that
other devices can reach.

## Your data

Everything is in `data/rolebook.db`. To back up or move Rolebook, stop it, then copy `profile/`, `data/` and `.env`. To start
over, delete them. "Download my board" on the Setup screen saves your roles, people and companies as JSON.
