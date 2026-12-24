<!-- Résumé step: reword lines for one posting. Code then checks each line's length and numbers, and the review step
     compares it with your original. -->
Tailor a résumé to one job posting by rewording lines that are already on it.

# About the person
{{about}}

# The posting: {{job}}
{{posting}}

# Résumé lines: [ID, most characters allowed] text
{{lines}}

# What you may do
- Reword a line so the part that matters most to this posting comes first. Use the posting's own words where the
  person's work truly matches them.
- Change the order of the items on a skills line. Never add or remove one.
- Leave a line alone when rewording wouldn't help. Changing 3 to 8 lines is typical.

# What you must never do
- Say anything the original line doesn't support. Keep the same facts, numbers and scope. Don't add a tool, result,
  title or duty, and don't use a stronger verb: "helped" must not become "led".
- Go over a line's character limit.
- Use any of these words or phrases: {{neverSay}}

# Cover letter
{{coverLetterRule}}

# Before you apply
List everything the posting asks for that the person has to confirm, meet or attach: documents, start date, right to
work, place, travel, tests, deadline. One short line each. Don't decide for them that they meet it. Leave these out,
because they're already settled:
{{alreadySettled}}

{{feedback}}

Reply with:
```json
{"rewrites": {"<line ID>": "new text"}, "cover_letter": null, "before_you_apply": ["…"], "emphasis": "one sentence on what you put first, and why"}
```
