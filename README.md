# Calo

[![CI](https://github.com/manavmann/Calo/actions/workflows/ci.yml/badge.svg)](https://github.com/manavmann/Calo/actions/workflows/ci.yml)

Calo is a full-stack web platform that keeps a student's Canvas deadlines on
the calendar they already use. It syncs assignments and course events from
SFU's Canvas to Google Calendar through the Calendar API, to Apple Calendar
(or any calendar app) through a private ICS feed, and to Notion Calendar
through Google Calendar.

**Live:** <https://caloapi-production.up.railway.app>

![The Calo dashboard](docs/screenshot.png)

## Features

- **Three ways to connect Canvas:** a Chrome extension that reads the
  student's calendar feed in their browser, a Canvas access token, or the
  feed URL itself.
- **Google Calendar:** a "Calo" calendar Calo creates and keeps in line,
  without access to the student's other calendars.
- **Apple Calendar and others:** a private, revocable `.ics` subscription URL.
- **Notion Calendar:** through the student's Google account.
- **Hourly sync**, plus Sync now: changes and removals on Canvas reach the
  calendar too, and only what changed is written.
- **Sign in with Google**, asking only for the account's email.
- **Accessible:** audited against WCAG 2.2 AA, with axe checks in CI.

## Tech stack

- **React** 19, Vite and **Tailwind** CSS for the web app (`apps/web`)
- **Node.js** 24 with Hono for the API (`apps/api`)
- **PostgreSQL** 18 with Drizzle ORM and migrations
- A Chrome Manifest V3 extension, bundled with esbuild (`apps/extension`)
- A shared TypeScript package for the event model, the Canvas and Google
  clients, and the RFC 5545 ICS parser and generator (`packages/core`)
- Vitest, Testing Library and Playwright with axe-core for tests

## Quickstart

Needs Node 24 (see `.nvmrc`), pnpm and Docker.

```sh
git clone https://github.com/manavmann/Calo.git
cd Calo
pnpm demo
```

`pnpm demo` installs dependencies, starts Postgres in Docker, creates
`apps/api/.env` with an encryption key if needed, creates local sample data,
and starts the API and web app. Open the one-time link it prints to sign in
locally as `mira.fraser@sfu.ca`. Ctrl-C stops the app and Postgres.

Use `pnpm dev` to restart the app and `pnpm stats` to print dashboard totals.
Set up an [OAuth client](docs/google-setup.md) to sign in with Google or connect
Google Calendar.

To try the extension, `pnpm --filter @calo/extension build`, then load
`apps/extension/dist` unpacked from `chrome://extensions` with Developer mode
on, and paste a pairing code from the web app's Canvas page.

## Testing and coverage

```sh
pnpm typecheck   # every package, the scripts and the e2e tests
pnpm test        # unit and API tests (the API's need: docker compose up -d)
pnpm coverage    # all of the above, with line coverage per package
pnpm e2e         # Playwright: the extension against a fake Canvas, and axe
```

Measured line coverage is 92.47% overall. CI checks package coverage floors
in `vitest.config.ts` and runs type checking and end-to-end tests.

The access-token benchmark made one Canvas request per sync, with a median
of 665 ms in production and 606 ms locally. The production database apply
took a median of 9 ms. See [the benchmark method](docs/performance.md).

## Docs

- [Architecture](docs/architecture.md): packages, the data flow from Canvas
  to the database to Google, the ICS feed and Notion, and the scheduler
- [Security](docs/security.md): the threat model and how secrets are kept
- [Accessibility](docs/accessibility.md): 20 WCAG 2.2 AA findings across seven categories and their fixes
- [Performance](docs/performance.md): sync timing and method
- [Google setup](docs/google-setup.md): the OAuth client for local development
- [Deploying](docs/deploy.md): Railway, its variables, and Google for a new origin
- [Privacy policy](https://caloapi-production.up.railway.app/privacy)

## License

[MIT](LICENSE)
