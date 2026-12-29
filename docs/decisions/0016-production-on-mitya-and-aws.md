# 0016. Production leaves Evergarden: the frontend runs on Mitya, Convex on an AWS VM

- Status: Accepted; superseded by [0025](0025-backend-on-elysia-bun-postgres.md) as to the backend and by [0029](0029-production-on-aws-dev-built-on-evergarden.md) as to the frontend's host
- Date: 2026-11-26
- Links: #447, decided by Aldio (Web Tech); partly supersedes [0010](0010-convex-production-self-hosted.md) and [0013](0013-frontend-on-evergarden-vercel-not-used.md) as to the host

## Context

From 13 November 2026 Evergarden, the maintainer's VM, ran the self-hosted Convex backend ([0010](0010-convex-production-self-hosted.md)), and from 18 November the frontend and its deploy timer too ([0011](0011-frontend-self-hosted-on-evergarden.md), [0013](0013-frontend-on-evergarden-vercel-not-used.md)), with the chapter's Discord bot beside them. The same VM carries development sessions, the CI runners and other projects. It ran short of memory and disk: services were stopped on 22 November to free memory, and its disk stood at 96%. Aldio moved production to hosts of its own to free Evergarden for development work.

## Decision

- **Mitya**, a small VM (4 vCPU, 3.9 GB of memory), runs the frontend as the `arisu` user: `next start` on its loopback, published by the Cloudflare tunnel "Fatir Mitya", deployed from `release` by the same timer and script (`deploy/evergarden/`, which keeps its name). The bot runs there too, from its own repository.
- **`aws-dev`**, an AWS EC2 VM (`t4g.xlarge`, arm64) in `ap-southeast-2`, runs the Convex backend and dashboard under Docker Compose, with the data in SQLite, published by the Cloudflare tunnel "AWS Dev". It also runs the backups, exporting from the backend on its own loopback.
- The deploy on Mitya pushes Convex functions to the backend through `https://convex.gdgocipb.com` with the admin key in `arisu`'s credentials, since the backend is no longer on the same host.

## Consequences

- A functions push goes through Cloudflare to the backend's public URL instead of a loopback port.
- Mitya builds the frontend under the deploy's 3,500 MB cap beside the running site and the bot, on 3.9 GB of memory, so a build can press on the live site.
- Only one host may back up production: Convex allows one export at a time. Mitya's own backup timer collided with `aws-dev`'s and was turned off on 27 November.
- Evergarden keeps the old backend's containers, stopped, as a rollback point, and still runs the CI runners. Mitya reuses the deploy key made on Evergarden, which still holds a copy; Mitya should get a key of its own and the old one should go.
