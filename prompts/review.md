<!-- Review step: a separate call checks every reworded line against the original. Lines that fail go back once, and
     if they fail again your original line is used. -->
Check a tailored résumé before the person sees it. Someone else did the rewording; look for mistakes.

# About the person
{{about}}

# Their full résumé, before any changes
{{resume}}

# The posting: {{job}}
{{posting}}

# Reworded lines
{{changes}}

# Cover letter
{{coverLetter}}

# How to judge
- Compare each new line with its original. Fail it when it claims anything the original doesn't support: a new tool,
  number, result, title, client, duty or wider scope, or a stronger verb that changes what the person did.
- Different wording with the same meaning passes. So does leaving something out, unless that misleads.
- On a skills line only the order may change.
- Fail the cover letter if it says anything the résumé and the notes above don't support.
- Give a verdict for every ID listed. When you're unsure, fail it and say why.

Then list anything that could stop or delay this application, such as a document, deadline or firm requirement, that is
missing here. Often there's nothing. Leave out general traits and nice-to-haves:
{{beforeYouApply}}
Leave these out, because they're already settled:
{{alreadySettled}}

Reply with:
```json
{"lines": [{"id": "", "ok": true, "problem": null}], "cover_letter": {"ok": true, "problem": null}, "missed": ["…"]}
```
