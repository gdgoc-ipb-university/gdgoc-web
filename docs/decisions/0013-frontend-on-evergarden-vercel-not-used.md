# 0013. The frontend runs on Evergarden; Vercel is not used

- Status: Accepted; the host superseded by [0016](0016-production-on-mitya-and-aws.md)
- Date: 2026-11-22
- Links: #383; release #382, which never built on Vercel. Supersedes [ADR 0012](0012-frontend-on-vercel-again-evergarden-standby.md) and puts [ADR 0011](0011-frontend-self-hosted-on-evergarden.md)'s pipeline back in charge. [ADR 0006](0006-production-deploys-from-release.md) and [ADR 0010](0010-convex-production-self-hosted.md) hold as written.

## Context

On 22 November 2026 the frontend went back to Vercel on the Pro plan, with Evergarden's pipeline kept as a standby (ADR 0012). The same day Vercel soft-blocked the team for an unpaid invoice: every page answered 402, and release #382 never built. It was the second time in a week that Vercel took the site down, after the Hobby limit on 18 November (ADR 0011), and both times the cause was the account, not the code. The standby had been kept for that case, and around 23:30 WIB it took over.

## Decision

Production's frontend runs on Evergarden as the `arisu` user, deployed from `release` by `deploy/evergarden/deploy.sh` on a one-minute timer, as ADR 0011 describes. Cloudflare DNS points `www.gdgocipb.com`, `league.gdgocipb.com` and the apex at the tunnel again, proxied, and the tunnel sends them to `next start` on 127.0.0.1:3320. The first deploy was `d1604f8`, release #382.

Vercel is not used. The project `gdgoc-ipb-web` stays, but its Ignored Build Step is `exit 0`, so it builds nothing. `vercel.json` and `.vercelignore` stay in the repository, unused, so a return would need no code change. Returning to Vercel takes a new decision, not a settings change: the steps are kept in `deploy/evergarden/README.md`.

## Consequences

- ADR 0011's consequences hold again: one host runs the site, the backend and the bot, with no standby; builds share the VM with production and the development sessions; a deploy restarts the server for about a second; rollback is `gdgoc-web-deploy rollback`, a link switch with no Convex push.
- One deployer of Convex functions at a time, never both. The Ignored Build Step is the only thing that keeps Vercel from pushing functions on a release, so changing it is a switch of deployer: turn the timer off first.
- Any merge to `release` deploys within a minute or two, whoever merges it; Vercel's team-member rule no longer applies. While the repository is private on GitHub's Free plan and its rulesets are not enforced, a direct push to `release` deploys too.
- Vercel's edge network, Instant Rollback and the `sin1` functions are gone again. Every page is served from the VM, behind Cloudflare's proxy.
- The chapter no longer depends on a Vercel account in good standing. An unpaid or lapsed plan there changes nothing until someone decides to return.
