# Job sources

Rolebook reads a hiring system only when its provider documents the job list for public use. These notes were
checked in December 2026. Terms change, so check them again before relying on them. This isn't legal advice.

| Source | Default | Why |
|---|---|---|
| [Greenhouse](https://docs.greenhouse.io/job-board.html) | On | A documented, public Job Board API. No sign-in |
| [Lever](https://github.com/lever/postings-api) | On | A documented, public Postings API. Its guide says other parties may read these jobs |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) | On | A documented, public Job Posting API. Rolebook skips jobs marked as unlisted |
| Workable | Off | The list its job widget uses is public, but isn't documented for this |

## Left out on purpose

- **Workday.** Its job sites have no documented public API, and Workday's
  [site terms](https://www.workday.com/en-us/legal/site-terms.html) don't allow scraping. It isn't clear that those terms cover employers' job
  sites, so Rolebook stays away.
- **SmartRecruiters.** It has a [documented API](https://developers.smartrecruiters.com/docs/posting-api), but the
  API's robots.txt asks general programs not to read it.
- **LinkedIn, Indeed and similar sites.** Rolebook doesn't open them, and drops search results that point to them. It never
  signs in to any site for you.

You can add a role from anywhere by hand: press **Add a role** and paste the posting text.

## Web search

The weekly search uses Claude's own web search tool. Rolebook then opens each result once to see if it's still up.

## How Rolebook behaves

- It says who it is: `Rolebook/0.1 (personal job search helper)`. It doesn't pose as a browser.
- It follows robots.txt on ordinary posting pages. If a site says no, the role is marked "couldn't check".
- It reads each company's list at most once a day unless you ask, three companies at a time.
- It never works around a sign-in, a CAPTCHA or a block.
- It can only read. The web code has no way to submit a form.

## Adding a source

Open an issue first with a link to the provider's own page that allows public use. The code is in
[`server/jobs/boards.ts`](../server/jobs/boards.ts), and the tests use sample answers instead of the real site.
