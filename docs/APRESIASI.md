# Apresiasi: backend, authentication and release

## Environments

The Convex Cloud project `lisafronaldio123/gdgoc-ipb-web` holds the development deployments. Production runs on a self-hosted backend ([ADR 0010](decisions/0010-convex-production-self-hosted.md)).

| Environment | Deployment | Frontend |
| --- | --- | --- |
| Development | One personal dev deployment per member | `http://127.0.0.1:3104` |
| Staging | The development deployment `proficient-bandicoot-256`, following `main` | `https://www.gdgocipb.space`, with the league at `https://league.gdgocipb.space` |
| Production | Self-hosted at `https://convex.gdgocipb.com`, since 13 November 2026; before that, Convex Cloud's `adamant-lobster-969` | `https://www.gdgocipb.com` |

Each team member gets their own dev deployment. Run `pnpm exec convex dev`, choose the existing `gdgoc-ipb-web` project, and Convex writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, and `NEXT_PUBLIC_CONVEX_SITE_URL` to `.env.local`. Never put production backend URLs into the development environment. Convex generates the typed API in `convex/_generated`.

Production's frontend is built on Mitya from `~/credentials/gdgoc-web/web.env`, which holds the two Convex URLs and `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com`, matching the production Convex `SITE_URL`. The deploy pushes the backend with `CONVEX_SELF_HOSTED_URL` and the `CONVEX_SELF_HOSTED_ADMIN_KEY` production secret from a separate file (see Deployment in `README.md`).

Each Convex deployment has its own `BETTER_AUTH_SECRET` and `SITE_URL`. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are stored in Convex only. Supply secret values through CLI stdin or the Convex dashboard; never commit them, include them in command arguments, or use `NEXT_PUBLIC_` for secrets. For example:

```sh
openssl rand -base64 32 | pnpm exec convex env --deployment dev set BETTER_AUTH_SECRET
pnpm exec convex env --deployment dev set GOOGLE_CLIENT_SECRET # prompts for the value
```

Those set your development deployment. For production, run the same commands without `--deployment dev`, with the self-hosted variables loaded as the README's [Convex production](../README.md#convex-production) section shows. Never use `--prod`: it names the Convex Cloud deployment that production left on 13 November 2026. Never change production's `BETTER_AUTH_SECRET` either: it signs every session and Bogor Run token and encrypts the stored OAuth tokens, so a new value signs everyone out and makes linked Discord tokens unreadable. Convex environment changes apply immediately without a redeploy.

## Google authentication

Sign-in uses two Google Cloud projects, each with its own OAuth web client ([ADR 0015](decisions/0015-separate-google-oauth-project-for-development.md)):

| Project | Status | Used by | Authorized JavaScript origins | Redirects |
| --- | --- | --- | --- | --- |
| GDGoC Web (`gdgoc-web-510006`) | In production | Production only | `https://www.gdgocipb.com` | `https://www.gdgocipb.com/api/auth/callback/google` |
| GDGoC Web Dev (`gdgoc-web-dev`) | Testing | Staging and local development | `https://www.gdgocipb.space`, `http://127.0.0.1:3104` | `https://www.gdgocipb.space/api/auth/callback/google`, `http://127.0.0.1:3104/api/auth/callback/google` |

Production's project has one authorized domain, `gdgocipb.com`, verified in Search Console, and its branding links the home page, `/privasi` and `/ketentuan`. It is going through Google's brand verification, which accepts only HTTPS origins and redirects on verified domains. Never add a staging, tunnel or local URL to it again: a new origin for testing goes on the development project. While that project is in Testing, Google lets only the test users listed on it sign in, so add a tester there before they try staging.

Store each client's ID and secret on the Convex deployments that use it: production's on the self-hosted backend, the development project's on the development deployment behind staging and on personal dev deployments. Until both are set, the `auth:configuration` query reports `googleEnabled: false` and the sign-in button is disabled.

The normal local URL is `127.0.0.1:3104`; Convex development `SITE_URL` must match it. To use localhost instead, change the development `SITE_URL` and the frontend origin together, and add that origin and its callback to the development project. There are no production previews, and no preview origin is registered for Google login. Staging's old host, `gdgoc-ipb.yorhagarden.xyz`, was removed on 25 November 2026 and is on neither project.

Production auth runs only on `https://www.gdgocipb.com`: Better Auth uses `SITE_URL` as its base URL and only trusted origin. A Cloudflare redirect rule sends `gdgocipb.com` to it, so the apex can't start a sign-in on an untrusted origin. Change `SITE_URL`, `NEXT_PUBLIC_SITE_URL`, the Google client, and these redirects together if the canonical domain ever changes.

Better Auth runs in the Convex component. Next.js proxies `/api/auth/*` to its matching Convex HTTP deployment, preserving same-origin session cookies. The frontend fetches a signed Convex token and waits for Convex verification before reading private data. Only `openid`, `profile`, and `email` are requested. No Drive or Instagram account access is requested.

The React provider uses `ConvexProviderWithAuth` and a small session-aware token hook. This avoids the incompatible `useSession` type exposed by `ConvexBetterAuthProvider` in component version 0.12.5 with Better Auth 1.6.33, without patching dependencies or casting away the auth types.

