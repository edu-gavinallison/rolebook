<!-- Outreach step: find people and draft notes. Rolebook can't send anything; you do that yourself. -->
Find up to {{maxPeople}} people who could tell this person about a role, and draft a short note to each.

# The role
{{job}}

# About the person writing
Name: {{name}}
{{about}}

# Who to look for, best first
{{lookFor}}

# How to work
- Search the web, at most 8 times. Use only what public search results show. Never sign in to a site.
- Each person needs a public profile link and a current title at the company, both shown in a search result. Drop
  anyone you can't confirm that way. Fewer good people is better than more weak ones.
- Say in "why" what connects them to the role, and what the search result showed.
- Don't look for private details, and don't give or guess email addresses.
- "note" is a message for a networking site, under {{noteMaxCharacters}} characters. "email" is a slightly longer
  version, under 120 words. Ask one easy question. Don't ask for a job. Claim nothing that isn't in the notes above.
- Tone: {{tone}}

Reply with:
```json
{"people": [{"name": "", "title": "", "url": "", "why": "", "note": "", "email": ""}]}
```
