# Configuration

There are two places to set things:

- **`profile/`** is about you: `settings.jsonc`, `about.md`, `resume.md`, and optional prompts.
- **`.env`** is about this computer: how to reach Claude, the port, and who may connect.

`npm run setup` makes both. Git ignores them. The Setup screen fills in the profile files for you: drop in a résumé,
use the Settings form and answer a few questions. You can also edit them there as text, or in any text editor. The form changes only the
values you change and keeps your notes. Each save from the app keeps the version before it, such as `resume.backup.md`.
Changes to them count straight away. After changing `.env`, restart Rolebook.

## Your settings

`profile/settings.jsonc` is JSON that allows `//` notes. If something is misspelled or has the wrong type, the Setup screen
says which line to fix. Leave an option out to use its default.

| Option | What it does |
|---|---|
| `name` | Your name, used in outreach notes |
| `timezone` | `"auto"`, or a name such as `"Europe/London"` |

### What you want

| Option | What it does |
|---|---|
| `search.roles` | Job titles to look for, 5 to 15 of them. A title matches when it has all the words, in any order. "Coordinator", "associate", "assistant", "specialist", "analyst" and similar count as the same word next to another one |
| `search.level` | Your level, in your own words |
| `search.locations` | Cities, states or countries, and "Remote (US)". Leave empty for anywhere |
| `search.industries` | Leave empty for any |
| `search.avoid` | What to skip |
| `search.notes` | Anything else, such as a start date |
| `search.helpers` | How many searches run side by side, 1 to 8. Starts at 2. More finds more, and costs more |
| `search.searchesPerHelper` | Web searches per helper, 1 to 12 |
| `search.maxAgeDays` | Skip postings older than this, from any source |
| `search.weekly` | `enabled`, `day` and `time` of the web search, which uses Claude |

### Which jobs you see

Rolebook looks for early-career jobs unless you say otherwise.

| Option | What it does |
|---|---|
| `filter.earlyCareer` | Leaves out senior titles and internships, unless you list one yourself: with "Product manager" as a role, a "Senior Product Manager" is still left out. Set it to `false` to see every level |
| `filter.maxYears` | Leaves out postings that insist on more years of experience than this. Works only while `earlyCareer` is on |
| `filter.titleHasNone` | Drop titles with any of these words |
| `filter.titleHasAny` | Your own title words, used in place of `search.roles` for the company check |
| `filter.levelHasAny` | If filled in, the title must also have one of these |
| `filter.locationHasAny` | Your own place words, used in place of `search.locations`. A posting with no place is kept |

**Not enough jobs?** Add titles first, and shorter ones: "Analyst" matches far more than "Business operations analyst". Then
add places, or use a whole state or country. **Too many?** Do the opposite, or add words to `titleHasNone`.

### Daily company check

| Option | What it does |
|---|---|
| `companyCheck.enabled`, `companyCheck.time` | Whether and when it runs |
| `companyCheck.starterList` | Use the list that comes with Rolebook. Set it to `false` before the first check to use only your own |
| `companies` | Your own additions: `{ "name": "…", "careersUrl": "…" }`. Use the page that lists all the company's jobs |
| `sources.greenhouse`, `sources.lever`, `sources.ashby`, `sources.workable` | Which hiring systems may be read. See [job sources](job-sources.md) |

Employers from good search results join the list by themselves. One that hasn't had a match for a month is read weekly, and
after three months, monthly. A company you remove stays removed until you add it again in the app.

### Preparing applications by itself

| Option | What it does |
|---|---|
| `autopilot.enabled` | After each check, rank the new roles and prepare the best ones |
| `autopilot.rolesPerDay` | How many to prepare a day, 0 to 20. With 0, it only ranks. Pressing **Find and prepare jobs** prepares up to this many again |
| `autopilot.findPeople` | Also find people and draft messages |
| `autopilot.maxCostPerDayUsd` | Automatic work, the weekly search and **Find and prepare jobs** start nothing new once the day's AI use reaches this. A step already running finishes, so a day can end a little over. The buttons on a role and **Search the web** still work |

Only roles that score 65 or more are prepared, one for each employer at a time. Nothing is ever sent or submitted.

### Résumé

| Option | What it does |
|---|---|
| `resume.pageSize` | `"letter"` or `"a4"` |
| `resume.coverLetter` | `"when-asked"`, `"always"` or `"never"` |
| `resume.neverSay` | Words or phrases that must not appear in a rewritten line. They match whole words, in any case: "AI" doesn't rule out "maintained" |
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
| `models.plan`, `models.search`, `models.rank` | Models for planning and running the web search, and for ranking |
| `models.resume`, `models.review` | Models for the résumé and its review |
| `models.outreach` | Model for finding people and drafting notes |
| `maxCostPerCallUsd` | A safety stop for each AI call, in US dollars. A search makes one call per helper, plus two |

`"opus"`, `"sonnet"` and `"haiku"` mean the newest of each. A full model name works too.

## Your résumé

The easy way is to drop a PDF, a Word `.docx` or a text file on the Setup screen, or paste the text:

1. Rolebook reads the file on your computer and shows you the text. The file itself isn't kept.
2. You choose who sorts it into the layout below. Claude gives the best result, for about $0.04, and is sent the text with your
   contact details. Simple rules do it for free, without sending anything, and need more fixing.
3. Code compares the result with your original. It lists anything that isn't there word for word, and anything left out.
4. You check it, change what you like and save.

It can't read scans (pictures of a page), locked PDFs or old `.doc` files. A PDF with two columns works best with Claude. If a link
shows as a word, such as "LinkedIn", only the word is read, so type the address in.

`profile/resume.md` is your résumé as you want it to look. Every line in it is on every version, in the same order: Rolebook
rewords lines but doesn't choose between them or reorder them. So keep it to the length you want to send. The layout:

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

The Setup screen asks six questions and puts your answers under headings, in your own words and without AI. The result, `profile/about.md`, is free text. Say what you want, what you're proud of, and what you don't have. "I haven't used Salesforce" is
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
| `PORT` | `4321` | The app's port. The demo uses 4320, unless you set this. Then it uses the same one, so stop one before starting the other |
| `HOST` | `127.0.0.1` | Which network address to answer on |
| `ROLEBOOK_TOKEN` | | A secret for signing in, at least 16 characters. Required when `HOST` isn't this computer, or with `ROLEBOOK_ALLOWED_HOSTS` |
| `ROLEBOOK_ALLOWED_HOSTS` | | Extra names the app may be opened under, separated by commas, such as when another program passes requests on to it |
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
