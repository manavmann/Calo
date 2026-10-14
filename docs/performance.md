# Performance

How long one sync takes on the access-token path, and how many requests it
sends Canvas. Measured by `pnpm bench:sync` against the real canvas.sfu.ca,
for a real student's account, on the deployed server and on a development
machine.

| Where | Median | p95 | Canvas requests per sync |
| --- | --- | --- | --- |
| Production: Railway, US East | 665 ms | 1192 ms | 1 |
| Local: development laptop | 606 ms | 740 ms | 1 |

An earlier laptop run measured 456 ms, and the higher medians above reflect
how sync time varies across runs and environments.

The table summarises the two runs below; `--write` replaces only the local
one's section, so update the table when re-measuring.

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

In both environments Canvas is reached over the internet, so network latency
to canvas.sfu.ca is part of every number. In production the script runs inside
the deployed container, against its database, with
`railway ssh -- pnpm --filter @calo/api bench:sync <email> --allow-remote-database`.

## Production: Railway, US East

Measured 2026-12-10 by `pnpm bench:sync`: 30 syncs, 1 s apart, for one student with 15 live items.

| Machine | |
| --- | --- |
| CPU | AMD EPYC 9655P 96-Core Processor, 2 cores |
| Memory | 1 GB |
| OS | Linux 6.18.60-railway |
| Node.js | v24.24.0 |
| PostgreSQL | 18.7 (Debian 18.7-1.pgdg13+5), at postgres.railway.internal |

| Per sync | Median | p95 |
| --- | --- | --- |
| Total | 665 ms | 1192 ms |
| Canvas pull | 650 ms | 1177 ms |
| Database apply | 9 ms | 20 ms |
| Canvas API requests | 1 | 1 |

New connections to Canvas, by run: 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.

<details>
<summary>Every run</summary>

| Run | Total | Canvas pull | Database apply | Canvas requests | New connections |
| --- | --- | --- | --- | --- | --- |
| 1 | 988 ms | 956 ms | 29 ms | 1 | 1 |
| 2 | 701 ms | 687 ms | 9 ms | 1 | 0 |
| 3 | 644 ms | 633 ms | 8 ms | 1 | 0 |
| 4 | 739 ms | 727 ms | 8 ms | 1 | 0 |
| 5 | 740 ms | 729 ms | 8 ms | 1 | 0 |
| 6 | 573 ms | 550 ms | 17 ms | 1 | 0 |
| 7 | 734 ms | 720 ms | 11 ms | 1 | 0 |
| 8 | 884 ms | 871 ms | 9 ms | 1 | 0 |
| 9 | 577 ms | 564 ms | 9 ms | 1 | 0 |
| 10 | 688 ms | 675 ms | 7 ms | 1 | 0 |
| 11 | 2513 ms | 2500 ms | 9 ms | 1 | 0 |
| 12 | 857 ms | 843 ms | 10 ms | 1 | 0 |
| 13 | 709 ms | 688 ms | 15 ms | 1 | 0 |
| 14 | 679 ms | 663 ms | 11 ms | 1 | 0 |
| 15 | 561 ms | 548 ms | 8 ms | 1 | 0 |
| 16 | 517 ms | 500 ms | 12 ms | 1 | 0 |
| 17 | 578 ms | 565 ms | 9 ms | 1 | 0 |
| 18 | 564 ms | 554 ms | 8 ms | 1 | 0 |
| 19 | 649 ms | 634 ms | 10 ms | 1 | 0 |
| 20 | 631 ms | 622 ms | 7 ms | 1 | 0 |
| 21 | 741 ms | 732 ms | 7 ms | 1 | 0 |
| 22 | 646 ms | 632 ms | 10 ms | 1 | 0 |
| 23 | 964 ms | 950 ms | 11 ms | 1 | 0 |
| 24 | 790 ms | 777 ms | 9 ms | 1 | 0 |
| 25 | 638 ms | 615 ms | 20 ms | 1 | 0 |
| 26 | 588 ms | 575 ms | 7 ms | 1 | 0 |
| 27 | 593 ms | 576 ms | 12 ms | 1 | 0 |
| 28 | 638 ms | 624 ms | 10 ms | 1 | 0 |
| 29 | 1192 ms | 1177 ms | 8 ms | 1 | 0 |
| 30 | 652 ms | 637 ms | 12 ms | 1 | 0 |

</details>

## Local: development laptop

