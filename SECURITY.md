# Security policy

PairFounders handles live conversations between people, so we take reports seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub: **Security → Report a vulnerability** on this repository ([direct link](https://github.com/Agenticpirate/pairfounders/security/advisories/new)).

Include what you found, how to reproduce it, and the impact you expect. We aim to acknowledge reports within 3 working days and will keep you updated until it is fixed. We are happy to credit you once a fix ships.

## In scope

- The Worker and Durable Objects in `src/`
- The client in `public/`
- Anything that exposes messages, identities or profile cards, bypasses blocking, matching rules, rate limits or Turnstile

## Out of scope

- Denial of service and volumetric attacks
- Findings that need a compromised device or browser
- Cloudflare platform issues (report those to Cloudflare)
