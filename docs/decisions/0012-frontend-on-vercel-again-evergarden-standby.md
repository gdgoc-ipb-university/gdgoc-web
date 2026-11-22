# 0012. The frontend runs on Vercel again, with Evergarden as standby

- Status: Superseded by [0013](0013-frontend-on-evergarden-vercel-not-used.md)
- Date: 2026-11-22
- Links: #377; #374 and #375, which restored `vercel.json`; release #376, the first build back on Vercel. Supersedes [ADR 0011](0011-frontend-self-hosted-on-evergarden.md). [ADR 0006](0006-production-deploys-from-release.md) and [ADR 0010](0010-convex-production-self-hosted.md) hold as written.

## Context

The frontend left Vercel on 18 November 2026 because the Hobby plan's usage limit blocked the account and a paid plan was not an option then (ADR 0011). For four days it ran on Evergarden, the VM that also runs the self-hosted Convex backend and the chapter's Discord bot, built by a timer from `release`. That put the site, the backend and the bot on one host with no standby, and every build shared the VM's CPU and memory with production and the development sessions.

On 22 November 2026 the maintainer subscribed the Vercel team, now named `evergarden-project`, to the Pro plan. The end date is not known yet. With the limit gone, Vercel's edge network and per-request functions came back within reach, and Evergarden could go back to running only the backend and the bot.

## Decision

Vercel builds `release` again, as it did before ADR 0011: the project `gdgoc-ipb-web` runs `pnpm exec convex deploy --cmd 'pnpm build'`, which pushes the Convex functions to the self-hosted backend before `next build`, and `vercel.json` keeps the functions in `sin1`. Cloudflare DNS points `www.gdgocipb.com`, `league.gdgocipb.com` and the apex at `cname.vercel-dns.com`, proxied, and its redirect rule still sends the apex to `www`. The tunnel publishes only `convex.gdgocipb.com` and `convex-site.gdgocipb.com` for this site. The backend stays on Evergarden.

Evergarden's pipeline stays installed as a standby. `gdgoc-web.service` keeps serving its last build on 127.0.0.1:3320 with no public route, and `gdgoc-web-deploy.timer` is disabled, so Vercel is the only deployer. To fall back:

1. Stop Vercel from building `release`: disconnect the project's Git repository, or make its Ignored Build Step skip every branch.
2. As `arisu`, enable the timer (`systemctl --user enable --now gdgoc-web-deploy.timer`). It deploys `release`'s tip if the standby's build is older, and pushes functions only if `convex/` changed since its own last push.
3. Add the three hostnames back to the tunnel, pointing at 127.0.0.1:3320, and point their DNS records back at the tunnel.

Returning to Vercel is the reverse: disable the timer first, reconnect Vercel and deploy `release`'s tip there, then move the DNS records back to Vercel and take the hostnames off the tunnel.

## Consequences

- One deployer of Convex functions at a time, never both. Vercel and the timer would each push functions on a release, and the older build could win. Each switch stops the current deployer before the other starts.
- If Pro lapses, Vercel may stop serving or building the site, as the Hobby block did on 18 November. Falling back is a DNS and tunnel change plus enabling a timer: live within minutes when `release` hasn't moved since the standby's build, and after one build when it has. No code change is needed.
- The standby goes stale while Vercel deploys: it keeps the build it last served, and it is not rebuilt on each release. `web.env` on the VM must keep up with Vercel's production variables, or a fallback build starts without a new one.
- Vercel Pro deploys only commits whose author is a member of the Vercel team. A release pull request's merge commit takes the author who merges it, so a release merged by someone outside the team does not deploy.
- Rollback is Vercel's again: Instant Rollback or promoting an earlier deployment, never Redeploy, which would push that commit's older functions over production's (ADR 0010). `gdgoc-web-deploy rollback` applies only during a fallback.
- Evergarden keeps the backend and the bot, so a VM outage still takes sign-in and every signed-in page down; only the prerendered pages keep serving from Vercel.
