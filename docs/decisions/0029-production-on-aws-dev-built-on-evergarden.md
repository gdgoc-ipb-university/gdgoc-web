# 0029. Production runs on aws-dev, built on Evergarden

- Status: Accepted
- Date: 2026-12-27
- Links: decided by Aldio (Web Tech); supersedes [0016](0016-production-on-mitya-and-aws.md) as to the frontend's host

## Context

Mitya, which served the frontend and ran the Discord bot, went offline on 26 December 2026 at 01:23 WIB, and the site was down for about nine hours until Evergarden took over. The API and its database already ran on `aws-dev` ([0025](0025-backend-on-elysia-bun-postgres.md)), so the site depended on two hosts. `aws-dev` had about 10 GB of memory available and was about 98% idle.

A `next build` may use 3,500 MB and every core it is given, and on `aws-dev` it would run beside the live database. `aws-dev` is arm64 and Evergarden x86_64.

## Decision

- `aws-dev` serves the frontend, as the `arisu` user, without sudo or Docker access. The bot and its Hermes run there too.
- Evergarden builds each release and serves it as the standby. `aws-dev` fetches the finished `.next` over SSH and installs the packages itself, since only those differ by architecture.
- `aws-dev` starts the connection, with a key that can only ask Evergarden to ship a commit on `release`. Evergarden holds no key to `aws-dev`.
- Staging, CI and development stay off `aws-dev`.

## Consequences

- A build that fails Evergarden's health check never reaches production, and the standby always has the current release.
- While Evergarden is down, releases wait or are built on `aws-dev` by hand. The live site isn't affected.
- Code built on Evergarden runs in production, so access to `arisu` there matters as much as access to production.
- The site, the API and the database now share one host. When it is down, the standby can serve public pages but not sign-in or the dashboard.