## Drafts and review

- `/dashboard/apresiasi`: private drafts, form preview, submission and status, inside the dashboard (sign-in and onboarding are handled by the dashboard). `/apresiasi` redirects here.
- Autosave waits 800ms after editing, serializes writes, and flushes before preview or submission. Unsynced changes are backed up in localStorage under both the authenticated owner and document ID.
- Server revisions reject competing edits. The editor preserves the local version and offers an explicit choice to copy it or use the account version. It never silently overwrites a newer draft.
- Drafts can be partial. Submission validates the complete form, documentation HTTPS links, a real past announcement date, team details when applicable, and publication consent on the server.
- The announcement date must fall within the current GDGoC IPB University chapter year, 1 July 2026 to 1 July 2027 (both ends inclusive). The date picker is limited to that range, the form and intro say so, and the server rejects anything outside it. The period is `chapterPeriod` in `src/lib/appreciation.ts`; update it when a new chapter year starts in July. Drafts and submissions from before the rule keep their dates, but a draft dated outside the period cannot be submitted until its date is corrected.
- A client-generated ID makes draft creation retry-safe. Submission is also retry-safe. Each account can hold up to ten unsubmitted drafts.
- The story ("Cerita di balik prestasi") and the reviewer's note to the sender are written in the dashboard's rich-text editor (#288, see "Rich-text answers" in `DASHBOARD.md`). The draft's `values` carry `storyDoc`, the story's JSON, beside `story`, its plain-text copy, which the 2,400-character limit counts as the editor does; `appreciations.save` stores the document sanitized and rebuilds `story` from it, so autosave, the local backup and the conflict prompt carry both. The editor starts again from the draft's values only when they come from elsewhere (the local backup or the account's version, `DraftSession`'s `loaded`). The note goes to `reviewNoteDoc` and to `noteDoc` on its `appreciationReviews` row, beside the plain note (1,500 characters). The preview, the receipt, the review queue and the member's cards render both through `RichTextView`; a story or note without a document keeps its plain markup. Older tabs that send plain text clear the document.
- Documentation is provided as up to five links. The app neither uploads nor fetches the referenced documents.
- Submitted records are locked while being reviewed. A reviewer can request a revision with a note, then the owner can edit and resubmit.
- Publication is manual. A reviewer records an existing Instagram `/p/` or `/reel/` URL; no code publishes to Instagram.

`/dashboard/apresiasi/tinjau` (redirected from `/apresiasi/admin`) is open to holders of `appreciations.review`: owners, the verified Google emails in the Convex `APPRECIATION_ADMIN_EMAILS` comma-separated allowlist, and active members whose roles carry it: Admin, Peninjau Apresiasi, and the Media & Creative tag role for Core Team and BoD members whose tag staff have confirmed (see `DASHBOARD.md`, Roles). The allowlist defaults to no owners, so until it is set nobody can review or grant review. UI navigation is not the security boundary: every queue read and review mutation independently checks `appreciations.review` (`requirePermission`). Drafts never appear in the review queue, and review changes are recorded in `appreciationReviews`.

The queue has status tabs and, above them, one search by achievement, sender (the submitted name or the account name) or campus, and a level filter. The tab, search and level are in the URL (`?status=`, `?q=`, `?level=`, #685), so a reload or a shared link opens the same view, and back and forward move between them. Matching ignores case, accents and extra spaces. Without a filter the queue pages through `appreciations.queue`; with one, `appreciations.search` checks the 500 most recently updated submissions of the selected status and shows up to 50 matches, and says so when it stopped there. A submission under review shows "Ditangani oleh" with the reviewer who last moved it to *Sedang ditinjau*, so two reviewers do not pick up the same one. "Riwayat tinjauan" on each card loads every past action from `appreciationReviews` (`appreciations.history`), oldest first, with the reviewer's name, note, and post link. The filter matching is `matchesQueueFilter` in `src/lib/appreciation.ts`.

## Release

Production deploys from the `release` branch. Changes merge to `main` by pull request, with `pnpm test`, `pnpm check` and `pnpm build` passing, and wait on staging until the next release: run the **Release** workflow and merge the `main` → `release` pull request with a merge commit (see "Releasing" in `README.md`). Within a minute of the push to `release`, the deploy timer on Mitya builds it, pushes the Convex functions when `convex/`, the `src/lib/` code they import, or the lockfile changed, and switches the site over. `main` deploys only staging, the same way, on Tsukuru. To redeploy without a new commit, run `gdgoc-web-deploy deploy` as `arisu` on the VM.

After the deployment is ready, verify `https://www.gdgocipb.com` and the redirect from `gdgocipb.com`, same-origin Google callback, authenticated session, saved draft after a reload, and reviewer access restrictions. Do not use the local fixture or unit tests as evidence that production OAuth works. Keep any live test content explicitly labeled and remove test drafts after checking persistence.

The Vitest suite covers actual Better Auth component sessions in `convex-test`, owner/reviewer access, revision conflicts, validation, review transitions, idempotency, autosave races and recovery, and form preview/submit interactions. Browser viewport emulation is separate from physical-device testing.
