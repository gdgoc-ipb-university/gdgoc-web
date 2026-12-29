# 0026. Frontend-only Elysia releases during the Convex retention window

- Status: Superseded; the window it covers ended when Convex was deleted on 29 December 2026 (#850), and every release is a frontend-only one now
- Date: 2026-12-16
- Links: #887, [ADR 0025](0025-backend-on-elysia-bun-postgres.md), #846

## Context

Production switched from Convex to the Elysia API in gdgoc-api on 16 December 2026 at 01:26 WIB ([ADR 0025](0025-backend-on-elysia-bun-postgres.md)). The cutover runbook kept every web deploy excluded through recovery and the two-week retention window, while the frozen Convex backend and the prebuilt Convex frontend stay ready for a rollback. The normal deploy script could only build a Convex frontend and push Convex functions, so it could not run safely. The first release after the switch (#885) was built and activated by hand.

## Decision

Aldio (Web Tech) allows frontend-only releases on Elysia during the retention window. `deploy/evergarden/deploy.sh` builds them in its Elysia mode (`GDGOC_WEB_BACKEND=elysia`, the default), the way `prepare-cutover.sh` built the Elysia half of the cutover pair, and never pushes Convex functions. Convex pushes, `convex dev` against production and any backend switch stay excluded. Only gdgoc-api's `tools/cutover/web.sh` moves the site between backends.

## Consequences

- A release reaches production through the deploy script again, with its health checks and automatic switch-back, instead of a hand-copied build.
- A release that needs a gdgoc-api change waits until the API has shipped it. The deploy does not check that.
- The deploy refuses to build Convex while `~/.local/state/gdgoc-web/functions` says `frozen`, and refuses any build for a backend other than the live one's.
- Pruning keeps the cutover pair and the build that was live before each deploy. Remove the pair by hand once the window ends and the Convex rollback is retired.
- Before the scripted rollback to Convex, stop and disable the deploy timer, as `web.sh` requires. A rollback from a later Elysia release needs gdgoc-api's `web.sh` to accept that release as the live build.