<!-- bench:start -->
Measured 2026-12-10 by `pnpm bench:sync`: 30 syncs, 1 s apart, for one student with 20 live items.

| Machine | |
| --- | --- |
| CPU | Apple M4, 10 cores |
| Memory | 16 GB |
| OS | Darwin 25.6.0 |
| Node.js | v24.24.0 |
| PostgreSQL | 18.7 (Debian 18.7-1.pgdg13+5), local (Docker) |

| Per sync | Median | p95 |
| --- | --- | --- |
| Total | 606 ms | 740 ms |
| Canvas pull | 593 ms | 723 ms |
| Database apply | 7 ms | 10 ms |
| Canvas API requests | 1 | 1 |

New connections to Canvas, by run: 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.

<details>
<summary>Every run</summary>

| Run | Total | Canvas pull | Database apply | Canvas requests | New connections |
| --- | --- | --- | --- | --- | --- |
| 1 | 741 ms | 723 ms | 17 ms | 1 | 1 |
| 2 | 650 ms | 636 ms | 9 ms | 1 | 0 |
| 3 | 560 ms | 548 ms | 7 ms | 1 | 0 |
| 4 | 605 ms | 590 ms | 10 ms | 1 | 0 |
| 5 | 687 ms | 677 ms | 6 ms | 1 | 0 |
| 6 | 611 ms | 600 ms | 6 ms | 1 | 0 |
| 7 | 733 ms | 721 ms | 8 ms | 1 | 0 |
| 8 | 541 ms | 532 ms | 5 ms | 1 | 0 |
| 9 | 571 ms | 563 ms | 7 ms | 1 | 0 |
| 10 | 560 ms | 551 ms | 4 ms | 1 | 0 |
| 11 | 613 ms | 604 ms | 7 ms | 1 | 0 |
| 12 | 608 ms | 596 ms | 9 ms | 1 | 0 |
| 13 | 635 ms | 624 ms | 9 ms | 1 | 0 |
| 14 | 594 ms | 584 ms | 7 ms | 1 | 0 |
| 15 | 570 ms | 557 ms | 8 ms | 1 | 0 |
| 16 | 552 ms | 540 ms | 7 ms | 1 | 0 |
| 17 | 579 ms | 567 ms | 7 ms | 1 | 0 |
| 18 | 633 ms | 622 ms | 7 ms | 1 | 0 |
| 19 | 546 ms | 535 ms | 6 ms | 1 | 0 |
| 20 | 595 ms | 583 ms | 8 ms | 1 | 0 |
| 21 | 611 ms | 601 ms | 6 ms | 1 | 0 |
| 22 | 609 ms | 598 ms | 7 ms | 1 | 0 |
| 23 | 584 ms | 572 ms | 8 ms | 1 | 0 |
| 24 | 608 ms | 596 ms | 7 ms | 1 | 0 |
| 25 | 740 ms | 729 ms | 7 ms | 1 | 0 |
| 26 | 563 ms | 552 ms | 6 ms | 1 | 0 |
| 27 | 543 ms | 530 ms | 8 ms | 1 | 0 |
| 28 | 564 ms | 554 ms | 7 ms | 1 | 0 |
| 29 | 610 ms | 598 ms | 7 ms | 1 | 0 |
| 30 | 632 ms | 620 ms | 8 ms | 1 | 0 |

</details>
<!-- bench:end -->

## Variance

Production syncs ranged from 517 ms to 2513 ms. The slowest, run 11, spent
2500 ms in the Canvas pull and 9 ms on the database. Every run made one Canvas
request. The first run opened the connection and later runs reused it. The
database apply stayed between 7 and 29 ms, so the spread comes from Canvas's response time and the network,
not from Calo's code.

## Where the time goes

- **Almost all of it is the Canvas pull.** The database apply, which diffs
  and writes in one transaction, takes a few milliseconds (a median of 9 ms
  in production); the rest of a sync is the one planner request to
  canvas.sfu.ca.
- **It isn't connection setup.** `fetch` keeps the connection to Canvas open
  between requests, and Canvas answers with `Connection: keep-alive`. In both
  environments one connection (TCP and TLS) was opened on the first sync and
  reused by every sync after it.
- **So each later pull is one HTTPS round trip plus Canvas's time to build the
  planner response.** The benchmark doesn't separate those two: both happen
  between sending the request and receiving the last byte. A host closer to
  Canvas would shorten only the round trip.
