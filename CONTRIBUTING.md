# Contributing

Thanks for helping. PairFounders is deliberately small: no framework, no build step, one dev dependency. Contributions that keep it that way are the easiest to merge.

## Getting started

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev    # http://localhost:8787
npm test
```

## Before you open a pull request

- Open an issue first for anything larger than a bug fix, so we can agree on the approach.
- Keep the change focused. One fix or feature per pull request.
- Add or update a test in `test/` when you change matching, rooms or validation.
- `npm test` passes, and `node test/e2e.mjs http://localhost:8787` passes against a running dev server.
- No new dependencies without discussion.
- Never commit secrets. `.dev.vars` is ignored; production secrets belong in `wrangler secret put`.

## Design and brand files

The visual design, page markup, illustrations, logos and name are not open source (see [NOTICE.md](NOTICE.md)). You can still send fixes to those files, such as accessibility or layout bugs. By contributing to them you agree the project may use your change under its existing terms.

## Licence of contributions

Contributions to the open-source parts are accepted under the [MIT licence](LICENSE).
