# Performance

How long one sync takes on the access-token path, and how many requests it
sends Canvas. Measured by `pnpm bench:sync` against the real canvas.sfu.ca,
for a real student's account.

## What's measured

One call to `syncUser` (`apps/api/src/sync.ts`) for a student connected with a
Canvas access token:

- **Canvas pull:** `GET /api/v1/planner/items` for 14 days back to 90 ahead,
  `per_page=100`, following Canvas's `Link` header if there's a next page;
  reading the response and normalizing it. With 100 items or fewer in that
  window, that's one request.
- **Database apply:** diffing the pull against the student's stored events by
  content hash, and writing what changed (upserts and tombstones) in one
  transaction, under the student's advisory lock.
- **Total:** both, plus loading and decrypting the connection.

Not included: the push to Google Calendar that follows a sync, and recording
the run in `sync_runs`.

## Method

`pnpm bench:sync you@sfu.ca` runs 30 syncs one second apart and times each with
`performance.now()`. The first sync stores everything; the rest find nothing
changed unless Canvas did. Canvas requests are counted per sync by wrapping
`fetch`. The median of 30 is the mean of the 15th and 16th values; p95 is the
29th (nearest rank). `--write` replaces the results below with the new run's.

The database is the local Docker Postgres; Canvas is reached over the
internet from the same machine, so network latency to canvas.sfu.ca is part
of every number.

## Results

<!-- bench:start -->
Not measured yet: this needs a real student's access token.
<!-- bench:end -->
