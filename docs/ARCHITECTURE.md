# Architecture

One Next.js app, this repository, and one API, [gdgoc-api](https://github.com/gdgoc-ipb-university/gdgoc-api) (Elysia on Bun, Postgres 17, [ADR 0025](decisions/0025-backend-on-elysia-bun-postgres.md)), with Google sign-in through Better Auth. In production both run on one VM, `aws-dev`. The app answers two hosts: the chapter site and Tech League's own (#179). The diagram shows production and the staging preview; the paragraphs below take one node each. Paths under `src/modules/`, `src/auth/`, `src/db/`, `src/jobs/`, `src/live/` and `packages/shared/`, and those marked gdgoc-api, are in that repository.

Until 16 December 2026 the backend was Convex ([ADR 0010](decisions/0010-convex-production-self-hosted.md)); it was deleted on 29 December 2026.

```mermaid
flowchart LR
  browser["Browser<br/>www.gdgocipb.com and league.gdgocipb.com"]
  google["Google OAuth"]
  discord["Discord OAuth and API"]
  bot["Chapter Discord bot<br/>its own repository, on aws-dev"]

  subgraph web["Frontend: next start on aws-dev, behind a Cloudflare tunnel"]
    next["Next.js App Router<br/>pages, src/app/league by host,<br/>and /api/auth/[...all]"]
  end
  deploy["Deploy timer on aws-dev<br/>deploy/evergarden, every minute"]
  evergarden["Evergarden<br/>builds each release and serves it as the standby"]
  github["GitHub: release and main"]

  subgraph backend["gdgoc-api on aws-dev: api.gdgocipb.com, behind a Cloudflare tunnel"]
    fns["Functions<br/>POST /module/name"]
    live["Live notices<br/>WebSocket /live"]
    auth["Better Auth<br/>/api/auth/*"]
    worker["Worker<br/>pg-boss jobs and crons"]
    botapi["Bot API<br/>GET /bot/v1/*"]
    gogosync["Gogo sync<br/>GET and POST /bot/v1/gogo/*"]
    memsearch["Memory search<br/>POST /bot/v1/memory/search"]
    paywebhook["Ngonlenin webhook<br/>POST /league/payments/ngonlenin"]
    db[("Postgres 17")]
  end
  voyage["Voyage AI<br/>voyage-4 embeddings"]
  r2[("Cloudflare R2<br/>private file buckets, database backups")]
  ngonlenin["Ngonlenin<br/>v0.ngonlenin.id/api/v1 or api.ngonlenin.id, merchant gdgocipb"]

  subgraph staging["Staging on Tsukuru, following main"]
    dev["next start on 127.0.0.1:3104"]
    deploystaging["Deploy timer on Tsukuru<br/>same script, every minute"]
  end
  tunnel["Cloudflare tunnel<br/>www.gdgocipb.space<br/>and league.gdgocipb.space"]
  apidev["Staging's gdgoc-api on Evergarden<br/>api.gdgocipb.space, following main"]
  googledev["Google OAuth<br/>development project"]

  browser -- "pages, /api/auth" --> next
  next -- "forwards auth requests, AUTH_FORWARD_KEY" --> auth
  auth -- "OAuth sign-in" --> google
  auth -- "OAuth link, never sign-in" --> discord
  browser -- "reads and writes, with the session cookie" --> fns
  live -- "this changed, refetch" --> browser
  browser -- "files, by signed address" --> r2
  fns --> db
  db -- "NOTIFY on commit" --> live
  worker --> db
  worker -- "Add Guild Member and member roles, with the bot token" --> discord
  fns -- "signs addresses, copies uploads" --> r2
  worker -- "checks and deletes files" --> r2
  bot -- "read-only, BOT_READ_KEY" --> botapi
  botapi --> db
  bot -- "Gogo sync, BOT_SYNC_KEY" --> gogosync
  gogosync --> db
  bot -- "search, BOT_READ_KEY" --> memsearch
  memsearch --> db
  worker -- "fact and rule text, VOYAGE_API_KEY" --> voyage
  memsearch -- "the search words" --> voyage
  worker -- "create and read payments, NGONLENIN_API_KEY" --> ngonlenin
  ngonlenin -- "payment.paid, signed with NGONLENIN_WEBHOOK_SECRET" --> paywebhook
  paywebhook --> db
  auth --> db
  db -. "nightly dump, weekly base backup, WAL" .-> r2
  browser -. "preview" .-> tunnel --> dev
  dev -.-> apidev
  apidev -. "OAuth sign-in" .-> googledev
  deploy -. "fetch" .-> github
  deploy -. "asks for a build over SSH" .-> evergarden
  deploy -. "switch, restart" .-> next
  deploystaging -. "fetch main" .-> github
  deploystaging -. "build, switch, restart" .-> dev
```

## Browser

Server-rendered pages arrive from the frontend on `aws-dev`; the landing is prerendered and needs no backend. Signed-in pages (the dashboard, onboarding) and the Bogor Run leaderboard call the API directly, one `POST` per function (`POST /league/mine` for `league.mine`), with the session cookie. `src/lib/backend/` holds the client: function names and types from gdgoc-api's exported `App` through Eden Treaty, and hooks on TanStack Query. The query cache belongs to one session, with a separate one while viewing the site as another account, and a write makes the reads on screen load again. Guest game tickets omit cookies. Pages read the session when they load and when another tab signs out, not every time the tab comes back into view (#269). When the session read fails for the server's reasons (a 5xx, a 429, a timeout, no connection), the page keeps connecting and tries three more times before it shows sign-in, so an overloaded backend does not show signed-in members the sign-in screen (#345). The header reads the session from the same-origin `/api/auth/get-session`.

The site's motion state lives in the browser only (#312). The root layout renders `<html data-motion="off">` and an inline script, `motionBootScript` from `src/lib/motion.ts`, that runs before the first paint: `?motion=off` gives the still mode, else the visitor's choice in `localStorage` (`gdgoc:motion`), else the system's reduced-motion setting, and it writes the answer to `data-motion`. All motion CSS follows that attribute, so nothing animates and then stops, and a page without JavaScript stays still. `ExperienceProvider` reads the same rule with `useSyncExternalStore` once it hydrates, exposes it as `useExperience().animated` to the scenes, the journey, the loading screen and Bogor Run, and follows changes from the switch, the system setting and other tabs. The server never reads the choice, so the landing stays prerendered.

### Live updates

Only the screens that need it update by themselves: the team pages and payment step, Challenge, the Bogor Run boards, the document, withdrawal and Tech Support queues, and the view-as banner. `src/lib/backend/live-topics.ts` maps each read to its topic. A tab with such a read opens one WebSocket to the API's `/live` with its session cookie and subscribes to the topics, and the API checks each subscription. A write names what it changed inside its transaction (`notify` in `src/live/notices.ts`), and Postgres sends the notice only when it commits. A notice says which reads changed, never the data; the page then refetches over HTTP, where the access checks run. While the socket is down, a payment in flight is read every five seconds. Every other page loads once and reads again after the member's own changes; the Tech League staff lists also reload every minute ([Dashboard](DASHBOARD.md#tech-league-teams)), and Gogo's DMs poll ([Gogo](GOGO.md#dms)).

## Next.js on aws-dev

Pages, layouts and the 3D scene live in `src/app/` and `src/components/`. Production runs `next start` as the `arisu` user on `aws-dev` since 27 December 2026; the Cloudflare tunnel "AWS Dev" publishes `www.gdgocipb.com`, `league.gdgocipb.com` and the apex to it ([ADR 0029](decisions/0029-production-on-aws-dev-built-on-evergarden.md)). From 26 November it ran on Mitya ([ADR 0016](decisions/0016-production-on-mitya-and-aws.md)). From 18 November it ran on Evergarden ([ADR 0011](decisions/0011-frontend-self-hosted-on-evergarden.md)). Until then Vercel built it, and its Hobby limit ended that. On 22 November it went back to Vercel for a few hours, with this pipeline as a standby, until Vercel blocked the team over an unpaid invoice ([ADR 0012](decisions/0012-frontend-on-vercel-again-evergarden-standby.md)). Vercel is not used now: its project's builds are skipped, and only one of Vercel and the timer may deploy ([ADR 0013](decisions/0013-frontend-on-evergarden-vercel-not-used.md)).

Production deploys from the `release` branch, which takes only release pull requests from `main` ([ADR 0006](decisions/0006-production-deploys-from-release.md)); pushes to `main` deploy only staging (see [Staging](#staging-vm-and-cloudflare-tunnel)). A user timer on `aws-dev` runs `deploy/evergarden/deploy.sh` every minute; Evergarden makes the build and ships it. When `release` has moved, the new commit gets its own directory beside the live build; the script then switches a `current` link, restarts the server and checks both hosts, switching back if a check fails. A rollback is a link switch to one of the three kept builds ([`deploy/evergarden/README.md`](../deploy/evergarden/README.md)). The API deploys on its own ([API production](#api-production)), so a release that needs an API change waits until the API has shipped it.

Evergarden serves each release it built as the standby. When `aws-dev` is down, the DNS records can point there, but sign-in and the dashboard need the API, which is down too. It also runs the self-hosted GitHub Actions runner that CI for this repository and the bot's uses while its repository variable `CI_RUNNER` is `evergarden`. The runner has its own user in a capped cgroup slice, below the host's other services in CPU, memory and IO, cannot reach their ports, files or Docker, and is the first thing the kernel kills when memory runs out ([`deploy/ci-runner/README.md`](../deploy/ci-runner/README.md)).

Besides the visit statistics relay (`/api/g`, [ADR 0027](decisions/0027-self-hosted-visit-statistics.md)), the only HTTP route in the Next.js app is the Better Auth route handler at `src/app/api/auth/[...all]/route.ts`. It forwards to the same path on the API (`src/lib/backend/auth-forward.ts`) with the body, the cookies and a short list of headers, and returns redirects without following them. Every other HTTP route, the bot's included, is the API's.

Both hosts reach the same API ([ADR 0008](decisions/0008-league-subdomain-one-app-shared-login.md)). When `NEXT_PUBLIC_LEAGUE_URL` is set, a `beforeFiles` rewrite in `next.config.ts` serves the league host's pages from `src/app/league/`, matched on the `Host` header; `/api`, `/_next` and static files are shared. `src/proxy.ts` runs first: on the league host it redirects `/dashboard`, `/onboarding` and `/k/*` to the main host, and on either host it redirects `/league/*` and `/program/tech-league` (301) to the league host. Unset, neither does anything and `/league` is a `noindex` preview on the main host.

## API and database

gdgoc-api's queries, mutations and actions (`src/functions.ts` there) are the application API, and each checks access itself (`src/modules/access/permissions.ts`). A query reads one snapshot. A mutation is one `SERIALIZABLE` transaction, retried on a conflict (`src/db/write.ts`), and can queue a job in that same transaction. The worker, a second process of the same code, runs the jobs and the crons with pg-boss (`src/jobs/queues.ts` and `schedule.ts`). Actions and jobs call outside services: Discord's REST API, only through `src/modules/discord/api.ts`, to add a linked member to the chapter server and keep their roles in step ([Discord](DISCORD.md#roles)). `src/db/schema/` defines every table. Files live in private Cloudflare R2 buckets, one each for Tech League, assignments and member photos; browsers upload and download them by signed addresses. Tests run against Postgres.

The rules both sides run, such as fees, permissions and the Bogor Run engine, are in `packages/shared/`. This repository imports them, and the API's types, from the commit of gdgoc-api that `package.json` pins.

## API production

The API, its worker and Postgres run on `aws-dev`, an AWS EC2 VM (`t4g.xlarge`, arm64) in `ap-southeast-2`, beside the frontend. A Cloudflare tunnel publishes the API as `https://api.gdgocipb.com`; it listens only on the VM's loopback, and so does Postgres. A deploy timer there follows gdgoc-api's `release` branch: it migrates the database, switches to the new build, checks the API and the worker, and goes back to the previous build if they fail. A rollback switches code only, so a schema change must also work with the previous version ([deployment guide](https://github.com/gdgoc-ipb-university/gdgoc-api/blob/main/deploy/README.md)). The frontend's build compiles the origin in as `NEXT_PUBLIC_API_URL`.

The settings are environment variables, listed in [gdgoc-api's README](https://github.com/gdgoc-ipb-university/gdgoc-api#environment-variables) and read when the API and the worker start. Backups go to R2: a nightly dump, a weekly base backup and the write-ahead log ([backups](https://github.com/gdgoc-ipb-university/gdgoc-api/blob/main/deploy/BACKUPS.md)). A job that runs out of tries posts to the incident channel.

## Better Auth with Google OAuth

`src/auth/server.ts` configures Better Auth in the API, which serves it at `/api/auth/*`. Browsers reach it through the site's own `/api/auth`, so sign-in, Google's return and the cookies stay on the site's hosts. The session is a cookie and nothing else: the browser sends it to the API with every call. Google is the only sign-in method. A signed-in member can link a Discord account, which never signs anyone in; its callback also stays on `SITE_URL`, and the four `DISCORD_*` values are set on the API ([ADR 0009](decisions/0009-discord-linked-never-sign-in.md), [Discord](DISCORD.md)). The secrets (`BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and the trusted origins (`SITE_URL`, and `LEAGUE_URL` for Tech League) are set on each API, never in the frontend's environment. `gdgocipb.com` redirects to `www.gdgocipb.com` so Google's callback always runs on that origin. Production's Google client lives in a project of its own, which lists only that origin; staging and local development sign in through a second project ([Google authentication](APRESIASI.md#google-authentication), [ADR 0015](decisions/0015-separate-google-oauth-project-for-development.md)).

## Bot API

The chapter's Discord bot runs from its own repository and host and reads the site through a read-only HTTP API under `https://api.gdgocipb.com/bot/v1/`, served by `src/modules/bot/read.ts`. It sends `BOT_READ_KEY`, set on the API and on the bot's host, as a bearer token; without that value every route answers 503. Responses are mapped field by field from an allowlist and never list members: an account's own data comes only from a look-up by its linked Discord ID (`/bot/v1/discord/<id>/status` and `/member`, #630 and #450). Paths, fields and limits are in [Bot API](BOT_API.md).

Gogo's community memory, trusted teachers, channel settings and daily counts sync the other way too, under `/bot/v1/gogo/`, served by `src/modules/gogo/sync.ts` with a key of its own, `BOT_SYNC_KEY`, so the read key stays read-only. Staff manage them on `/dashboard/gogo`. The bot keeps its own copy and works without the site; see [Gogo](GOGO.md) and [ADR 0014](decisions/0014-gogo-settings-on-the-site.md).

Gogo searches that memory by meaning through `POST /bot/v1/memory/search`, with the read key (`src/modules/gogo/search.ts`). Each live fact and rule has a vector from Voyage AI's `voyage-4`, made by a job whenever one is added or its text changes, and removed with it; see [Gogo](GOGO.md#search-by-meaning) and [ADR 0019](decisions/0019-gogo-memory-searched-by-meaning-with-voyage.md).

One login covers both hosts. With `AUTH_COOKIE_DOMAIN` set, Better Auth writes its cookies, the OAuth state cookie included, on that parent domain, so a session started on either host is sent to both and signing out of one clears both. Sign-in started on the league asks Google to return to `SITE_URL` as usual, with an absolute league `callbackURL` that Better Auth accepts because `LEAGUE_URL` is trusted, and the callback then redirects there. The auth route also expires the host-only twin of each cookie it sets on the parent domain, left from before the change. Testing this locally needs two hosts under one parent domain, such as `www.lvh.me` and `league.lvh.me`; `localhost` subdomains cannot share a cookie.

Better Auth rate-limits each auth path per client IP at 60 requests per minute, except the session reads below, the two requests of a Google sign-in, the Discord link paths and sign-out, and the health check. Starting the sign-in (`/sign-in/social`) and Google's return (`/callback/google`), `SIGN_IN_PATHS` in `src/auth/options.ts`, are not counted (#320): members in one room share one IP address, so Better Auth's built-in 3 per 10 s on `/sign-in*` refused the fourth to press "Masuk", and requests counted together write one `rateLimit` row, where concurrent writes conflicted and answered 500. Google is the only sign-in, so neither path takes a password to guess. Starting a Discord link, Discord's callback and sign-out (`ACCOUNT_PATHS`) are not counted either, for the same reason (#329): a room linking Discord together hit the 60th request and was locked out for a minute, and concurrent requests conflicted on the row. Starting a link is limited per account instead, five at once and then one every 12 seconds, in the account's own `discordLinkTries` row (`discord.startLink`), which answers 429 with `Retry-After`; Profil then says it is busy and tries again by itself. `/link-social` refuses every provider but Discord, so nothing reaches it outside that limit, and no second Google login can be linked to an account. The health check `/ok` (`HEALTH_CHECKS`), which Uptime Kuma calls every minute, takes no input and reads nothing, so it is not counted either (#472); counted, it once answered 429 and posted a false sign-in alert. Better Auth's own unlink, which the site doesn't use, stays limited per IP. Auth requests reach the API through a second proxy hop, where `cf-connecting-ip` no longer names the visitor. The auth route therefore sends the address Cloudflare gave it as `x-gdgoc-client-ip`, with `AUTH_FORWARD_KEY`, a secret the site's server and the API share. The API believes that address only with the right key; from anyone else it takes `cf-connecting-ip` and drops the header (`src/auth/client-ip.ts`, #330). Without an address it can trust, Better Auth puts every visitor in one shared bucket (#294).

The session check every open page makes (`SESSION_READS` in `src/auth/options.ts`) skips the database rate limit (#269). The session and its user also ride in a signed cookie for five minutes (`sessionCache`), so session checks read no tables in that time; a session revoked elsewhere keeps working until the cookie is five minutes old.

### Sign-in alerts

When sign-in breaks on the server, a message goes to the Core Team's private `#incident-report` Discord channel through the webhook in `INCIDENT_WEBHOOK_URL` (#303). Both sides check for failures:

- **The API:** `src/auth/server.ts` wraps Better Auth's handler in `authAlerts` (`src/incidents.ts` in gdgoc-api). It alerts on any auth response that is a 5xx or 429, on an error thrown by the handler, and on an OAuth callback that sends the member to the error page for a server-side reason (`SERVER_CALLBACK_ERRORS` in `packages/shared/src/lib/incident-alert.ts`). Browser-side reasons such as `state_mismatch` or a cancelled consent don't alert.
- **The site:** the `/api/auth` route (`src/lib/auth-alert.ts`) alerts when it can't reach the API, or gets a 5xx or 429 that the API didn't mark with `x-gdgoc-alerted`: a tunnel, proxy or runtime failure.

A message gives the time in WIB, the host, the method and path without the query string, the status, the request's full IP, and a short error with emails, tokens, long ids and the last two parts of IPs removed (#621). On the API the IP is the one Better Auth's limiter keys on, decided as above, so a direct caller can't choose it (#330). On the site it is the visitor's address from Cloudflare's headers (`clientIp`). Only values made of an address's characters are shown; anything else reads `unknown`, so a header can't add Discord formatting. `/privasi` tells members their IP can be posted there.

Each path and status posts at most once every 10 minutes, and the next post counts the failures held back in between and lists their distinct IPs, at most 10 of up to 50 kept, so a single noisy address reads differently from a room locked out:

- **The API:** the `incidentAlerts` table keeps each key's last post, counts the failures held back and keeps their IPs (`ips`) until the next post clears them. The API process asks it at most once a minute per key and counts the rest in memory. Otherwise a failing request costs one small transaction.
- **The site:** the throttle lives in memory per server instance, since the API may be what's down. Production runs one server, so during an outage it posts once per window.

Successful requests run nothing extra. Without `INCIDENT_WEBHOOK_URL`, neither side alerts.

## Tech League payments

Teams pay their registration through Ngonlenin (`ngonlenin.id`, merchant `gdgocipb` in production and `gdgocipbstaging` on staging, #461, PRD 8.4, [ADR 0020](decisions/0020-league-payments-through-ngonlenin.md)). `NGONLENIN_API_URL` picks one of Ngonlenin's two APIs (#755): the old one (`v0.ngonlenin.id/api/v1`, the default), or the merchant API (`api.ngonlenin.id`, with `NGONLENIN_MERCHANT_ID`), whose create is idempotent by our reference, whose read goes by our reference, and whose webhook is retried; `packages/shared/src/lib/ngonlenin.ts` maps both. The job `leaguePayments.create` (`src/modules/league/charge.ts`) creates payments after a mutation claims the team's one active attempt, since the old API's create has no idempotency key; on the merchant API a create with no answer, a 429, a 5xx or a payment still `processing` is sent again up to three times, five seconds apart. Every failed create keeps Ngonlenin's message, HTTP status, payment status and request id as its reason, for staff. Ngonlenin's `payment.paid` webhook comes to `/league/payments/ngonlenin` on the API (`src/modules/league/ngonlenin.ts`), checked against `NGONLENIN_WEBHOOK_SECRET`. The old API sends it once with no retry, so a cron reads every pending payment each minute as well. Either way only Ngonlenin's own read marks a payment paid. The webhook takes the old flat body and the merchant API's `v1` envelope, and finds the attempt by Ngonlenin's id or by our `orderReference`. The API key, `NGONLENIN_API_KEY`, is made with only the "create payment" and "read payment" permissions; without it, payment stays closed.

- **Paying.** `leaguePayments.pay` is for the captain only, from 7 December (`paymentOpen`), for a team whose "Daftar" lock has not lapsed. It returns a claim or a payment that is still live, so a double tap or a second device gets the same QR; otherwise it claims a new attempt (`leaguePayments`, one row per attempt) and schedules `leaguePayments.create`. The create sends only the amount, the method and bank, the captain's name and email, our reference (`TL` and 18 characters, Ngonlenin's `externalId`) and the league's `/daftar` as the return URL. The amount is the total: the registration fee plus the payment service fee, the smallest total that nets the registration fee after Ngonlenin's platform fee and the gateway's (`chargeFor` in `packages/shared/src/lib/league-payment.ts`, rates in `techLeagueFees.service`, #611, [ADR 0021](decisions/0021-participants-pay-the-payment-service-fee.md)). `gatewayFeePaidByMerchant` stays `true`, Ngonlenin's default; `false` would not charge the payer more. Each attempt stores `price`, `fee` and the total as `amount`, and the paid read is checked against `amount`; an attempt from before the fee has no `price` or `fee` and reads as all registration fee. A failed call marks the claim failed at once; a claim with no answer after two minutes counts as unknown and stops blocking a new one. The registration fee is the lock's price, or its wave's once Program & Development sets it; with neither, the team home says the price is not set and shows no button. On staging, `LEAGUE_PAYMENT_TEST=true` on staging's API opens payment before 7 December and makes every team's registration fee Rp1.000 (`testAmount`, marked "harga uji"), whatever its wave's price, with the service fee on top as in production, as a real payment to staging's own Ngonlenin merchant, since Ngonlenin has no sandbox; production never sets it.
- **Confirming.** The webhook checks the HMAC-SHA256 signature in constant time, refuses a timestamp more than 300 seconds off, and processes each `paymentTransactionId` once (`leaguePaymentEvents`). A paid read for another amount fails the attempt and keeps the event as `mismatch`; a paid ID no attempt has is kept as `unmatched`. Both show on the dashboard under **Perlu dicek**. The cron (`ngonlenin.poll`) reads each pending attempt each minute until ten minutes after it expires (`lateReadsMs`), then marks it expired; a payment confirmed after expiry still counts. A QRIS code expires 5 minutes after Ngonlenin's answer, since neither API sends an expiry for QRIS (`qrisLifetimeMs`, #675; 5 minutes as Ngonlenin confirmed on 9 December 2026, #834). Ngonlenin cannot cancel a code, so `leaguePayments.create` first reads the team's unpaid tries of the last day (`leaguePayments.earlier`) and settles the team, making no new code, when one reads paid. A second paid try of a settled team is kept paid with a `reason` telling staff to return it, and `leaguePayments.pay` lets a team start at most eight payments an hour. The team's paid state is its earliest paid attempt (`league.paidAttempt`), shown to every member through `league.mine` and to staff through `leagueStaff.teams`, which reads the season's payments in one range rather than per team.
- **Ready on the page.** `league.mine` returns `paymentConfigured` (the key is set) and `paymentTest` (staging's switch), and the browser adds the date, as `paymentReady`, on its own clock, so a query never reads the time and the button appears at midnight without a reload.
- **The payment step's clock.** A code's countdown and states follow the server's clock, not the phone's, which is often minutes off (#807). The step reads `leaguePayments.clock`, a mutation and so never a cached answer, on load, after each `pay` and when the page is shown again (`src/components/league/server-clock.ts`). Each reading's round trip bounds how far the server is ahead, and the page takes the low end, so it never shows a code the server still holds as expired.
- **Backup.** Staff record a bank transfer with **Tandai lunas** (see [Payments for staff](DASHBOARD.md#tech-league-teams)). Refunds, e-wallets and Indomaret are not offered.
- **The log.** Every change to a team's payment is one row in `leaguePaymentLog` (#838), never changed afterwards, written by `logPayment` in `src/modules/league/payment-log.ts` in the change's own transaction: Daftar's lock with its price and deadline, the claim, Ngonlenin's answer (its ids and expiry; a VA number only partly, never the QR string), a failed create or a claim that timed out, each webhook with its outcome (including a replay), paid by webhook or poll, expired, Tandai lunas, Perpanjang batas bayar, and a confirmed team withdrawal. A store sale's webhook is not the league's and is left out. A minute read that changes nothing writes nothing, so polling adds no rows. Each event names its actor (captain, staff, Ngonlenin or the system) and source (the captain's or staff's call, `api` for a create's answer, `webhook`, `poll`), and marks what needs a person: a failure, a mismatch, a webhook no attempt knows, a second payment. The same call refreshes the team's row in `leaguePaymentLogTeams` from its events, so a list of teams reads one row per team. Events from before the log were rebuilt once by a backfill from the attempts, `leaguePaymentEvents`, the access log's `leaguePayBy` rows, the locks and confirmed team withdrawals, marked `rebuilt`; a step that was never stored, like the time of Ngonlenin's answer, takes the nearest stored time or stays missing.
- **Reading the log.** Staff with `league.view` read it through `leaguePaymentLog.teams` (grouped by team), `.events` ("Semua kejadian") and `.timeline` (one team's events), a page at a time. Status, search, wave, category and "Hanya masalah" pick teams from the team rows, so a grouped page reads one row per team with activity plus the season's teams. What happened, how it was paid and the dates pick events: from the teams' own index ranges when 25 or fewer teams are left, else from the season's range, at most 2,000 events (`scanCap`), and the answer says when it stopped there. An unfiltered "Semua kejadian" page reads only its own events through the index, from whichever end of the log is nearer.

## Tech League submissions

On the Karya form each upload step retries network failures and HTTP 5xx after roughly 1, 2 and 4
seconds (±25%). The file and progress stay visible. A PUT starts from byte zero. Only a 400 or 403
from the bucket renews the signed address, once. API refusals are final. A selection keeps
its request ID through grant retries, including manual retries. A new selection or page reload starts
a new request. After PUT succeeds only the upload ID is needed to check the result.

Once the server secures a private copy, the file can be included in Kumpulkan while it
is still being checked. The captain must still submit the complete form. A pending acknowledgement
shows the server's arrival time, not a receipt. Passing all checks issues a receipt at that time.
Before close the captain can replace a pending form. The latest on-time form that passes wins.
If the replacement fails, the team sees the reason while the earlier form is checked. Its own
arrival time counts. If no new form passes, any previous receipt stands. The captain reopens
the latest form with its links and accepted files, not a copy of the
older receipt. Replace the refused file and explicitly save again. No edits after close.

A registered team hands in its preliminary works on Dashboard Peserta, section Karya (#180, PRD 8.6). What each category hands in is `leagueWorks` in `packages/shared/src/lib/league-submission.ts`, taken from Program & Development's guidebooks: per item a link or a file, the formats, the size limit and whether it is required. The window is `techLeague.submission`: from 21 December 2026 to 6 January 2027, 23.59 WIB. `LEAGUE_SUBMISSIONS_OPEN=true` opens it early on staging only; the deadline still closes it. `LEAGUE_SUBMISSIONS_CLOSES_AT`, an ISO date-time with its offset, moves the close on staging only, to test the deadline: every write passes one check (`writer` in `src/modules/league/writer.ts`) that reads it, and `league.mine` returns the close in force (`submissionsClosesAt`), which the page shows. Production sets neither.

- **One save.** `src/modules/league/submissions.ts`. The captain of a paid team writes; every member reads (`current`). The form holds the pending edits; nothing on the server changes until `save`, which both "Kumpulkan karya" and "Simpan perubahan" call with the whole form: every link, and one confirmed upload per file item. In one transaction, by the time the request arrived, it checks the captain, the payment, the window, the registration documents, each link, that each upload is the team's own file for that item, that every required item is there and that no two items hold the same file, then writes a row in `leagueSubmissionVersions` with a receipt number. While a file is still being checked, the form waits on the team (`handoff`) instead, and the row is written when the checks pass. The swap is whole or not at all, so what is handed in is never incomplete. `save` names the submission the form was opened on (`base`): a save from a form opened on an older one is refused with `CONFLICT` ("Karya timmu diubah dari perangkat lain"), and a retry that holds exactly what is handed in returns that receipt and writes nothing. A team may change its work until the deadline (D12). Every save is kept, with who, when, what and its receipt, for staff only; participants see the latest and, once it has changed, "Terakhir diubah" with the time, never a version number.
- **The old draft table.** `leagueSubmissions` held a draft while items were saved one by one. Nothing writes it now. A row left by a team that never handed in fills that team's first form once (`current.draft`); the table stays in the schema so the data on staging keeps validating, and can be dropped once it is empty.
- **Files.** `src/modules/league/uploads.ts`. Files live in a private Cloudflare R2 bucket. `request` checks the declared type and size against the item, claims a `leagueUploads` row and returns an upload address signed for five minutes for that one key, content type and length; the browser sends the file straight to R2 with `PUT` (`src/lib/upload.ts`). `confirm` then checks the object's size, copies it to a private key the browser can't write to, and queues `leagueUploads.verify`. That job reads the copy once: its first bytes against the format, a poster's pixel size, and its SHA-256, which the server computes itself (`src/modules/league/verification.ts`). A file that fails is marked rejected with the reason, in Indonesian, and deleted. A cron each minute queues checks that got lost and alerts the incident channel about overdue ones. An upload becomes part of the submission only when `save` names it. One that is never confirmed is deleted after an hour; one that is confirmed but never saved stays in the bucket and is never shown as handed in. Keys are `league/verified/<uuid>`, without the team code; files from before the switch keep their old keys.
- **Downloads.** `leagueUploads.download` returns an address signed for five minutes. A team member gets the team's own file; staff get it named `<CODE>_<CATEGORY>_<ITEM>.<ext>`, and each staff download leaves a `leagueFileDownload` line in the access log. Anyone else gets `NOT_FOUND`.
- **Signing.** `packages/shared/src/lib/s3-sign.ts` presigns with AWS Signature Version 4 on WebCrypto, one small file, tested against AWS's published example. The AWS SDK was left out: it is a large dependency, and all this needs from it is one signed address.
- **Limits.** A team may start 40 uploads and hand in 12 times an hour (`submissionLimits`), counted on its own rows.
- **Not configured.** Until `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `LEAGUE_SUBMISSIONS_BUCKET` are all set, `current.uploadsReady` is false: links still save, each file item says uploads are not ready, and nothing throws. The bucket needs a CORS rule that allows `PUT` with the `Content-Type` header from the league's origin.

## Tech League registration documents

Each team member hands in three registration documents on Dashboard Peserta, section Dokumen (#520, PRD 8.2): proof of active study, of following `@gdgoc.ipb`, and of the twibbon post. The kinds, the formats (JPG, PNG or PDF), the 2 MB limit and the window are `leagueDocuments` in `packages/shared/src/lib/league-document.ts`; they are working answers until Program & Development confirm them. The window is `techLeague.registration`, 7 December 2026 to 4 January 2027, 23.59 WIB, on the server's clock. On staging only, `LEAGUE_TEAMS_OPEN=true` opens it early with registration and `LEAGUE_DOCUMENTS_CLOSES_AT` moves its close; production sets neither.

- **Upload.** `src/modules/league/documents.ts` uses the works' bucket and env: `request` signs a five-minute `PUT` for one object, one content type and one size; `confirm` copies the object to a private key and reads it back at once (`readBack` in `src/modules/league/verification.ts`), and keeps it only if its size and first bytes match. Keys are as for the works. The captain uploads for every member, once the team is registered (#857: paid, imported as paid or marked paid by staff): `uploader`, behind `claim`, `confirm`, `remove` and the replace step, refuses any other team with `NOT_REGISTERED`, and `current.registered` lets Dokumen say so. Files stored before payment stay. One `leagueDocuments` row per file holds the key, name, size, type, SHA-256, who uploaded it, and the review state.
- **Who opens a file.** Every member sees every member's status (`leagueDocuments.current`). `download` signs a five-minute `GET` only for the member the document is about, their captain, and reviewers; a reviewer's download is logged (`leagueDocumentDownload`).
- **Review.** Reviewers hold `league.documents.review`: owners, Admin, and Peninjau Dokumen Tech League, never for their own team. `reviewTeams` lists the teams, the longest-waiting documents first, and `decide` sets `accepted`, or `again` with a reason the team reads. A waiting or asked-again document can be replaced, or deleted by the captain with `remove` (#827), until the close; an accepted one is locked until a reviewer asks again. Decisions and role changes are in the access log.
- **"Diterima".** `league.mine` and `leagueStaff.teams` return each team's counts (`documentProgress`, and `countDocuments` over the season for staff) and `accepted`: paid, and every current member's three documents accepted.
- **Before Karya.** "Kumpulkan" refuses until every current member's documents are uploaded, accepted or not (`leagueSubmissions.save`); uploading works does not wait.
- **Deleting.** A replaced file is deleted from the bucket, and so is one the captain deletes (`remove` marks the row `replaced`, which `storedDocuments` leaves out, and schedules `purge`), and so are a member's documents when they leave the team or their account is deleted (`league.removeRow`, then `leagueDocuments.purge`). A failed delete is tried again up to five times. Nothing yet deletes the remaining documents on 30 June 2027, the date `/privasi` gives.

## Tech League withdrawals

Once a team is locked ("Daftar" pressed and its deadline to pay not passed, or paid; `teamLocked` in `packages/shared/src/lib/league-withdrawal.ts`), "Keluar dari tim" and the captain's "Keluarkan" are refused (`league.leave`, `league.removeMember`) and a member leaves only by a withdrawal the committee confirms (#589): their own, or the captain's request to remove them, with a reason (#672, D28). The two kinds, their templates and the statement's rule (one PDF, at most 2 MB) are in the same file. The two withdrawal letters are in Program & Development's view-only berkas folder (`ipb.link/berkas-tech-league`, the `berkasFolder` constant in `packages/shared/src/lib/league-categories.ts`), which both withdrawals link to since 7 December 2026; the team area shows that link under P&D's title for the matching letter before the withdrawal is opened (#656). The category pages' templates (originality statement, cover, proposal, Business Model Canvas, financial model) stay behind their own short links, in the titles and order P&D gave on 7 December.

- **Asking.** `src/modules/league/withdrawals.ts`: a member who is not the captain asks to leave, and the captain asks to withdraw the whole team. `request` signs a five-minute `PUT` into the submissions bucket, and `confirm` reads the PDF back (`readBack`) before the request exists. One waiting request of each kind at a time. `cancel` takes a waiting request back and deletes the statement. `current` gives every member the team's standing; the statement opens only for the one who asked.
- **Deciding.** `staffList` and `decide` (`src/modules/league/decisions.ts`) are for holders of `league.withdrawals.review` (owners and Admin), never on their own team's request. Confirming a member's request calls `removeRow`, as leaving does, so their registration documents are deleted and leave the count. Confirming a team's sets `leagueTeams.withdrawnAt`: the team keeps its record, payment and works, `writer` refuses it, and it is never "Diterima". Refusing needs a reason the one who asked reads. A statement staff open and every decision go to the access log (`leagueWithdrawalDownload`, `leagueWithdrawalDecision`).
- **Money.** Nothing here refunds or changes a payment. Both forms say the fee is not returned, as the guidebooks state.
- **Not built.** Reinstating a withdrawn team, and deleting the statements on the season's date (the same gap as the registration documents).

## Bogor Run replay

The game runs in the browser on the fixed-tick engine in `packages/shared/src/lib/bogor-run/`. Before a signed-in run, `bogorRun.issueRun` returns a server-signed seed token; when the run ends, the client sends `bogorRun.submitRun` its recorded inputs and score. The mutation replays the inputs on the same engine with that seed and saves the score only if the replay matches. How a press is read stays outside the engine: `src/lib/bogor-run/runtime.ts` may hold a jump for a moment until the engine accepts it, or hold a resumed run on its tick while it counts down, but the log only ever contains inputs the engine accepted, on the tick it accepted them, so neither needs an engine version bump. The tokens are signed with a key derived from `BETTER_AUTH_SECRET`; without it the game plays unranked. Tickets are asked for without the session cookie, so a guest gets one too (`src/lib/bogor-run/online.ts`); saves and the board send it, and a save reads the session first.

A paused run is kept in the tab's `sessionStorage` (seed, token, input log and tick) and rebuilt with `resumeRun` after a reload, so it can still end and be saved on its own ticket. The local REKOR counts only runs that ended, the same runs the leaderboard can receive (#223).

## Staging VM and Cloudflare tunnel

Staging runs on Tsukuru, another VM, as the `durin` user: the user unit `gdgoc-web.service` serves a `next start` build on 127.0.0.1:3104 against staging's API, `https://api.gdgocipb.space`, which runs on Evergarden and follows gdgoc-api's `main`. Since #465 it deploys itself from `main` with production's script and timer, set for staging by `deploy/evergarden/staging/deploy.env`: a merge to `main` is built beside the live build and live within a few minutes, with the same health checks and rollback as production ([`deploy/evergarden/README.md`](../deploy/evergarden/README.md)). Until then `~/dev/gdgoc-web-refresh.sh` rebuilt it by hand. Since 24 November 2026 a Cloudflare tunnel publishes it at `www.gdgocipb.space` and the league at `league.gdgocipb.space`, two routes to the same server; `gdgocipb.space` is a zone in the Evergarden Cloudflare account. The build has `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_LEAGUE_URL` set to those two origins, and `DEV_ALLOWED_ORIGINS` lists both hosts for when it runs `next dev` instead. Staging's API matches: `SITE_URL=https://www.gdgocipb.space`, `LEAGUE_URL=https://league.gdgocipb.space` and `AUTH_COOKIE_DOMAIN=gdgocipb.space`, so one login covers both hosts as in production. Google sign-in goes through the development OAuth project, and Discord linking through the same application as production with staging's own callback ([Google authentication](APRESIASI.md#google-authentication), [Discord](DISCORD.md#setup)).

The bare `gdgocipb.space` answers with a 301 to `www.gdgocipb.space`, keeping the path and query: a redirect rule in the zone, on a proxied placeholder record (`AAAA 100::`), so it never reaches the tunnel. Every staging response carries `X-Robots-Tag: noindex, nofollow` from a response header rule in the same zone, so search engines leave staging out. The old host, `gdgoc-ipb.yorhagarden.xyz`, was removed on 25 November 2026: its tunnel route and DNS record are gone (#440).

The VM follows `main`, so it previews the next release; production deploys from `release` only.
