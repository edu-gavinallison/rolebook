# Job sources

Rolebook reads a hiring system only when its provider documents the job list for public use. These notes were
checked in December 2026. Terms change, so check them again before relying on them. This isn't legal advice.

| Source | Default | Why |
|---|---|---|
| [Greenhouse](https://docs.greenhouse.io/job-board.html) | On | A documented, public Job Board API. No sign-in |
| [Lever](https://github.com/lever/postings-api) | On | A documented, public Postings API. Its guide says other parties may read these jobs |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) | On | A documented, public Job Posting API. Rolebook skips jobs marked as unlisted |
| Workable | Off | The list its job widget uses is public, but isn't documented for this. You can switch it on in `sources`, at your own decision |

## The company list

[`companies.json`](../companies.json) holds more than 2,100 employers that use one of the first three systems. Their board addresses
came from [Common Crawl](https://commoncrawl.org), a public index of the web, and each was checked in December 2026: the list
could be read and had open jobs in it. Boards that were empty, broken or only for senior staff were left out. Being
on the list doesn't mean an employer endorses Rolebook, or that Rolebook endorses it.

It leans toward technology, health, education and nonprofits, mostly in the US, because those employers use these systems most.
The weekly web search covers more ground. To suggest an employer, see [Contributing](../CONTRIBUTING.md).

## Left out on purpose

- **Workday.** Its job sites have no documented public API, and Workday's
  [site terms](https://www.workday.com/en-us/legal/site-terms.html) don't allow scraping. It isn't clear that those terms cover employers' job
  sites, so Rolebook stays away.
- **SmartRecruiters.** It has a [documented API](https://developers.smartrecruiters.com/docs/posting-api), but the
  API's robots.txt asks general programs not to read it.
- **LinkedIn, Indeed and similar sites.** Rolebook doesn't open them, and drops job openings that point to them. Finding people
  is different: Claude's web search often shows public LinkedIn profiles, and Rolebook saves the name, job title and link
  from the search result. It doesn't open the profile. It never signs in to any site for you.

You can add a role from anywhere by hand: press **Add a role** and paste the posting text.

## Web search

The weekly search uses Claude's own web search tool. Rolebook then opens each result once to see if it's still up.

## How Rolebook behaves

- It says who it is: `Rolebook/0.1 (personal job search helper)`. It doesn't pose as a browser.
- It follows robots.txt on ordinary posting pages, and again when a link leads on to another page. If a site says no, the role is marked "couldn't check".
- It reads each company's list at most once a day unless you ask or change what you're looking for, and slowly: about one a second from Greenhouse.
  If a provider asks it to slow down, it stops reading that one until the next day.
- Employers with nothing for you drop to weekly, then monthly.
- It never works around a sign-in, a CAPTCHA or a block.
- It can only read. The web code has no way to submit a form.

## Adding a source

Open an issue first with a link to the provider's own page that allows public use. The code is in
[`server/jobs/boards.ts`](../server/jobs/boards.ts), and the tests use sample answers instead of the real site.
