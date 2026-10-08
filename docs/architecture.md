# Architecture

Calo is a pnpm monorepo of four packages:

| Package | What it is |
| --- | --- |
| `packages/core` | The event model, the Canvas client and feed parser (RFC 5545), the ICS generator and the Google Calendar client. No database, no framework. |
| `apps/api` | Node.js and Hono over PostgreSQL (Drizzle): sessions, connections, sync, the ICS feed, the extension's endpoints and the scheduler. Serves the built web app in production. |
| `apps/web` | React, Vite and Tailwind: sign-in, the dashboard and the connection pages. |
| `apps/extension` | The Chrome Manifest V3 extension that reads Canvas in the student's browser. |

## Data flow

```mermaid
flowchart LR
  subgraph Browser
    ext[Extension<br/>parses the feed]
    web[Web app]
  end
  canvas[(canvas.sfu.ca)]
  subgraph Calo API
    sync[Sync<br/>diff and apply]
    push[Google push]
    feed[ICS feed /f/token.ics]
    sched[Scheduler]
  end
  db[(PostgreSQL<br/>synced_events)]
  google[Google Calendar<br/>Calo calendar]
  apple[Apple Calendar]
  notion[Notion Calendar]

  canvas -- "profile (cookies), feed (no cookies)" --> ext
  ext -- "events, POST /api/extension/ingest" --> sync
  canvas -- "planner/items (token) or feed URL" --> sync
  sched -- hourly --> sync
  web -- Sync now --> sync
  sync --> db
  db --> push --> google
  db --> feed --> apple
  google --> notion
```

### Getting events from Canvas

Every way in ends as a list of `CaloEvent`s (`packages/core/src/event.ts`) and
the window of time they cover:

- **Extension.** The extension finds the student's calendar feed URL from
  their Canvas profile with their logged-in session, keeps it in
  `chrome.storage.local`, downloads the feed and runs `parseCanvasFeed` on it,
  then posts the events to `/api/extension/ingest` with its device token.
  The API checks every field before writing anything (`apps/api/src/extension.ts`).
- **Access token.** The API asks `GET /api/v1/planner/items` for 14 days back
  to 90 ahead, 100 items a page, so a window of 100 items or fewer is one
  Canvas request (`fetchPlannerItems` in core).
- **Feed URL.** The API downloads the student's feed and parses it itself.

### Sync

`applyPull` in `apps/api/src/sync.ts` diffs the pull against what's stored for
the student by content hash (`sync-diff.ts`), and writes only what changed. An
item missing from the pull is tombstoned (`deleted_at`) if its start is inside
the window the pull covers, less a day at each end. Rows are never deleted, so
the outputs can tell an item is gone and remove it.

`recordSync` in `apps/api/src/sync-run.ts` wraps every sync, whatever started
it: it runs the pull or ingest, then pushes to Google Calendar, and records the
run in `sync_runs` for the dashboard. Canvas and Google errors become fixed
messages the student can act on; nothing from an upstream error's text is
kept, since a feed URL is a credential.

Two syncs for one student never overlap. The apply takes a Postgres advisory
lock on the student (`lockUser`), which holds across processes. The push is
serialized by an in-process queue per student, so with one API instance two
pushes can't both create a Google calendar.

### Outputs

- **Google Calendar.** `pushToGoogle` (`google-push.ts`) keeps a "Calo"
  calendar in the student's account in line with `synced_events`, using the
  `calendar.app.created` scope. Each row's `google_hash` records what Google
  has, so a push that dies partway resumes where it stopped.
- **Apple Calendar.** `/f/<token>.ics` (`feed.ts`) serves the student's live
  events as RFC 5545, from the database only: a calendar app's polling never
  reaches Canvas.
- **Notion Calendar** reads the student's Google account, so the Calo calendar
  shows up there with no integration of its own.

### Scheduler

`apps/api/src/scheduler.ts` runs inside the API process. Every five minutes it
syncs each token or feed student with no sync in the last hour, one at a time.
Extension students sync from their browser on the extension's own hourly
alarm.

The scheduler is in-process on purpose: one API instance needs nothing more.
It does not coordinate across instances. With more than one API instance,
each runs its own scheduler, so a student can be synced once per instance per
hour, and the in-process push queue no longer covers pushes made by different
instances. The database lock still keeps the applies from racing. Running
several instances would need a shared job queue, or a lock around each
student's whole sync.

## Database

Drizzle schema in `apps/api/src/schema.ts`. Migrations in `apps/api/drizzle/`
are generated from it (`db:generate`) and applied in production with
`db:migrate`; development uses `db:push`. The test database is built from the
migrations, so the tests also check them.
