# Changelog

Changes people will notice, newest first. Versions follow [Semantic Versioning](https://semver.org).

## 0.1.1 (2026-12-24)

Fixes from two full reviews of the first version. To update, see [Updating](README.md#updating).

**Finding jobs**

- The daily check survives a lost connection and tries again the same day. A weekly search that fails is tried again too
- An error page from a job board no longer closes your saved jobs
- A senior-sounding title you list yourself, such as "Product manager", is no longer left out
- Postings on an employer's own site are read too, and "7+ years, ideally in fintech" counts as asking for seven years
- Jobs in Indiana and Oregon written as "Fort Wayne, IN" or "Bend, OR" are found
- A change of job titles, places or level counts at once
- Adding a closed role again saves the new posting and keeps the link

**Résumés and people**

- The number check also covers amounts in words, multiples, other currencies, "over 40", and numbers that swap places
- Contact details in a section of their own are no longer sent to Claude when it rewords your résumé
- The print page keeps your lines in your order, and documents always carry your current contact details
- Finding people tells you why it failed, or that you already have everyone it found

**Automatic work and costs**

- The daily limit covers the weekly search and ranking, and the number of roles is per day
- Switching automatic work off counts from the next step on, even while it's running

**Your data and safety**

- Text you pasted, and notes from another device, are never replaced
- A full disk, a locked database, a hostile file or a second start no longer stops or disturbs Rolebook
- Opening Rolebook under another name needs a token
- The privacy page lists everything each step sends

**Also**

- The copy buttons work on a phone
- Each employer in the demo has people of its own

## 0.1.0 (2026-12-24)

First public version.

- Setup inside the app: drop in a PDF or Word résumé, fill in a settings form, and answer six questions about yourself
- Daily check of more than 2,100 employers' public job lists on Greenhouse, Lever and Ashby, plus any you add
- Made for new graduates breaking into tech, with settings for other fields
- Early-career jobs by default: senior titles and postings that ask for too much experience are left out
- Every new role scored against what you wrote about yourself, with a reason
- The best roles prepared by themselves each day: résumé, people, a LinkedIn message and an email, within a daily limit
- Weekly web search with parallel helpers, and a live check for each posting
- Résumé tailoring by rewording, with checks in code and a second AI review
- "Before you apply" list, optional cover letter, Word file and print page
- A page for new jobs, a board that starts once a résumé is ready, people and company lists, and a Setup screen
- A card that shows what Claude has cost by day and by kind of work
- Demo that needs no account and stays offline
