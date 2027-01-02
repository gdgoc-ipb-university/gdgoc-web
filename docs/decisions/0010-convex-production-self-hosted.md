# 0010. Convex production runs self-hosted on Evergarden

- Status: Superseded by [0025](0025-backend-on-elysia-bun-postgres.md): production left Convex on 16 December 2026, and this backend was deleted on 29 December (#850). Before that: the Vercel build and rollback superseded by [0011](0011-frontend-self-hosted-on-evergarden.md), then restored by [0012](0012-frontend-on-vercel-again-evergarden-standby.md), and superseded again by [0013](0013-frontend-on-evergarden-vercel-not-used.md); the host superseded by [0016](0016-production-on-mitya-and-aws.md)
- Date: 2026-11-13
- Links: #278 (decisions D1 to D8), #269, #279, #280, #281, #283; gdgoc-ipb-university/gdgoc-bot#51. [ADR 0006](0006-production-deploys-from-release.md) and [ADR 0008](0008-league-subdomain-one-app-shared-login.md) still hold.

## Context

Production's Convex backend ran on Convex Cloud's free plan, which allows 1,000,000 function calls a month. Member intake in November 2026 passed 709,000 calls in twelve days, most of them sign-in plumbing (#269), and the paid plan was not an option. A trial on Evergarden, the maintainer's VM, showed that the self-hosted backend runs this app unchanged: an export carried Better Auth's tables and keys, and Google sign-in kept the same users. Evergarden is also a shared development VM, and the chapter's Discord bot moved there as well (gdgoc-ipb-university/gdgoc-bot#51).

## Decision

Convex production runs as a self-hosted backend on Evergarden, at `convex.gdgocipb.com` (client API) and `convex-site.gdgocipb.com` (HTTP actions), published only through the Cloudflare tunnel (D1). It belongs to its own Linux user, `arisu`, with its own Docker and reserved CPU, IO and memory, apart from the development sessions (D3, #279). Vercel still builds the frontend from `release` and deploys the backend first, now with `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` instead of a deploy key. An export with file storage goes to Cloudflare R2 every 6 hours until 30 November 2026, then nightly (D6), and Uptime Kuma on another host watches the backend, the backups and the bot (#281). Staging stays on Convex Cloud's development deployment (D8).

## Consequences

- No function-call limit. Calls cost the VM's CPU and memory instead, so #269's fixes still matter.
- We run the database: upgrades, backups, restore drills and disk space are ours. The image is pinned by digest and upgraded on purpose, ahead of any `convex` npm upgrade on `main`.
- One host with no standby. Recovery is a restore from R2 onto another host, and the backup interval bounds how much can be lost.
- Staging can run a newer Convex backend than production, so it can't catch everything an older backend rejects.
- The JWT issuer and the Bot API's base URL are the self-hosted site host. Moving the backend again changes both.
- The Convex CLI reaches production through the self-hosted pair, never `--prod`, which names the retired Convex Cloud deployment.
- Rolling back the frontend means Instant Rollback or promoting a deployment, never Redeploy, which would push an old commit's functions to the backend. Deployments built before the move point at Convex Cloud and are never promoted.
