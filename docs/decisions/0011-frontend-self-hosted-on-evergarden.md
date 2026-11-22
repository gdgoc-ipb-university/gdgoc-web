# 0011. The frontend runs self-hosted on Evergarden

- Status: Superseded by [0012](0012-frontend-on-vercel-again-evergarden-standby.md)
- Date: 2026-11-18
- Links: #356; #353 and #354, the auth fix the move needed. Replaces Vercel as the builder in [ADR 0006](0006-production-deploys-from-release.md) and [ADR 0010](0010-convex-production-self-hosted.md); the rest of both still holds.

## Context

The frontend ran on the Vercel project `gdgoc-ipb-web`, on the Hobby plan, which built `release` with `pnpm exec convex deploy --cmd 'pnpm build'`. On 18 November 2026 the account reached the Hobby plan's usage limit, and Vercel blocked it: every page answered 402. A paid plan was not an option, and the chapter had no other host with room for a Node server. Evergarden, the VM that already runs the self-hosted Convex backend and the Discord bot (ADR 0010), did, so the maintainer moved production there by hand the same day. The move needed one code change: behind the Cloudflare tunnel, the auth route received `cf-connecting-ip` and forwarded it to the Convex site host, which Cloudflare refuses from a client that isn't Cloudflare (#353).

## Decision

Production's frontend runs on Evergarden as the `arisu` user, beside the Convex backend: `next start` on the VM's loopback, published as `www.gdgocipb.com`, `league.gdgocipb.com` and the apex through the same Cloudflare tunnel. A user timer checks `release` every minute and deploys a new tip with `deploy/evergarden/deploy.sh`, in Vercel's order: build the commit in its own directory beside the live one, push the Convex functions when `convex/` or the lockfile changed, then switch a `current` link, restart and check both hosts, switching back if the check fails. The newest three builds stay on disk, so a rollback is a link switch and a restart. The build-time environment lives in a file on the VM, not in Vercel. `release` stays the production branch, released as before.

## Consequences

- One host runs the site, the backend and the bot, with no standby. A VM outage takes everything down, and recovery means a new host from the repository and the R2 backups.
- We run the builds. A build shares the VM's CPU and memory with production and the development sessions, so it runs at a lower priority under a 3500M cap, and the site itself under 1536M.
- No edge network beyond Cloudflare: every page is served from the VM, and Cloudflare's proxy is the only cache in front of it. Vercel's per-request functions, image optimisation and analytics are gone with it; the site used only the first two, and `next start` does both. There were no preview deployments to lose.
- A deploy restarts the server, a gap of about a second. Requests in that gap fail rather than queue.
- Rolling back is `gdgoc-web-deploy rollback`, a link switch with no Convex push, so functions stay at the newest push. A frontend that needs older functions takes a revert on `main` and a release. Vercel's Instant Rollback and its deployments are gone.
- A push to `release` is deployed within a minute or two. A failed deploy posts to the incident channel and leaves the live build serving; the timer skips that commit until `release` moves.
- The Vercel project must not build again: once the account is unblocked, a push to `release` would make it push Convex functions to production alongside this pipeline. Its Git connection and its Convex variables are removed, or the project deleted.
