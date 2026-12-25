# Claude access

The AI steps run [Claude Code](https://code.claude.com/docs), a separate program that you install. Rolebook starts it with a
prompt and reads its answer. It doesn't include Claude Code, and it never asks for, sees or stores a Claude sign-in.

Choose one of two ways in `.env`:

## `CLAUDE_AUTH=api-key` (default)

You use a key from the [Claude Console](https://platform.claude.com) and pay for what you use. Anthropic's
[guidance](https://code.claude.com/docs/en/legal-and-compliance) points software built on Claude to API keys, so this is
the clear choice. Set a monthly spending limit in the Console.

```
CLAUDE_AUTH=api-key
ANTHROPIC_API_KEY=your-key
```

Your key is stored as plain text in `.env`, which git ignores. Never share that file.

## `CLAUDE_AUTH=claude-code`

Rolebook starts Claude Code with whatever account you've signed in to there, which may be a Claude subscription. Anything it
does counts toward that account's limits. If you also have an API key set, Rolebook leaves it out so you aren't billed by surprise.

**Read this first.** Anthropic doesn't let other developers offer Claude.ai sign-in in their products, or route requests
through plan credentials on behalf of their users. Its page also says people may sign in to the unmodified Claude Code
themselves. It doesn't clearly say how that applies to a local, open source program that starts your own copy of
Claude Code. So this is off by default, and it's your decision. Read the
[current rules](https://code.claude.com/docs/en/legal-and-compliance), and use an API key if you're unsure or if anyone else uses
your Rolebook.

## What it costs

Rolebook uses Claude by itself: after each daily check, and once a week for the web search. Turn either off with
`autopilot.enabled` and `search.weekly.enabled`. The Setup screen shows what today has cost against your limit, the last
7 days, and what each kind of work cost over the last 30 days, at API prices.

What my own small tests cost with the default models, in December 2026:

| Step | Cost |
|---|---|
| Ranking 25 new roles | $0.09 |
| One tailored résumé with its review | $0.06 to $0.08 |
| Finding people and drafting messages for one role | $0.21 |
| Web search with 2 helpers | $0.19 |

These are a few runs, not a promise. Prices and models change, so watch the total. To spend less:

- Lower `autopilot.rolesPerDay`, or set `autopilot.findPeople` to `false`.
- Lower `autopilot.maxCostPerDayUsd`. Automatic work, the weekly web search and **Find and prepare jobs** start nothing new
  past it. The buttons on a role and **Search the web** still run, and count toward it.
- Keep `search.helpers` at 2, the starting value.
- `maxCostPerCallUsd` stops any single call that runs away.

The company check, the live check and the board never use Claude.

## What the AI is allowed to do

Each call starts with none of your Claude Code settings, plugins or connected accounts. The résumé, review, planning and
ranking steps have no tools at all. The search helpers and outreach may search the web and nothing else. None can read
your files, run a command or open a page. See [`server/ai/claude.ts`](../server/ai/claude.ts).
