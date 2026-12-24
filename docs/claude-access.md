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

The Setup screen shows your calls over the last 30 days and what they'd cost at API prices. Cost depends on your models,
the number of helpers and how much there is to read.

What our own small tests cost, in December 2026:

| Step | Models | Cost |
|---|---|---|
| Search with 2 helpers | The default models | $0.19 |
| Search with 2 helpers, 3 web searches each | `haiku` for all of it | $0.10 |
| One tailored résumé with its review | `sonnet`, the default | $0.07 to $0.08 |
| Outreach for one role | `haiku`; the default is `sonnet` | $0.05 |

These are a few runs, not a promise. Prices and models change, so watch the total on the Setup screen, and start small:

- Keep `search.helpers` at 2, the starting value, for the first search.
- Leave the weekly search off until you've seen what one costs.
- `maxCostPerCallUsd` stops any single call that runs away. It isn't a total: one search makes a call per helper, plus two.

The daily company check, the live check and the board never use Claude.

## What the AI is allowed to do

Each call starts with none of your Claude Code settings, plugins or connected accounts. The résumé, review, planning and
ranking steps have no tools at all. The search helpers and outreach may search the web and nothing else. None can read
your files, run a command or open a page. See [`server/ai/claude.ts`](../server/ai/claude.ts).
