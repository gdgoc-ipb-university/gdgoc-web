# Deploys

The frontend deploys itself on two hosts, with the same script and units, each following its own branch (#465):

| | Production | Staging |
| --- | --- | --- |
| Host and user | aws-dev, `arisu`; built on Evergarden, `arisu`, which serves the same build as the standby | Tsukuru, `durin` |
| Branch | `release` | `main` |
| Published as | `www.gdgocipb.com`, `league.gdgocipb.com` and the apex, by the tunnel "AWS Dev" | `www.gdgocipb.space` and `league.gdgocipb.space`, by the tunnel on Tsukuru |
| Server | `next start` on 127.0.0.1:3320 from `~/gdgoc-web-prod/current` | `next start` on 127.0.0.1:3104 from `~/gdgoc-web-staging/current` |
| Backend | Elysia (gdgoc-api at `https://api.gdgocipb.com`) since 16 December 2026; Convex frozen for the rollback ([Elysia releases](#elysia-releases)) | the script's default, Elysia at `https://api.gdgocipb.space`, unless its `deploy.env` says `GDGOC_WEB_BACKEND=convex` |
| Convex functions go to (Convex builds only) | the self-hosted backend on `aws-dev`, through `https://convex.gdgocipb.com` | the Convex Cloud development deployment `proficient-bandicoot-256` |
| Settings and units | `GDGOC_WEB_BUILD_HOST` only ([Production on aws-dev](#production-on-aws-dev-built-on-evergarden)) and the units in this directory | [`staging/`](staging/) |

Production's frontend runs on aws-dev since 27 December 2026 ([ADR 0029](../../docs/decisions/0029-production-on-aws-dev-built-on-evergarden.md)). Mitya served it from 26 November until it went offline on 26 December ([ADR 0016](../../docs/decisions/0016-production-on-mitya-and-aws.md)); where this file still says Mitya for production, read aws-dev. From 18 November it ran on Evergarden, beside the Convex backend, which gave this directory its name ([ADR 0011](../../docs/decisions/0011-frontend-self-hosted-on-evergarden.md), [ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). Staging has followed `main` on its own since #465; before that someone ran `~/dev/gdgoc-web-refresh.sh` on Tsukuru by hand.

| File | Installed as | Does |
| --- | --- | --- |
| `deploy.sh` | `~/.local/bin/gdgoc-web-deploy` | Fetches the branch, builds for the host's backend, pushes Convex functions when a Convex build needs them, switches, checks, rolls back |
| `gdgoc-web.service` | `~/.config/systemd/user/` | `next start` from `<root>/current` |
| `gdgoc-web-deploy.service` | `~/.config/systemd/user/` | Runs `gdgoc-web-deploy` once |
| `gdgoc-web-deploy.timer` | `~/.config/systemd/user/` | Starts the deploy service every minute |
| `staging/deploy.env` | `~/.config/gdgoc-web/deploy.env` on Tsukuru | Staging's settings |
| `staging/*.service`, `staging/*.timer` | `~/.config/systemd/user/` on Tsukuru | The same three units, with staging's port, root and descriptions |

## Settings

The script reads its settings from `~/.config/gdgoc-web/deploy.env`, one `NAME=value` per line. The file is parsed, not sourced, so it holds no shell; `~/` at the start of a value means the home directory. Any name left out, or the whole file, takes production's value, so Mitya has no file. A variable of the same name in the environment wins over the file, for a trial beside production. The script reads the file itself rather than taking the values from its unit, so a by-hand run on Tsukuru deploys staging too.

| Name | Production (default) | Staging | Sets |
| --- | --- | --- | --- |
| `GDGOC_WEB_BRANCH` | `release` | `main` | The branch the timer follows |
| `GDGOC_WEB_ENVIRONMENT` | `Production` | `Staging` | The GitHub deployment environment, and the first word of each incident message |
| `GDGOC_WEB_HOST_LABEL` | `uname -n` | `Tsukuru` | The host that incident messages and GitHub deployments name |
| `GDGOC_WEB_SITE_HOST`, `GDGOC_WEB_LEAGUE_HOST` | `www.gdgocipb.com`, `league.gdgocipb.com` | `www.gdgocipb.space`, `league.gdgocipb.space` | The hosts the health check asks for |
| `GDGOC_WEB_ROOT` | `~/gdgoc-web-prod` | `~/gdgoc-web-staging` | Where the builds, `current` and the fetched repository live |
| `GDGOC_WEB_PORT`, `GDGOC_WEB_SERVICE` | `3320`, `gdgoc-web.service` | `3104`, the same | The server to restart and check; they must match the installed `gdgoc-web.service` |
| `GDGOC_WEB_ENV` | `~/credentials/gdgoc-web/web.env` | the same | The build environment, linked into each Convex build as `.env.production.local`, the four public origins an Elysia build reads, and `INCIDENT_WEBHOOK_URL` |
| `GDGOC_WEB_ANALYTICS_ENV` | `~/credentials/gdgoc-web/analytics.env` (optional) | leave absent | Elysia reads only `NEXT_PUBLIC_ANALYTICS_WWW_ID` and `NEXT_PUBLIC_ANALYTICS_LEAGUE_ID` at build time. |
| `GDGOC_WEB_BACKEND` | `elysia` | the same | The backend the frontend is built for: `elysia` (gdgoc-api) or `convex`. A deploy refuses when it differs from the live build's, and a Convex deploy refuses while the functions are `frozen` ([Elysia releases](#elysia-releases)) |
| `GDGOC_WEB_API_URL` | `https://api.gdgocipb.com` | `https://api.gdgocipb.space` | gdgoc-api's origin, built into an Elysia build as `NEXT_PUBLIC_API_URL`; by default `api.` and the site host without `www.` |
| `GDGOC_WEB_BUILD_HOST` | `local`; `arisu@<Evergarden's address>` on aws-dev | `local` | Where an Elysia build is made: on this host, or on the one named, which ships it over SSH |
| `GDGOC_WEB_CONVEX_PUSH` | `self-hosted` | `cloud-dev` | `self-hosted`: `convex deploy` with `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`. `cloud-dev`: `convex deploy` with a development deploy key, `CONVEX_DEPLOY_KEY=dev:…`; the script refuses any other kind |
| `GDGOC_WEB_CONVEX_ENV` | `~/credentials/convex/gdgoc-web-prod.env` | `~/credentials/convex/gdgoc-web-staging.env` | The file holding those credentials |
| `GDGOC_WEB_UNITS` | `deploy/evergarden` | `deploy/evergarden/staging` | Where the reinstall warning finds this host's units and `deploy.env` |

Both hosts share everything else: `FUNCTION_PATHS`, the build's 3500M memory cap with no swap, three kept builds besides the cutover pair, the 90-second health check, `~/.local/state/gdgoc-web/` for state, and `~/credentials/gdgoc-web/` for the deploy key and `github.env`. `gdgoc-web-deploy config` prints the settings a host deploys with and whether each credential is in place, without deploying; it names the Convex deployment and never prints a key.

## How a deploy works

Every minute the timer fetches the branch. When its tip differs from the live build, the script:

1. Refuses before building when `GDGOC_WEB_BACKEND` differs from the live build's `.backend` (a build without one is Convex's), or when it is `convex` and `~/.local/state/gdgoc-web/functions` says `frozen`.
2. Unpacks the commit into `<root>/builds/<UTC time>-<commit>/` and writes `.deploy-commit` and `.backend` there. A Convex build links `~/credentials/gdgoc-web/web.env` as `.env.production.local`; an Elysia build has no env file. The live build keeps serving.
3. Runs `pnpm install --frozen-lockfile` and `next build` under a scope capped at 3500M with no swap. The Elysia build takes only `NEXT_PUBLIC_BACKEND=elysia`, `NEXT_PUBLIC_API_URL` (`GDGOC_WEB_API_URL`), the four public origins from `web.env` and optional website IDs from `analytics.env`. Then the build's own `verify-cutover.mjs` checks that the compiled `/api/auth/get-session` forwards to the API.
4. Convex builds only: pushes Convex functions with `convex deploy`, only when `convex/`, `src/lib/` (the shared code the functions import) or `pnpm-lock.yaml` changed since the last push (`~/.local/state/gdgoc-web/functions`; the list is `FUNCTION_PATHS`, and `convex/function-sources.test.ts` fails when a function imports from outside it, #445). Production pushes with the self-hosted pair from `~/credentials/convex/gdgoc-web-prod.env`, staging with the development deploy key from `~/credentials/convex/gdgoc-web-staging.env`. Every push makes each open tab rerun its queries, so a deploy without backend changes skips it.
5. Switches `<root>/current` to the new build, restarts `gdgoc-web.service` (a few seconds), and checks the site host's `/` and `/api/auth/get-session` and the league host's `/` on the server's port. If any fails within 90 seconds, it switches back and restarts the previous build.
6. Keeps the newest three builds by when they were unpacked, the live one, the one live before it and both halves of a cutover pair (`<sha>-convex` and `<sha>-elysia`), and deletes the rest.

This is the order `convex deploy --cmd 'pnpm build'` used on Vercel: build, push functions, go live. A refusal or a failed install, build, probe or push stops before anything changes. A failure posts one line to the incident channel (`INCIDENT_WEBHOOK_URL` in `web.env`), opening with "Production" or "Staging", and the timer skips that commit until the branch moves or someone deploys it by hand. Runs never overlap: the script holds `~/.local/state/gdgoc-web/deploy.lock`.

## Elysia releases

Production switched to Elysia on 16 December 2026 at 01:26 WIB. The same day Aldio (Web Tech) allowed frontend-only releases during the two-week Convex retention window ([ADR 0026](../../docs/decisions/0026-frontend-only-elysia-releases-after-the-switch.md)). Every other exclusion from the cutover still holds: no Convex push, no `convex dev` against production, and no backend switch outside gdgoc-api's `tools/cutover/web.sh`.

- **Install.** Reinstall `deploy.sh` on Mitya (see [Install on Mitya](#install-on-mitya)), then check that `gdgoc-web-deploy config` shows `backend: elysia, API https://api.gdgocipb.com`. An Elysia build has no `.env.production.local`, so `gdgoc-web.service` must keep the dedicated `EnvironmentFile` from the cutover (step 4 below) for its server-only settings. `web.env` still supplies the four public origins and `INCIDENT_WEBHOOK_URL`.
- **Optional visit statistics.** Install the updated script and production unit by hand, preserving the cutover settings, then reload the user manager. In `~/credentials/gdgoc-web/analytics.env` (0600, literal `NAME=value` lines), set the two website IDs above and `ANALYTICS_ORIGIN=https://analytics.gdgocipb.com`. Without all three the feature stays off. Leave `ANALYTICS_ACCESS_CLIENT_ID` and `ANALYTICS_ACCESS_CLIENT_SECRET` unset unless enabling Access; only a complete pair is used. The path override affects the build only: match it in the unit if moved. Rebuild after ID changes; restart the service for runtime changes.
- **Release.** `gdgoc-web-deploy deploy` (or the timer, once it is enabled again) builds `release`'s tip for Elysia, probes it, switches and checks it as above. `~/.local/state/gdgoc-web/functions` stays `frozen`. A release that needs a gdgoc-api change waits until the API has shipped it.
- **Rollback.** `gdgoc-web-deploy rollback` and `forward` only move between finished Elysia builds. They order builds by when they were unpacked, so a rollback can land on the cutover pair's Elysia half, never on its Convex half. The rollback to Convex is `web.sh`'s `convex` action. It needs the timer stopped and disabled, and both halves of the pair kept. From a later release it also needs the matching gdgoc-api change that accepts any Elysia build as live.
- **After the window.** Pruning never deletes the cutover pair. Remove `builds/<sha>-convex` and `builds/<sha>-elysia` by hand once the Convex rollback is retired.
- **Staging.** Tsukuru takes the default, `elysia`, unless its `deploy.env` says `GDGOC_WEB_BACKEND=convex`. If its live build is for the other backend, its deploys refuse and report until the setting matches.

## E20 web pair (#848)

**Preparation only.** Follow gdgoc-api's `tools/migration/CUTOVER.md`. Get separate approvals to prepare, install the pair and activate the Convex baseline. None authorizes a backend push or switch. An ordinary build, even at the same commit, is **not** a baseline: never add labels to it.

### Prepare offline

As the host's deploy user, use a clean checkout of the reviewed web commit. Set `target` to `staging` or `production` and `sha` to its full 40-character lowercase hex SHA. Use the root and branch above. Separately refresh `refs/remotes/origin/<branch>` in `<root>/repo.git` from the trusted origin and verify the remote tip equals `sha`. Freeze branch movement. The helper checks the local tip before and after; it never fetches.

Use default XDG config and state paths, no `GDGOC_WEB_*` overrides. Require `~/.config/gdgoc-web/deploy.env` byte-for-byte identical to [staging/deploy.env](staging/deploy.env) on Tsukuru and absent on Mitya. Check `~/credentials/gdgoc-web/web.env` privately (0600, literal unquoted `NAME=value` lines). Each public name below occurs once except the optional API URL. No other public names, including `NEXT_PUBLIC_BACKEND`.

| Name | Staging | Production |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://www.gdgocipb.space` | `https://www.gdgocipb.com` |
| `NEXT_PUBLIC_LEAGUE_URL` | `https://league.gdgocipb.space` | `https://league.gdgocipb.com` |
| `NEXT_PUBLIC_CONVEX_URL` | `https://proficient-bandicoot-256.convex.cloud` | `https://convex.gdgocipb.com` |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | `https://proficient-bandicoot-256.convex.site` | `https://convex-site.gdgocipb.com` |
| `NEXT_PUBLIC_API_URL` (optional) | `https://api.gdgocipb.space` | `https://api.gdgocipb.com` |

Preload trusted Node 24, pnpm 11.22.0 and the complete frozen offline store separately. **Require full network isolation throughout preparation.** Even public pages can call `memberOprec.status` during Next prerendering; the read fails closed offline. Neither pnpm's offline mode nor the scope below blocks that request. Allow room for two independent installs and enforce this memory and swap cap externally (or equivalent):

```bash
systemd-run --user --scope -p MemoryMax=3500M -p MemorySwapMax=0 \
  env -i HOME="$HOME" PATH="$HOME/.nvm/versions/node/v24.20.0/bin:/usr/bin:/bin" \
  bash deploy/evergarden/prepare-cutover.sh "$target" "$sha"
```

The helper takes `~/.local/state/gdgoc-web/deploy.lock` without waiting. It ignores private assignments, builds clean archives serially with `NEXT_PUBLIC_BACKEND=convex` then `elysia` (API URL only for Elysia), and probes each compiled `/api/auth/get-session` with intercepted fetch and no public environment. Require the Convex site then API origin, not just matching labels. This is not a live health check.

Only success publishes `<root>/cutover-<sha>/` without replacement. Record the target, SHA and both build IDs. On failure or interruption stop and reconcile under lock; never salvage scratch, overwrite an earlier pair or retry online.

### Install and establish the baseline before T0

1. With installation approval, stop and disable **both** deploy timers, drain running deploys and exclude manual deploys, pushes, `convex dev` and pruning. Keep exclusion through recovery and the two-week retention window, except for frontend-only [Elysia releases](#elysia-releases) once production has switched (ADR 0026). Preserve the previous healthy `current` target, its runtime settings and both new builds.
2. Hold the same exclusive `deploy.lock` for the manual install. Verify the web timer is inactive and disabled, the tip unchanged and both directories from this one publication intact. Set plan basenames `OLD=<sha>-convex`, `NEW=<sha>-elysia`. Require each `.deploy-commit` to equal `sha`, `.backend` to match its suffix, nonempty `.next/BUILD_ID` matching the record and no `.deploy-ok`.
3. Require **both** destinations absent, including dangling links. Move each directory unchanged into `<root>/builds/` by same-filesystem no-clobber rename (`RENAME_NOREPLACE`). Verify both moves and recheck the pair. On any collision or partial move stop under exclusion, leave `current` alone and reconcile; never mix runs.
4. **Only with distinct baseline activation approval**, under the same lock recheck exclusion, the pair, previous link and compatible live Convex backend. Supply server-only settings to `gdgoc-web.service` via a dedicated 0600 `EnvironmentFile` outside the builds: `AUTH_FORWARD_KEY` matching the API for Elysia and `INCIDENT_WEBHOOK_URL` for alerts. Reload the user manager after unit changes. Never source or link `web.env`, add dotenv files, pass public overrides or expose secrets in build inputs, arguments or logs.
5. Atomically rename a temporary relative symlink to `builds/OLD` over `<root>/current`. Restart `gdgoc-web.service`; verify active, serving OLD, and HTTP 200 within 90 seconds on loopback at the host's port with the correct Host headers: www `/` and `/api/auth/get-session`, league `/`. Only then create `builds/OLD/.deploy-ok` and record success. Never premark NEW.
6. On baseline failure restore the saved runtime settings and atomically restore the previous link, restart, recheck and stop. Resolve any uncertainty under exclusion. On success release the lock before controller checks. From here only the approved API procedure switches or recovers the pair (`tools/cutover/web.sh`); never use ordinary deploy, rollback or forward for that. A link change cannot undo writes.

## Frontend-only rollback

For the December 7 frontend, **keep the upgraded writable Convex functions, schema and data**. The old schema cannot represent newer access-log entries, including `viewAsStarted`, `viewAsEnded`, `leaguePayBy` and file-view context. Do not push old functions or restore a snapshot.

1. Before handing off either host, set `VIEW_AS_STARTS_PAUSED=true` on Convex. Confirm an authorized new `viewAs:start` is refused with `PAUSED`. Keep starts blocked throughout the rollback, including for tabs still running the newer frontend.
2. December 7 has neither the banner nor **Selesai**. Use **Selesai** on the newer frontend for every active session or let it expire (up to 60 minutes). Wait for scheduled ends. Verify the `viewAs` table is empty, `viewAs:current` is null and `auth:viewer` shows the real actor again in affected sessions. Match starts to ends by view ID in `accessLog` and retain the export. **Stop if any check fails.**
3. Switch only the frontend. Recheck real identities, permissions and the retained audit export. Use the export for new audit types the old UI cannot label. Restore the prior pause setting only after both hosts and affected clients are back on a build with the banner and stop control.

Deploy compatible functions **before** new Convex clients send `summaryOnly` to `cohorts:roster`. Both earlier builds send just the slug and receive active members without email. The pre-pager `flags:board` call (`{}`) returns the top 100 on Convex, not the API's default page. Today's clients send an explicit page and size to both. These legacy wire formats belong only to Convex; the December 7 client never called Elysia.

## E20 Convex barrier

**Not a deploy command.** Follow the API's `tools/migration/CUTOVER.md` gates, including separate preparation approval. Neither a frontend rollback nor `CRONS_PAUSED` installs a write barrier.

From the root of a clean checkout of the reviewed web revision on a credential-free, network-isolated build host with Node 24, the pinned pnpm and a populated offline store, run `node deploy/evergarden/bundles.mjs staging /private/new-cycle` (or `production`). Use a new directory on private encrypted storage. Never transfer the working directory: the CLI writes a throwaway admin key there. Destroy it on interruption. Only after success, review `live.json`, `holding.json`, `preparing.json`, `frozen.json` and bind **all four** SHA-256s, the unique cycle and full revision to the plan. Never reuse a cycle after thaw, a conflicting push or a gap in custody.

The builder archives HEAD and uses Convex 1.46.0's complete deploy2 request, targeting a dead loopback port. It strips the key and compares evaluated schemas, indexes, Better Auth component path and entry points. The private copy wraps Convex's registration module for both app and component; no installed package on the operator's host changes. Preparation removes recurring ticks, not accepted one-offs. It refuses new public and HTTP calls but permits continuations, including an old request's component writes. Frozen refuses even internal mutations and actions. Inspect the module inventory and rehearse the exact hashes on an isolated backend matching each target version. Missing version proof, SDK drift, new components, component scheduling or new upload paths require review before proceeding.

Require the matching gdgoc-api #16 controller and migration tools **before T0**. Protocol 2 is incompatible with old plans, journals, receipts and approvals. Do not upgrade an active cycle. Resolve any legacy receipt under separate change control before installing the schema. Exclude ordinary deploys, `convex dev`, manual/internal calls, imports, dashboard, database and storage writes and other workers except as explicitly authorized in the procedure. Maintain exclusive administrative custody continuously through recovery. A gap, conflicting push, clock jump, unknown limit or mismatch invalidates the run.

Install reviewed live (`writable`) with crons running. Require one complete `cutover:status {}` reply per check, bound to protocol 2, target, revision, cycle, actual mode and pause. Record prior settings. Take T0 **before arm**, with files and components, no current-cycle receipt and empty `cutoverWork`. This is the conversion and rollback baseline until confirmed delta commit, not a snapshot taken after maintenance. Include both deployment-local tables in the native inventory, never PG data. T1 and frozen reverse TARGET must have empty `cutoverWork` and the exact certified `cutoverControl` singleton; preserve TARGET's receipt on reverse.

Approve each action separately. Use synchronized clocks; wait past boundaries if clock resolution or skew would make the controller early. Do not round down the required durations.

1. **Arm** installs holding (`observing`) and calls `cutover:arm {}`. Keep normal writes, uploads, payment, polling, HTTP and crons running for **at least 105 minutes from server `armedAt`**. This covers old untracked [actions](https://docs.convex.dev/production/state/limits) (30 minutes plus system allowance, budget 40) followed by [upload capabilities](https://docs.convex.dev/file-storage/upload-files) (60 minutes plus two for POST, budget 65), including calls begun before the stamp. Check actual deployment overrides; extend the observation period for longer limits. Never count earlier live time.
2. **Hold** only after warm-up. Set `LEAGUE_MAINTENANCE=payment` (or `all`) without start or expiry. `cutover:hold {}` seals new grants at `heldAt` without a push. Ordinary writes continue. Wait until server `storageUntil`, the maximum recorded grant deadline (initially `armedAt`; Convex 65 minutes, R2 PUT five plus three minutes skew). Check actual signing, provider and server skew and extend for any excess. Prove no in-flight transfers independently; signature expiry does not end a PUT. Keep webhook and poll running until every claim, pending attempt and received event clears. Reconcile failures, late payments and unmatched receipts **before** removing either channel.
3. **Prepare** still unpaused. Require `paymentsClear`, `jobsClear` and `workClear`. `jobsClear` checks jobs created in the last six hours, including future view expiries, retries, failures and unfinished actions. Independently rule out older unresolved jobs and failures, including Discord retries queued before the one-hour cap. Missing history or a read error stops the switch. `cutover:begin {}` in observing repeats the checks and closes public ingress and fresh cron ticks atomically at `closedAt`. Only then install preparing, removing recurring ticks. Allow accepted work to finish; never cancel it to meet a window. HTTP including auth, bot, webhook and public writes including file opens and end-view are unavailable from closure.
4. **Certify** in preparing after rechecking the ledger, queue, payments and storage. No fixed extra wait. Require independent evidence of continuous custody, actual bounds, completed transfers, scheduler history (including failures beyond retention), auth, action and provider outcomes. Missing evidence or an ambiguous effect stops the switch. Bind the review to this plan, cycle, all stamps and storage deadline. `cutover:certify {cycle,evidence}` records its SHA-256, not proof of its contents. Compare it independently with approval.
5. **Switch** only with fresh window approval from drained preparing. Pause, recheck, install frozen and require all barriers, pause and drain before export. Measure upload and payment interruptions separately from general closure through verified service restoration. The ten-minute target includes the real switch and recovery gates; a quiet local bundle rehearsal is neither a timing guarantee nor either required staging run.

A committed R2 claim reserves its signature time before hold, even if its response arrives later. A losing claim rolls back with its quota charge. Count every committed grant, even on lost replies. A completed validation denial or HTTP 4xx with no uncertain writes can release its own lease. A missing leave, unknown write outcome or HTTP 5xx blocks closure; confirm actual request and provider outcomes under exclusion, not just the absence of further traffic.
On interruption stop, preserve the journal, fence PG and establish terminal RPC state. Never infer success or repeat an uncertain push or mutation. Check both sides of an interrupted arm, seal, closure or certification against the journal. Abort before freeze only after proving PG unchanged against T0. Restore reviewed live even if arm never stamped; do not require or introduce payment maintenance for an abort before hold. Respect a committed seal even if its acknowledgement was lost. Let admitted calls finish and release their own leases; never clear an orphan by age or bulk deletion. A lost leave requires independent reconciliation and separately approved repair before another T0. Never import into preparation. After switching require verified frozen reverse import before thaw; PG-origin pending payments do not invalidate that original drain. Verify live before resuming crons and reconcile deliveries before separately releasing maintenance.

## By hand

Run these as `arisu` on Mitya or `durin` on Tsukuru (from another account: `sudo -u arisu XDG_RUNTIME_DIR=/run/user/$(id -u arisu) …`).

```bash
gdgoc-web-deploy status             # live build, the branch's tip, functions, holds, kept builds
gdgoc-web-deploy config             # this host's settings and credentials; deploys nothing
gdgoc-web-deploy deploy             # rebuild and deploy the branch's tip, even if it is live
gdgoc-web-deploy deploy 1a2b3c4     # deploy a commit on the branch
gdgoc-web-deploy rollback           # switch to the kept build before the live one
gdgoc-web-deploy forward            # switch to the kept build after the live one
journalctl --user -u gdgoc-web-deploy   # what the timer did
```

`rollback` and `forward` only switch the link and restart, between finished builds of the host's backend: no build, no Convex push, so the functions stay at the newest push. After a rollback, or a deploy of a commit that is not the branch's tip, the timer holds until the branch moves; `forward` or `deploy` to the tip ends the hold. Deploying an older commit with `deploy` pushes its functions if `FUNCTION_PATHS` differ, so prefer `rollback` while the build is kept.

## Returning to Vercel

Vercel is not used, and going back takes a new decision ([ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). On 22 November 2026 production ran on Vercel for a few hours with this pipeline as a standby ([ADR 0012](../../docs/decisions/0012-frontend-on-vercel-again-evergarden-standby.md)); these steps reverse the fallback used that night. Only one deployer may run at a time: Vercel's build and the timer each push Convex functions on a release, and the older build could win.

1. As `arisu`, `systemctl --user disable --now gdgoc-web-deploy.timer`. Leave `gdgoc-web.service` running as a standby.
2. In the Vercel project `gdgoc-ipb-web`, check that the production variables are current (see Deployment in the repository's `README.md`), restore the Ignored Build Step to `if [ "$VERCEL_ENV" = "production" ]; then exit 1; else exit 0; fi`, and deploy `release`'s tip (**Create Deployment** with the `release` branch). On the Pro plan Vercel deploys only commits whose author is a member of the Vercel team, so a release merged by anyone else would not deploy.
3. Once Vercel's deployment is ready, point the DNS records of `www.gdgocipb.com`, `league.gdgocipb.com` and the apex at `cname.vercel-dns.com`, proxied, and take the three hostnames off the tunnel. The apex redirect rule stays.

To fall back here again, set the Ignored Build Step to `exit 0` first, then enable the timer, then move the three hostnames back to the tunnel, each to `http://localhost:3320`.

## Install on Mitya

The repository is private, so the script fetches the branch over SSH with a read-only deploy key. As `arisu`, once per host:

```bash
install -d -m 700 ~/credentials ~/credentials/gdgoc-web
ssh-keygen -t ed25519 -N "" -C "$(uname -n) gdgoc-web read-only" -f ~/credentials/gdgoc-web/deploy-key
cat ~/credentials/gdgoc-web/deploy-key.pub
ssh-keyscan github.com >> ~/.ssh/known_hosts   # skip if github.com is already known; compare with GitHub's published fingerprints
```

Add the public key under **Settings → Deploy keys → Add deploy key** in `gdgoc-ipb-university/gdgoc-web`, titled after the host, like "Mitya production deploy (arisu, read-only)", with **Allow write access** off. Never give it write access: the key sits on a shared host, and a deploy never pushes. Each host should get its own key. Mitya still uses the key made on Evergarden, copied over on 26 November 2026 and titled "Evergarden production deploy (arisu, read-only)" on GitHub, and Evergarden still holds a copy: give Mitya a key of its own, then delete the old one on GitHub and on Evergarden. The script's first run creates `~/gdgoc-web-prod/repo.git` with the SSH remote and points its `core.sshCommand` at the key, so the key must exist before then.

Then, from a checkout of this repository:

```bash
install -D -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
install -m 0644 deploy/evergarden/*.service deploy/evergarden/*.timer ~/.config/systemd/user/
systemctl --user daemon-reload
```

Mitya has no `~/.config/gdgoc-web/deploy.env`; `gdgoc-web-deploy config` should say "(none: production defaults)". Before the first deploy, write the commit whose functions production already runs to `~/.local/state/gdgoc-web/functions`; without it the first deploy pushes them. Then run `gdgoc-web-deploy deploy`, and once it is live, `systemctl --user enable --now gdgoc-web-deploy.timer`. `arisu` needs lingering (`loginctl enable-linger arisu`) so its units run without a login.

A release that changes these files does not install them: the deploy log warns when the live build's copies differ from the installed ones. Install them again with the commands above.

## Production on aws-dev, built on Evergarden

aws-dev also runs the API and its database, so it doesn't build. Its timer follows `release`; for a new commit the script installs the packages for its own architecture, then runs `ssh <GDGOC_WEB_BUILD_HOST> <commit>`. On Evergarden that key can only run `gdgoc-web-deploy ship`, which builds the commit, goes live with it as the standby on 127.0.0.1:3320, checks it, and writes its `.next` to stdout. aws-dev unpacks it, probes the auth route, switches and checks as for any deploy.

- **Evergarden is unreachable or its build fails:** aws-dev keeps the live build and posts to the incident channel. To deploy anyway, build on aws-dev: `GDGOC_WEB_BUILD_HOST=local taskset -c 2,3 nice gdgoc-web-deploy deploy`.
- **aws-dev is down:** point the `www`, `league` and apex DNS records at Evergarden's tunnel, which has the same three routes. Sign-in and the dashboard need the API, which is on aws-dev too.
- **Setup.** On aws-dev: a key of its own at `~/.ssh/web-build`, chosen for that host in `~/.ssh/config`, Evergarden's host key in `~/.ssh/known_hosts`, and `GDGOC_WEB_BUILD_HOST` in `~/.config/gdgoc-web/deploy.env`. On Evergarden: the same `web.env` origins and `analytics.env` website IDs, `GDGOC_WEB_ENVIRONMENT=Standby` in `deploy.env`, the deploy timer off, and one line in `~/.ssh/authorized_keys`:

  ```text
  restrict,from="<aws-dev's public address>",command="PATH=$HOME/.nvm/versions/node/v24.20.0/bin:/usr/local/bin:/usr/bin:/bin $HOME/.local/bin/gdgoc-web-deploy ship" ssh-ed25519 …
  ```

Both hosts install the same `deploy.sh`; reinstall it on both when it changes.

## Staging on Tsukuru

Staging pushes its functions to `proficient-bandicoot-256`, the same development deployment that development on Evergarden pushes branches to with `convex dev`. A staging push replaces a branch's functions there, and a branch pushed from Evergarden replaces staging's until the next push from `main`. The timer pushes only when `FUNCTION_PATHS` changed on `main`, so after testing a branch against the development deployment, put `main`'s functions back: on Tsukuru, `rm ~/.local/state/gdgoc-web/functions && gdgoc-web-deploy deploy`, which rebuilds and pushes.

### Install, replacing the refresh script

Run every step as `durin` on Tsukuru, from a login shell with nvm loaded. The old server keeps serving until the first deploy restarts it from the new build.

1. **Check the host.** Lingering keeps the units running without a login, and the units take Node and pnpm from nvm's Node 24.20.0, as on Mitya. Note what runs staging today, for the rollback.

   ```bash
   loginctl show-user durin -p Linger                      # Linger=yes; otherwise sudo loginctl enable-linger durin
   command -v git jq curl flock systemd-run ssh-keygen     # all six
   ls ~/.nvm/versions/node/v24.20.0/bin/node ~/.nvm/versions/node/v24.20.0/bin/pnpm
   # missing: nvm install 24.20.0 && nvm exec 24.20.0 npm install -g pnpm@11.22.0
   df -h ~                                                 # room for three builds beside the live one
   systemctl --user cat gdgoc-web.service                  # the unit that serves ~/dev/gdgoc-web today, and any drop-ins
   cat ~/dev/gdgoc-web-refresh.sh                          # anything it sets for the build goes in web.env (step 3)
   crontab -l; systemctl --user list-timers --all          # anything that runs the refresh script
   grep nameserver /etc/resolv.conf                        # every one must answer; a dead first one delays each lookup 5 s
   time getent hosts proficient-bandicoot-256.convex.site  # well under a second
   ```

   A nameserver that does not answer makes every new connection to Convex wait 5 s, and a burst of auth requests then answers 500 (#490). On Tsukuru it came from the WireGuard tunnel `wg0`, whose `DNS =` line put an unreachable cluster resolver first; that line is commented out in `/etc/wireguard/wg0.conf` since 4 December 2026, with the original beside it as `wg0.conf.bak-2026-12-04`.

2. **A deploy key of Tsukuru's own.**

   ```bash
   install -d -m 700 ~/.ssh ~/credentials ~/credentials/gdgoc-web ~/credentials/convex
   ssh-keygen -t ed25519 -N "" -C "Tsukuru gdgoc-web staging read-only" -f ~/credentials/gdgoc-web/deploy-key
   cat ~/credentials/gdgoc-web/deploy-key.pub
   ssh-keygen -F github.com >/dev/null || ssh-keyscan github.com >> ~/.ssh/known_hosts   # compare with GitHub's published fingerprints
   ```

   Add the public key to `gdgoc-ipb-university/gdgoc-web` titled "Tsukuru staging deploy (durin, read-only)", with **Allow write access** off: under **Settings → Deploy keys → Add deploy key**, or as a repository admin with `gh api repos/gdgoc-ipb-university/gdgoc-web/keys -f title="Tsukuru staging deploy (durin, read-only)" -f key="<the line cat printed>" -F read_only=true`. Then check that it reads `main`:

   ```bash
   GIT_SSH_COMMAND="ssh -i ~/credentials/gdgoc-web/deploy-key -o IdentitiesOnly=yes" git ls-remote git@github.com:gdgoc-ipb-university/gdgoc-web.git refs/heads/main
   ```

3. **The build environment.** Today's build reads the checkout's `.env.local`; each new build links `~/credentials/gdgoc-web/web.env` instead. Copy its `NEXT_PUBLIC_*` lines, then check the names:

   ```bash
   (umask 077; grep -E '^NEXT_PUBLIC_[A-Z0-9_]+=' ~/dev/gdgoc-web/.env.local > ~/credentials/gdgoc-web/web.env)
   cut -d= -f1 ~/credentials/gdgoc-web/web.env
   ```

   It needs `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.space`, `NEXT_PUBLIC_LEAGUE_URL=https://league.gdgocipb.space`, and `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` for the development deployment (`https://proficient-bandicoot-256.convex.cloud` and `.convex.site`). Add any that are missing, and anything the refresh script sets for the build. For staging failures in the incident channel, append the `INCIDENT_WEBHOOK_URL=` line from production's `web.env` without echoing it; without it, failures are only in the journal.

4. **A development deploy key for Convex.** The checkout's Convex login, which `convex dev --once` used, creates a key that acts on the development deployment only, and saves it without printing it:

   ```bash
   cd ~/dev/gdgoc-web
   (umask 077; pnpm exec convex deployment token create tsukuru-staging-deploy --deployment proficient-bandicoot-256 --save-env ~/credentials/convex/gdgoc-web-staging.env)
   ls -l ~/credentials/convex/gdgoc-web-staging.env                 # -rw-------
   cut -d'|' -f1 ~/credentials/convex/gdgoc-web-staging.env         # CONVEX_DEPLOY_KEY=dev:proficient-bandicoot-256
   ```

   If `convex deployment token` is unknown, the checkout's Convex is older than `main`'s 1.46: `git pull --ff-only && pnpm install` there first. The key can also be made on the development deployment's settings page in the Convex dashboard (**Generate Development Deploy Key**) and saved as `CONVEX_DEPLOY_KEY=…` in that file, mode 0600.

5. **The script, its settings and the units.** From a fresh clone of `main` (with #465), so the old checkout's state doesn't matter. Keep the old unit for the rollback. A drop-in on the old unit would override the new one (for example its `WorkingDirectory`), so remove any that step 1 showed.

   ```bash
   git clone --quiet --depth 1 --branch main -c core.sshCommand="ssh -i $HOME/credentials/gdgoc-web/deploy-key -o IdentitiesOnly=yes" \
     git@github.com:gdgoc-ipb-university/gdgoc-web.git ~/gdgoc-web-install
   cd ~/gdgoc-web-install
   install -D -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
   install -D -m 0644 deploy/evergarden/staging/deploy.env ~/.config/gdgoc-web/deploy.env
   ~/.local/bin/gdgoc-web-deploy config
   cp "$(systemctl --user show -p FragmentPath --value gdgoc-web.service)" ~/gdgoc-web.service.refresh-era
   install -D -m 0644 -t ~/.config/systemd/user/ deploy/evergarden/staging/*.service deploy/evergarden/staging/*.timer
   systemctl --user daemon-reload
   systemctl --user show -p WorkingDirectory -p DropInPaths gdgoc-web.service   # …/gdgoc-web-staging/current, no drop-ins
   cd ~ && rm -rf ~/gdgoc-web-install
   ```

   `config` should show branch `main`, `Staging, as durin on Tsukuru`, root `~/gdgoc-web-staging`, `127.0.0.1:3104`, the `gdgocipb.space` checks, `cloud-dev proficient-bandicoot-256` and a deploy key without "(missing)". Until the first deploy, the new `gdgoc-web.service` points at a `current` that doesn't exist yet, so don't restart it by hand.

6. **The first deploy.** Run it through the unit, so it has the timer's environment. With no `~/.local/state/gdgoc-web/functions` it pushes `main`'s functions to the development deployment, replacing whatever a branch pushed there last. The build takes several minutes while the old server keeps serving; then the restart starts `next start` from the new build.

   ```bash
   systemctl --user start gdgoc-web-deploy.service    # returns when the deploy ends
   journalctl --user -u gdgoc-web-deploy -n 60 --no-pager
   ~/.local/bin/gdgoc-web-deploy status
   readlink -f /proc/$(systemctl --user show -p MainPID --value gdgoc-web.service)/cwd   # …/gdgoc-web-staging/builds/<time>-<commit>
   curl -sI https://www.gdgocipb.space/ | grep -iE '^(HTTP|x-robots-tag)'                 # 200, noindex, nofollow
   curl -sI https://league.gdgocipb.space/ | head -n 1
   ```

   Sign in on `https://www.gdgocipb.space` once as a tester of the development OAuth project.

7. **The timer.** From now on a merge to `main` is live on staging a few minutes later.

   ```bash
   systemctl --user enable --now gdgoc-web-deploy.timer
   systemctl --user is-enabled gdgoc-web.service      # enabled; otherwise systemctl --user enable gdgoc-web.service
   systemctl --user list-timers gdgoc-web-deploy.timer
   ```

8. **Retire the refresh script.** Remove any crontab line or timer from step 1 that runs it, then:

   ```bash
   mv ~/dev/gdgoc-web-refresh.sh ~/dev/gdgoc-web-refresh.sh.retired
   ```

   `~/dev/gdgoc-web` no longer serves anything. Keep it for Convex commands against the development deployment by hand (`convex env`, `convex run`), since its `.env.local` names the deployment. After a week without trouble, delete `~/dev/gdgoc-web-refresh.sh.retired` and `~/gdgoc-web.service.refresh-era`.

A change to `deploy.sh`, `staging/deploy.env` or the staging units reaches Tsukuru with `main`, but is not installed: the deploy log warns when they differ from the installed copies. Install them again from the live build:

```bash
cd ~/gdgoc-web-staging/current
install -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
install -m 0644 deploy/evergarden/staging/deploy.env ~/.config/gdgoc-web/deploy.env
install -m 0644 -t ~/.config/systemd/user/ deploy/evergarden/staging/*.service deploy/evergarden/staging/*.timer
systemctl --user daemon-reload
```

### Rollback

A bad staging deploy rolls back like production's: `gdgoc-web-deploy rollback`, and the timer holds until `main` moves. The functions stay at the newest push.

To go back to the refresh script, undoing the install:

```bash
systemctl --user disable --now gdgoc-web-deploy.timer
rm ~/.config/systemd/user/gdgoc-web-deploy.service ~/.config/systemd/user/gdgoc-web-deploy.timer
install -m 0644 ~/gdgoc-web.service.refresh-era ~/.config/systemd/user/gdgoc-web.service
systemctl --user daemon-reload
mv ~/dev/gdgoc-web-refresh.sh.retired ~/dev/gdgoc-web-refresh.sh
~/dev/gdgoc-web-refresh.sh            # rebuilds the checkout and restarts gdgoc-web.service from it
```

Then put back any crontab line removed in step 8. `~/gdgoc-web-staging`, `~/.config/gdgoc-web/deploy.env` and the two keys can stay; to remove the keys, delete "Tsukuru staging deploy" under the repository's deploy keys and `tsukuru-staging-deploy` under the development deployment's deploy keys in the Convex dashboard.

## GitHub deployments

With a token, each deploy and rollback is recorded as a GitHub deployment on the host's environment, `Production` or `Staging`. Create a fine-grained token with access to this repository only and the **Deployments: Read and write** permission, and save it as `GITHUB_DEPLOY_TOKEN=…` in `~/credentials/gdgoc-web/github.env` (mode 0600). Without the file, deploys are only logged on the host.

## A trial beside production

The `GDGOC_WEB_ROOT`, `GDGOC_WEB_SERVICE`, `GDGOC_WEB_PORT` and `GDGOC_WEB_ENV` variables, with `XDG_STATE_HOME`, point the script at another root, a copy of `gdgoc-web.service` on another port, and a copy of `web.env` whose `INCIDENT_WEBHOOK_URL` goes elsewhere. A trial still pushes Convex functions to production when `FUNCTION_PATHS` differ from its `functions` file, so seed that file first.
