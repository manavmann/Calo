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
Measured 2026-12-10 by `pnpm bench:sync`: 30 syncs, 1 s apart, for one student with 15 live items.

| Machine | |
| --- | --- |
| CPU | Apple M4, 10 cores |
| Memory | 16 GB |
| OS | Darwin 25.6.0 |
| Node.js | v24.24.0 |
| PostgreSQL | 18.7 (Debian 18.7-1.pgdg13+5), local (Docker) |

| Per sync | Median | p95 |
| --- | --- | --- |
| Total | 599 ms | 730 ms |
| Canvas pull | 589 ms | 718 ms |
| Database apply | 7 ms | 12 ms |
| Canvas API requests | 1 | 1 |

<details>
<summary>Every run</summary>

| Run | Total | Canvas pull | Database apply | Canvas requests |
| --- | --- | --- | --- | --- |
| 1 | 889 ms | 879 ms | 9 ms | 1 |
| 2 | 575 ms | 563 ms | 7 ms | 1 |
| 3 | 631 ms | 623 ms | 3 ms | 1 |
| 4 | 600 ms | 590 ms | 7 ms | 1 |
| 5 | 586 ms | 577 ms | 4 ms | 1 |
| 6 | 605 ms | 591 ms | 12 ms | 1 |
| 7 | 564 ms | 555 ms | 4 ms | 1 |
| 8 | 562 ms | 554 ms | 7 ms | 1 |
| 9 | 559 ms | 550 ms | 4 ms | 1 |
| 10 | 544 ms | 532 ms | 8 ms | 1 |
| 11 | 548 ms | 529 ms | 15 ms | 1 |
| 12 | 633 ms | 621 ms | 7 ms | 1 |
| 13 | 615 ms | 606 ms | 4 ms | 1 |
| 14 | 527 ms | 517 ms | 8 ms | 1 |
| 15 | 566 ms | 558 ms | 5 ms | 1 |
| 16 | 602 ms | 591 ms | 7 ms | 1 |
| 17 | 579 ms | 572 ms | 3 ms | 1 |
| 18 | 719 ms | 703 ms | 8 ms | 1 |
| 19 | 582 ms | 571 ms | 7 ms | 1 |
| 20 | 618 ms | 609 ms | 5 ms | 1 |
| 21 | 601 ms | 590 ms | 7 ms | 1 |
| 22 | 658 ms | 646 ms | 7 ms | 1 |
| 23 | 573 ms | 562 ms | 7 ms | 1 |
| 24 | 615 ms | 604 ms | 7 ms | 1 |
| 25 | 730 ms | 718 ms | 7 ms | 1 |
| 26 | 508 ms | 496 ms | 7 ms | 1 |
| 27 | 599 ms | 588 ms | 7 ms | 1 |
| 28 | 623 ms | 612 ms | 7 ms | 1 |
| 29 | 635 ms | 624 ms | 7 ms | 1 |
| 30 | 552 ms | 542 ms | 4 ms | 1 |

</details>
<!-- bench:end -->

## Against 456 ms

The median above is 599 ms, 143 ms over 456 ms. Almost all of a sync is its
one round trip to canvas.sfu.ca (a median of 589 ms, against 7 ms for the
database), so only a faster round trip would close the gap, such as running
the API on a host closer to Canvas's servers.
