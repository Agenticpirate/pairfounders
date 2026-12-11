<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/icon-dark.svg">
    <img src="public/icon-light.svg" width="88" height="88" alt="PairFounders logo">
  </picture>
</p>

<h1 align="center">PairFounders</h1>

<p align="center">
  <b>Meet founders. Not strangers.</b><br>
  Anonymous one-to-one chat for founders. Pick a goal, get paired, talk. Swap profiles only if it clicks.
</p>

<p align="center">
  <a href="https://github.com/Agenticpirate/pairfounders/actions/workflows/ci.yml"><img src="https://github.com/Agenticpirate/pairfounders/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-D0F35A?labelColor=20231B" alt="Code licence: MIT"></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/design%20%26%20brand-all%20rights%20reserved-686C60?labelColor=20231B" alt="Design and brand: all rights reserved"></a>
  <img src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-F38020?labelColor=20231B&logo=cloudflare&logoColor=white" alt="Runs on Cloudflare Workers">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.png">
    <img src="docs/hero-light.png" width="860" alt="PairFounders home page">
  </picture>
</p>

---

## What it is

A founder opens the site, picks what they want to talk about (feedback, fundraising, co-founders, growth…) and is paired with another founder in seconds. The chat is anonymous. If both sides agree, they exchange profile cards. When the conversation ends, the server deletes it.

- **No sign-up.** A random browser id, nothing else.
- **Smart pairing.** Scored on intent, industry, stage and wait time, relaxing over a few seconds so nobody waits forever.
- **Private by design.** Messages exist only while the room is open. Profiles are shared only by mutual consent.
- **Safety built in.** Cloudflare Turnstile before matching, blocking, rate limits, reports with server-side excerpts, 90-day report retention.
- **Small.** No framework, no build step, one dev dependency (`wrangler`).

## Architecture

Everything runs on Cloudflare: one Worker, two Durable Object classes, D1 for safety reports, static assets on the CDN.

```
browser ──HTTPS──▶ Worker ──▶ static assets (CDN)
   │                 │
   │ WS /api/lobby   ├──▶ Lobby DO  "lobby-0..N-1"   waiting founders only; scores & pairs every 2s
   │                 │        │ creates room, hands each side a one-time seat key
   │ WS /api/room/id └──▶ Room DO   one per conversation  seats, ordered messages, exchange consent
   │                                        │
   └─ /api/presence (edge-cached 15s)       └──▶ D1 `reports` (only on report; 90-day cron purge)
```

| File | What |
|---|---|
| `src/index.js` | Worker: origin check, input validation, routing, Turnstile, presence, retention cron |
| `src/match.js` | Pure scoring and pairing (intent 35, wait 25, industry 15, stage 10; relaxes over ~7s) |
| `src/lobby.js` | Matchmaking shard. Ticket states `waiting → reserved → matched`; failed room creation returns both to `waiting` |
| `src/room.js` | Conversation. Server-assigned `seq`, client message ids for dedupe, resync from `since`, 8 msgs/10s, 2000 chars, mutual exchange, report, 60s reconnect window, wipes all state on end |
| `public/app.js` | Client: routing, lobby and room sockets, reconnect, export, screenshot |

**Correctness guarantees** (covered by tests): no self-match, no matching blocked founders (either direction), nobody in two pairs, unknown seat keys rejected, foreign-origin sockets rejected, duplicate sends delivered once, reconnect replays only missed messages, unsafe URL schemes dropped from profile cards, report excerpts taken from the server's copy (not the reporter's).

**Privacy:** messages live only in the Room's storage while the room exists and are deleted on end. The other founder only sees your intent, industry, stage, country flag and a 64-bit hash of your random browser id (used for blocking).

## API

| Route | Type | Purpose |
|---|---|---|
| `GET /api/presence` | HTTP | Number of founders searching (edge-cached 15s) |
| `GET /api/verify` | HTTP | Returns the Turnstile site key |
| `POST /api/verify` | HTTP | `{ token, anon }` → checks Turnstile, returns a short-lived signed `pass` |
| `GET /api/lobby?anon&pass&intent&industry&stage&avoid` | WebSocket | Join the queue; receives a room id and seat key when paired |
| `GET /api/room/:id?key` | WebSocket | The conversation: messages, typing, exchange, report, end |

Sockets are accepted only from the site's own origin. `/start`, `/searching`, `/chat` and `/past-chats` serve the single-page app; any other path that isn't a file is a real 404.

## Run locally

Requires Node 20+.

```bash
npm install
cp .dev.vars.example .dev.vars   # Cloudflare's public Turnstile test keys
npm run dev                      # applies the D1 migration locally, serves on http://localhost:8787
```

```bash
npm test                                  # matchmaking unit tests
node test/e2e.mjs http://localhost:8787   # two-founder end-to-end check (server must be running)
```

To try it by hand, open two windows with separate storage (for example `localhost` and `127.0.0.1`, or a private window). The same browser is never paired with itself.

## Deploy your own

```bash
npx wrangler d1 create <your-db-name>   # put the database_id into wrangler.jsonc
npx wrangler secret put TURNSTILE_SECRET
npm run deploy
```

1. Create a Turnstile widget (free) in the Cloudflare dashboard and put its **site key** in `wrangler.jsonc` → `vars.TURNSTILE_SITEKEY`.
2. Add your custom domain, and a WAF rate-limiting rule on `/api/lobby` (for example 20 requests/min per IP).
3. Replace the reserved design files with your own interface and brand. See [NOTICE.md](NOTICE.md).

## Scaling

Peak concurrent connections matter, not monthly users. Assuming 1% of MAU online at peak:

| MAU | Peak online | Rooms | New matches/s (5-min chats) |
|---|---|---|---|
| 100K | 1,000 | 500 | ~3 |
| 1M | 10,000 | 5,000 | ~33 |
| 10M | 100,000 | 50,000 | ~333 |

- **Conversations scale horizontally.** Each room is its own Durable Object with no shared state. Sockets use the Hibernation API and keepalive pings are auto-answered, so idle chats don't keep objects awake.
- **The lobby is the one shared point.** It only holds founders who are searching. Raise `LOBBY_SHARDS` in `wrangler.jsonc` past a few hundred joins per second.
- **No database on the hot path.** D1 is touched only when someone files a report.

These are design estimates, not measurements. Load-test against a staging deployment before relying on them.

## Roadmap

- Region-aware lobby sharding with cross-shard fallback
- Moderation dashboard for reports
- Optional accounts for durable bans
- Self-hosted fonts
- Post-chat "was this useful?" signal

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and report security problems privately as described in [SECURITY.md](SECURITY.md).

## Licence

- **Code:** [MIT](LICENSE). Use the system however you like.
- **Design and brand:** all rights reserved. The PairFounders name, logo, visual design, page markup, stylesheet, illustrations and screenshots may not be reused. [NOTICE.md](NOTICE.md) lists the exact files.
