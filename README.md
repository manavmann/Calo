# Calo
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

## Google Calendar

Calo writes to a calendar it creates in the student's Google account, using the
`calendar.app.created` scope: it can't see or change their other calendars. To
set up an OAuth client for local development, in the
[Google Cloud console](https://console.cloud.google.com/):

1. Create a project, and enable the **Google Calendar API** for it
   (APIs & Services > Library).
2. Under **Google Auth Platform**, set up the app with audience **External**.
   Under **Audience**, add the Google account you'll connect as a test user.
   Under **Data Access**, add the scope
   `https://www.googleapis.com/auth/calendar.app.created`.
3. Under **Clients**, create a **Web application** client with the authorized
   redirect URI `http://localhost:5173/api/google/callback`, and put its ID and
   secret in `apps/api/.env`.

Then, in the web app, open **Google Calendar**, choose **Connect Google
Calendar** and allow access. The next sync makes the calendar and fills it in.

While the app's publishing status is **Testing**, only its test users can
connect, and Google expires their refresh tokens after 7 days. The Google Calendar
page then asks to reconnect.

## ICS feed

Apple Calendar, or any app that can subscribe to a calendar by URL, can
subscribe to a feed of the events sync has stored. In the web app, **Apple
Calendar** makes the private feed URL, shows it again, and makes a new one
if the old one got out; the old one stops working at once. The page has the
steps for a Mac and an iPhone.
