# Apresiasi: backend, authentication and release

## Environments

The backend is [gdgoc-api](https://github.com/gdgoc-ipb-university/gdgoc-api): Elysia on Bun with Postgres 17 ([ADR 0025](decisions/0025-backend-on-elysia-bun-postgres.md)). The server side of Apresiasi is its `src/modules/programs/appreciations.ts`; `packages/shared/` paths below are in that repository too.

| Environment | API | Frontend |
| --- | --- | --- |
| Development | Your own, `http://127.0.0.1:3340` by default | `http://127.0.0.1:3104` |
| Staging | `https://api.gdgocipb.space`, following `main` | `https://www.gdgocipb.space`, with the league at `https://league.gdgocipb.space` |
| Production | `https://api.gdgocipb.com`, following `release`, since 16 December 2026 | `https://www.gdgocipb.com` |

For development, run gdgoc-api with a local Postgres as its README says, and set `NEXT_PUBLIC_API_URL` to its origin in `.env.local`. Never point a development frontend at production's API.

Each frontend build takes `NEXT_PUBLIC_API_URL` from the deploy script and `NEXT_PUBLIC_SITE_URL` from `web.env`, which must match the API's `SITE_URL` ([deploys](../deploy/evergarden/README.md)).

Each API has its own `BETTER_AUTH_SECRET` and `SITE_URL`. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set on the API only. On a host they live in `~/credentials/gdgoc-api/runtime.env` (mode 0600) of the account that runs the API, which reads them when it starts: after a change, restart `gdgoc-api.service` and `gdgoc-api-worker.service`. Never commit secrets, include them in command arguments, or use `NEXT_PUBLIC_` for them.

Never change production's `BETTER_AUTH_SECRET`: it signs every session and Bogor Run token and encrypts the stored OAuth tokens, so a new value signs everyone out and makes linked Discord tokens unreadable.

## Google authentication

Sign-in uses two Google Cloud projects, each with its own OAuth web client ([ADR 0015](decisions/0015-separate-google-oauth-project-for-development.md)):

| Project | Status | Used by | Authorized JavaScript origins | Redirects |
| --- | --- | --- | --- | --- |
| GDGoC Web (`gdgoc-web-510006`) | In production | Production only | `https://www.gdgocipb.com` | `https://www.gdgocipb.com/api/auth/callback/google` |
| GDGoC Web Dev (`gdgoc-web-dev`) | Testing | Staging and local development | `https://www.gdgocipb.space`, `http://127.0.0.1:3104` | `https://www.gdgocipb.space/api/auth/callback/google`, `http://127.0.0.1:3104/api/auth/callback/google` |

Production's project has one authorized domain, `gdgocipb.com`, verified in Search Console, and its branding links the home page, `/privasi` and `/ketentuan`. It is going through Google's brand verification, which accepts only HTTPS origins and redirects on verified domains. Never add a staging, tunnel or local URL to it again: a new origin for testing goes on the development project. While that project is in Testing, Google lets only the test users listed on it sign in, so add a tester there before they try staging.

Set each client's ID and secret on the APIs that use it: production's on production's API, the development project's on staging's and on local ones. Until both are set, `auth.configuration` reports `googleEnabled: false` and the sign-in button is disabled.

The normal local URL is `127.0.0.1:3104`; the local API's `SITE_URL` must match it. To use localhost instead, change the development `SITE_URL` and the frontend origin together, and add that origin and its callback to the development project. There are no production previews, and no preview origin is registered for Google login. Staging's old host, `gdgoc-ipb.yorhagarden.xyz`, was removed on 25 November 2026 and is on neither project.

Production auth runs only on `https://www.gdgocipb.com`: Better Auth uses `SITE_URL` as its base URL, and trusts only it and `LEAGUE_URL`. A Cloudflare redirect rule sends `gdgocipb.com` to it, so the apex can't start a sign-in on an untrusted origin. Change `SITE_URL`, `NEXT_PUBLIC_SITE_URL`, the Google client, and these redirects together if the canonical domain ever changes.

Better Auth runs in the API (`src/auth/server.ts`). Next.js forwards `/api/auth/*` to it, so the session cookies are set by the site. The browser then calls the API with those cookies, and the API checks the session on every call. Only `openid`, `profile`, and `email` are requested. No Drive or Instagram account access is requested.

## Drafts and review

- `/dashboard/apresiasi`: private drafts, form preview, submission and status, inside the dashboard (sign-in and onboarding are handled by the dashboard). `/apresiasi` redirects here.
- Autosave waits 800ms after editing, serializes writes, and flushes before preview or submission. Unsynced changes are backed up in localStorage under both the authenticated owner and document ID.
- Server revisions reject competing edits. The editor preserves the local version and offers an explicit choice to copy it or use the account version. It never silently overwrites a newer draft.
- Drafts can be partial. Submission validates the complete form, documentation HTTPS links, a real past announcement date, team details when applicable, and publication consent on the server.
- The announcement date must fall within the current GDGoC IPB University chapter year, 1 July 2026 to 1 July 2027 (both ends inclusive). The date picker is limited to that range, the form and intro say so, and the server rejects anything outside it. The period is `chapterPeriod` in `packages/shared/src/lib/appreciation.ts`; update it when a new chapter year starts in July. Drafts and submissions from before the rule keep their dates, but a draft dated outside the period cannot be submitted until its date is corrected.
- A client-generated ID makes draft creation retry-safe. Submission is also retry-safe. Each account can hold up to ten unsubmitted drafts.
- The story ("Cerita di balik prestasi") and the reviewer's note to the sender are written in the dashboard's rich-text editor (#288, see "Rich-text answers" in `DASHBOARD.md`). The draft's `values` carry `storyDoc`, the story's JSON, beside `story`, its plain-text copy, which the 2,400-character limit counts as the editor does; `appreciations.save` stores the document sanitized and rebuilds `story` from it, so autosave, the local backup and the conflict prompt carry both. The editor starts again from the draft's values only when they come from elsewhere (the local backup or the account's version, `DraftSession`'s `loaded`). The note goes to `reviewNoteDoc` and to `noteDoc` on its `appreciationReviews` row, beside the plain note (1,500 characters). The preview, the receipt, the review queue and the member's cards render both through `RichTextView`; a story or note without a document keeps its plain markup. Older tabs that send plain text clear the document.
- Documentation is provided as up to five links. The app neither uploads nor fetches the referenced documents.
- Submitted records are locked while being reviewed. A reviewer can request a revision with a note, then the owner can edit and resubmit.
- Publication is manual. A reviewer records an existing Instagram `/p/` or `/reel/` URL; no code publishes to Instagram.

`/dashboard/apresiasi/tinjau` (redirected from `/apresiasi/admin`) is open to holders of `appreciations.review`: owners, the verified Google emails in the API's `APPRECIATION_ADMIN_EMAILS` comma-separated allowlist, and active members whose roles carry it: Admin, Peninjau Apresiasi, and the Media & Creative tag role for Core Team and BoD members whose tag staff have confirmed (see `DASHBOARD.md`, Roles). The allowlist defaults to no owners, so until it is set nobody can review or grant review. UI navigation is not the security boundary: every queue read and review mutation independently checks `appreciations.review` (`requirePermission`). Drafts never appear in the review queue, and review changes are recorded in `appreciationReviews`.

The queue has status tabs and, above them, one search by achievement, sender (the submitted name or the account name) or campus, and a level filter. The tab, search and level are in the URL (`?status=`, `?q=`, `?level=`, #685), so a reload or a shared link opens the same view, and back and forward move between them. Matching ignores case, accents and extra spaces. Without a filter the queue pages through `appreciations.queue`; with one, `appreciations.search` checks the 500 most recently updated submissions of the selected status and shows up to 50 matches, and says so when it stopped there. A submission under review shows "Ditangani oleh" with the reviewer who last moved it to *Sedang ditinjau*, so two reviewers do not pick up the same one. "Riwayat tinjauan" on each card loads every past action from `appreciationReviews` (`appreciations.history`), oldest first, with the reviewer's name, note, and post link. The filter matching is `matchesQueueFilter` in `packages/shared/src/lib/appreciation.ts`.

## Release

Production deploys from the `release` branch. Changes merge to `main` by pull request, with `pnpm test`, `pnpm check` and `pnpm build` passing, and wait on staging until the next release: run the **Release** workflow and merge the `main` → `release` pull request with a merge commit (see "Releasing" in `README.md`). Within a minute of the push to `release`, the deploy timer on `aws-dev` has Evergarden build it, then switches the site over. `main` deploys only staging, on Tsukuru. To redeploy without a new commit, run `gdgoc-web-deploy deploy` as `arisu` on `aws-dev`. The server side is released from gdgoc-api, first when a change needs both.

After the deployment is ready, verify `https://www.gdgocipb.com` and the redirect from `gdgocipb.com`, same-origin Google callback, authenticated session, saved draft after a reload, and reviewer access restrictions. Do not use the local fixture or unit tests as evidence that production OAuth works. Keep any live test content explicitly labeled and remove test drafts after checking persistence.

gdgoc-api's `src/modules/programs/appreciations.test.ts` covers sessions, owner/reviewer access, revision conflicts, validation, review transitions and idempotency against Postgres. The Vitest suite here covers autosave races and recovery, and form preview/submit interactions. Browser viewport emulation is separate from physical-device testing.
