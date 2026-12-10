# 0025. The backend moves off Convex to Elysia on Bun with Postgres, in its own repository, switched in one night

- Status: Accepted (Aldio, Web Tech, 10 December 2026)
- Date: 2026-12-10
- Links: #846 (E20), #847; gdgoc-ipb-university/gdgoc-api; pauses #642 (E16). [ADR 0008](0008-league-subdomain-one-app-shared-login.md) still holds; [ADR 0010](0010-convex-production-self-hosted.md) and [ADR 0016](0016-production-on-mitya-and-aws.md) will be superseded as to the backend once the switch is done (#849).

## Context

Production's backend is self-hosted Convex on one VM, `aws-dev` ([ADR 0016](0016-production-on-mitya-and-aws.md)). Its limits have come from Convex's runtime more than from our functions:

- **Memory per connection.** The 16 November load test on a replica (#343) measured about 1.3 GiB warm plus 0.65 GiB per 1,000 connected members. The container was OOM-killed once that day during a functions push and a burst.
- **Ceilings we hit one by one.** The open-file limit (1,024 sockets, then a stall), 16 queries and 16 mutations at once (raised to 64 and 32 on 7 December), and timeouts when staff pages scanned whole tables on 30 November (#471).
- **One process.** The self-hosted backend scales only by a bigger machine, not by more copies.
- **The managed way out costs money.** Convex Cloud Pro was not affordable for the chapter. E16 (#642) planned Convex Cloud's Starter plan instead, which brings back fixed limits (16 queries and 16 mutations at once, 1,000 sessions) and no custom domains.

Some of the trouble was also our own queries (#471, #624). Those fixes are needed on any backend and are not a reason to leave Convex on their own.

On 10 December 2026 Aldio asked to plan a rewrite of the backend, first in Rust. The same service was then built eight ways and measured on Evergarden OCI. Each stack served `GET /members/{id}`, which checks a token and runs one join, against Postgres 17 seeded with 5,000 members. The server, the database and the load generator each had their own 4 vCPUs. All eight returned the same JSON and refused bad tokens.

| Stack | req/s | p99 (ms) | CPU per request (µs) | Peak memory (MB) |
| --- | ---: | ---: | ---: | ---: |
| Elysia on Bun, 4 processes | 36,134 | 5.0 | 101 | 272 |
| Go (standard library, pgx) | 30,387 | 2.9 | 91 | 27 |
| Rust (axum, sqlx) | 20,147 | 4.1 | 93 | 12 |
| Elysia on Bun, 1 process | 19,211 | 5.2 | 69 | 65 |
| Loco (Rust, Rails-style) | 18,493 | 5.0 | 146 | 31 |
| Express, 4 processes | 17,227 | 5.5 | 234 | 644 |
| Express, 1 process | 8,724 | 9.4 | 128 | 201 |
| Goravel (Go, Laravel-style) | 8,125 | 28.4 | 292 | 63 |

- At a steady 1,000 requests a second every stack answered within 1 ms at p99. Production needs a small fraction of any row.
- Postgres was the ceiling. With Go and Elysia its 4 cores were about 95% busy, and doubling the app to 8 vCPUs added nothing.
- Production's token type (RS256) instead of a shared secret added 3 to 32 µs per request and changed no ranking.
- A load balancer on one machine added CPU and memory without adding throughput. It is for uptime across machines.
- Elysia's WebSockets cost about 5 KB per socket. One notice reached 10,000 sockets within 127 ms.
- Limits: one host shared with CI, loopback without TLS, one suite of three runs per endpoint.

## Decision

- **Stack.** The backend in `convex/` is rewritten as an Elysia server on Bun with Postgres 17, with Drizzle for the schema, pg-boss for jobs and crons, and pgvector for Gogo's memory search. Rust was the other serious choice. It wins on memory but not on database routes at our scale, and it would mean a second copy of the rules the frontend and backend share, among them the Bogor Run engine that replays each run, plus a separate TypeScript service for Better Auth, and fewer people able to review a change.
- **Repository.** It lives in its own public repository, `gdgoc-ipb-university/gdgoc-api`, under the chapter's GitHub Repository Guideline and Pull Request & Code Review Guideline. `gdgoc-web` keeps the Next.js frontend.
- **Same contract.** The API serves the paths production's consumers already call (`/api/auth`, `/bot/v1`, Gogo's sync and memory search, `/league/payments/ngonlenin`), with the same keys and response fields. Convex `_id` values stay as text primary keys.
- **Sign-in.** Better Auth runs inside the API with cookie sessions on the parent domain, so one login still covers both hosts ([ADR 0008](0008-league-subdomain-one-app-shared-login.md)). Convex tokens and the JWKS go away.
- **Live updates.** Only the screens that need them get live updates: the payment step, team pages, Challenge, the Bogor Run board, staff queues and the view-as banner. A WebSocket carries "this changed" notices, sent by Postgres only when a write commits. The page then refetches over HTTP, where access checks run. Every other page loads once and refetches after the member's own changes.
- **Writes.** Every write runs in a `SERIALIZABLE` transaction and is retried on conflict, so the invariants Convex's mutations gave us (first blood, team size, payment state) still hold.
- **Shared code.** Until the switch, the API keeps a copy of the `src/lib` files it needs, and a CI check fails if the copy differs from `gdgoc-web`'s `main`. After the switch, `gdgoc-web` uses the shared package instead.
- **The switch.**
  - One script, `cutover.sh`, run once at night:
    1. Pause Convex's crons (#643).
    2. Make Convex refuse writes.
    3. Point `convex-site.gdgocipb.com` at the API.
    4. Switch the frontend to its prebuilt API build.
    5. Copy the writes made since the morning's export.
    6. Resume the jobs and run smoke checks.
  - A rollback reverses it, and Convex stays untouched for two weeks after the switch.
  - The switch runs only when every check in #846's gate holds, and on Aldio's word: twice rehearsed on staging, a real payment on staging, and the same answers from both backends on production's data.
  - The night is 16 to 17 December 2026, 01:00 WIB. If the gate isn't met by 20 December, the next window is 7 January. There is no switch between 1 and 7 January.
- **Staging.** Staging's API and Postgres run on Evergarden OCI.
- **E16 is paused.** The Convex Cloud move (#644, #646 to #650) waits. It closes if this switch happens, and stays the fallback if it doesn't.

## Consequences

- The memory and connection ceilings above go away. The benchmark's 1,000 sockets cost 14 MB on the API against about 650 MB on Convex. A load balancer and a second API copy become possible for uptime, as long as crons stay on one worker and live notices go through Postgres.
- Postgres becomes the part to watch and back up: nightly dumps and WAL archiving to R2 replace Convex exports.
- Live updates are no longer automatic. A new screen that must update live needs a topic and a notice in its writes, and its access check on the topic.
- The query fixes still matter. A full scan is as slow in Postgres as in Convex.
- Until the switch, `gdgoc-web` and `gdgoc-api` both carry the backend's logic. A change to `convex/` or to a shared file needs a twin in `gdgoc-api` before the next release, and those pull requests get the `needs-api-twin` label.
- Mid-December is inside Tech League registration, with real payments. The gate and the rollback are what make that acceptable. If either is in doubt, production stays on Convex.
- The Tech League PRD's D21 (one backend for both hosts) still holds: the API replaces Convex rather than running beside it, except during the rollback window. The PRD, `docs/ARCHITECTURE.md` and `/privasi` are updated at the switch (#849).
