# Security

## Report a problem

Please don't open a public issue. Use GitHub's
[private report form](https://github.com/edu-gavinallison/rolebook/security/advisories/new). Say what you found, how to
repeat it, and what someone could do with it. Leave out real résumés, keys and contacts.

This is a spare-time project, so replies may take a week or so. Fixes go into the newest version only.

## What Rolebook protects against

- **Other websites using it through your browser.** It answers only to expected host names, and accepts changes only from its own pages.
- **Other devices.** It listens only on your own computer. To change that, or to use another name for it, you must set a long token. After five wrong tries, that address waits a minute.
- **Hostile postings.** AI steps that read postings have no tools. Postings are shown as plain text.
- **Hostile files.** A résumé file is read in a thread of its own, with a time and memory limit, and nothing in it is run.
- **Hostile links.** It opens only public web addresses, and checks again at every redirect.

[How it works](docs/how-it-works.md#untrusted-text) has more.

## What it doesn't

- Someone who can already use your account on the computer. Files in `profile/`, `data/` and `.env` aren't encrypted.
- Other accounts on a shared computer, while Rolebook runs without a token. Set `ROLEBOOK_TOKEN` there.
- Reading traffic on a shared network, if you open Rolebook to other devices without a VPN or HTTPS.
- A misleading posting that affects the wording of a draft. Read everything before you use it.
