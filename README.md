# Calo

[![CI](https://github.com/manavmann/Calo/actions/workflows/ci.yml/badge.svg)](https://github.com/manavmann/Calo/actions/workflows/ci.yml)

Syncs Canvas due dates to Google, Apple, and Notion Calendar.

## Run it locally

Needs Node 24+ (see `.nvmrc`), pnpm, and Docker.

```sh
pnpm demo      # install, add sample data, and start everything
```

Or step by step:

```sh
pnpm install
pnpm sample      # a sample student with SFU courses and deadlines
pnpm dev       # Postgres, the API, and the web app on http://localhost:5173
```

The web app is a React app in `apps/web`. In development Vite serves it and
passes `/api` and `/f` through to the API on port 3000, so both share one
origin, as they do in production, where the API serves the built app
(`pnpm build`, then `pnpm --filter @calo/api start`).

`pnpm sample` and `pnpm dev` start Postgres in Docker, make `apps/api/.env` from
`.env.example` if it's missing (with a new encryption key), and bring the
database tables in line with the schema. Ctrl-C stops the apps and Postgres.

`pnpm sample` prints a link that signs in as the sample student. It takes
`--students N --courses N` for more of both. To sign in as someone else,
`pnpm --filter @calo/api dev:session you@sfu.ca` prints a link the same way.
Both refuse to run against a database that isn't on this machine.

Once a user has connected Canvas, pull their events into the database:

```sh
pnpm --filter @calo/api sync you@sfu.ca
```

If they've connected Google Calendar, the same command then writes the events
to a "Calo" calendar in their Google account.

`pnpm test` runs every package's tests. The API's run against Postgres, so
it has to be up (`docker compose up -d`); they use their own `calo_test`
database, which is recreated on every run and never touches the one above.
`pnpm --filter @calo/api db:studio` opens a browser view of the database.
`pnpm coverage` runs every package's tests at once and reports line coverage
for core, the API and the web app, failing below each package's floor in
`vitest.config.ts`.

## Google

Calo uses one Google OAuth client for two separate grants:

- **Sign in with Google** asks for `openid email` only. Calo keeps the
  account's id and email address, and nothing else from Google.
- **Connect Google Calendar**, from the Google Calendar page, asks for
  `calendar.app.created`. Calo writes to a calendar it creates in the
  student's account, and can't see or change their other calendars.

To set up a client for local development, in the
[Google Cloud console](https://console.cloud.google.com/):

1. Create a project, and enable the **Google Calendar API** for it
   (APIs & Services > Library).
2. Under **Google Auth Platform**, set up the app with audience **External**.
   Under **Audience**, add the Google accounts you'll sign in with as test
   users. Under **Data Access**, add the scopes `openid`,
   `.../auth/userinfo.email` and
   `https://www.googleapis.com/auth/calendar.app.created`.
3. Under **Clients**, create a **Web application** client with these
   authorized redirect URIs, and put its ID and secret in `apps/api/.env`:
   - `http://localhost:5173/api/auth/google/callback`
   - `http://localhost:5173/api/google/callback`

Both URIs come from `APP_ORIGIN` in `.env`; a deployed instance registers the
same two paths on its own origin. Without a client, sign in with the link
from `pnpm sample` or `dev:session` instead.

While the app's publishing status is **Testing**, only its test users can
sign in or connect, and Google expires calendar refresh tokens after 7 days.
The Google Calendar page then asks to reconnect.

## Browser extension

The Chrome extension in `apps/extension` is the easiest way to connect Canvas.
With the student signed in to Canvas, it reads their profile once to find
their calendar feed URL, keeps that URL in the browser, and every hour (or on
Sync now) downloads the feed, parses it with `@calo/core`, and posts the
events to Calo. The feed URL and Canvas's cookies never reach Calo.

```sh
pnpm --filter @calo/extension build     # dist/, for http://localhost:5173
```

Load `apps/extension/dist` in Chrome from `chrome://extensions` with
**Developer mode** on and **Load unpacked**. Then make a pairing code on the
web app's Canvas page and paste it into the extension's popup.

`pnpm e2e` loads the extension into Chromium with Playwright and runs it
against a fake Canvas and a real API with its own database. The store
package is `CALO_ORIGIN=https://<deployed origin> pnpm --filter
@calo/extension package`; see [docs/chrome-web-store.md](docs/chrome-web-store.md)
and the [privacy policy](docs/privacy.md).

## ICS feed

Apple Calendar, or any app that can subscribe to a calendar by URL, can
subscribe to a feed of the events sync has stored. In the web app, **Apple
Calendar** makes the private feed URL, shows it again, and makes a new one
if the old one got out; the old one stops working at once. The page has the
steps for a Mac and an iPhone.
