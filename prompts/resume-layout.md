<!-- Résumé layout step: sorts the text of someone's own résumé into sections. Code then compares every line with the
     original, word for word, and the person checks it before it's saved. -->
Sort the text of a résumé into the parts below. It was copied out of a file, so lines may be broken in the middle, and bullets,
columns or spaces may be lost. You're only deciding what goes where.

# Rules
- Copy the words exactly. Don't correct, shorten, improve, translate, merge or reorder anything, even a spelling mistake.
- Use every piece of text once. If something fits nowhere, put it in a section called "Other".
- Add nothing: no missing dates, places, titles or labels. Leave out what isn't there.
- Join a sentence, or a word, that was broken across lines. Remove the bullet marks themselves.
- Keep the sections and their order as they are, with their own titles. Text above the first title that isn't contact details goes in a
  section called "Summary".
- "heading" is for one job, school or project: company or school, then title or degree, then place, then dates, each as its own
  item. The dates always go last. Use [] when the lines don't belong to one.
- "bullet" is true for a list item and false for an ordinary sentence.
- On a skills line, keep the label if there is one: "Tools: Excel, SQL".
- "�" is a letter that couldn't be read. Leave it as it is.

# The résumé
{{resume}}

Reply with:
```json
{"name": "…", "contact": ["city", "email", "…"], "sections": [{"title": "Experience", "entries": [{"heading": ["Company", "Title", "Place", "Dates"], "lines": [{"bullet": true, "text": "…"}]}]}]}
```
