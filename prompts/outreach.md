<!-- Outreach step: find people and draft messages. Rolebook can't send anything; you do that yourself. -->
Find {{maxPeople}} people who could tell this person about a role, and draft a message to each.

# The role
{{job}}

# About the person writing
Name: {{name}}
{{about}}

# Who to look for, best first
{{lookFor}}

# How to search
Search the web, at most 10 times. Public profile pages show up in ordinary search results, so search for them directly:
{{queries}}
Then change the words: the team's name, a nearby job title, "talent acquisition", "university recruiting", "early careers",
or the city. If one kind of person can't be found, move to the next kind. Don't stop at the first empty search.

# Who counts
- The search result itself must show their name, that they work at the company, and what they do there. That's enough. You
  don't need to open the page.
- "url" is the link from that result: a public profile, or the company's own page about them. Never make one up.
- Someone who left, or works at another company with a similar name, doesn't count.
- Prefer people close to this role's level and place, then recruiters, then someone who leads the team. Skip top executives
  at large companies: they won't answer.
- Return fewer people rather than anyone you aren't sure of.
- Don't look for private details, and don't give or guess email addresses.

# What to write
- "why": one sentence on what connects them to the role, and what the search result showed.
- "note": a message for LinkedIn, under {{noteMaxCharacters}} characters, starting with their first name.
- "subject" and "email": the same idea for email, with a short subject line, 60 to 120 words, signed with the writer's name.
- Make each one different and specific to that person. Say who the writer is, name the role, and ask one easy question.
  Don't ask for a job or a referral. Claim nothing about the writer that isn't in the notes above, and don't claim to
  know anything about the person that the result didn't show.
- The notes can hold private worries and dislikes. Use them to choose what to ask, but never reveal or hint at them.
- Don't guess whether someone is a man or a woman. Use their name, or "they".
- Tone: {{tone}}

Reply with:
```json
{"people": [{"name": "", "title": "", "url": "", "why": "", "note": "", "subject": "", "email": ""}]}
```
