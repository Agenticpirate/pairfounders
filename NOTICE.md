# Notice: what is open and what is not

PairFounders is open source so you can learn from, run and build on the **system**: the matchmaking, the real-time chat rooms, the safety tooling and the Cloudflare architecture. The **look and identity** of pairfounders.com are not part of that grant.

## Open source (MIT, see [LICENSE](LICENSE))

| Path | What |
|---|---|
| `src/` | Worker, Lobby and Room Durable Objects, matchmaking |
| `migrations/` | D1 schema |
| `test/` | Unit and end-to-end tests |
| `public/app.js`, `public/options.js`, `public/theme.js` | Client logic: connection, protocol, routing, chat behaviour |
| `public/_headers`, `wrangler.jsonc`, `package.json` and repo tooling | Configuration |

## All rights reserved

Copyright © 2026 PairFounders. All rights reserved. These files are published so the repository runs as-is for local development and review. No licence is granted to copy, modify, redistribute or deploy them, or anything substantially similar, as part of another product or website.

| Path | What |
|---|---|
| `public/styles.css` | Visual design: layout, colour system, typography, motion |
| `public/index.html`, `public/guidelines.html`, `public/privacy.html` | Page markup, structure and copy |
| `public/faces.js` | Founder illustration system |
| `public/*.svg`, `public/*.png`, `public/*.jpg`, `public/favicon.ico`, `public/manifest.webmanifest` | Logos, icons, favicons, social images |
| `docs/` images | Screenshots |

## Name and logo

"PairFounders" and the PairFounders logo are the project's brand. Forks and derived projects must use a different name and logo and must not suggest they are PairFounders or endorsed by it. Saying your project is "based on the PairFounders source code" is fine.

## Building your own

To run your own service from this code, replace the reserved files with your own interface. `public/app.js` needs only the element ids it looks up, and the server API is documented in the [README](README.md#api). Questions about using the design or brand: open a [discussion or issue](https://github.com/Agenticpirate/pairfounders/issues).
