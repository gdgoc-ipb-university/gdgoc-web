# 0015. Production signs in through its own Google OAuth project; staging and local development use another

- Status: Accepted
- Date: 2026-11-24
- Links: #433; decided by Aldio (Web Tech)

## Context

Until 24 November 2026 one Google Cloud project, "GDGoC Web", held every sign-in origin: production's `https://www.gdgocipb.com`, the local `http://127.0.0.1:3104`, and staging's tunnel host, `gdgoc-ipb.yorhagarden.xyz`. The project's consent screen is now going through Google's brand verification, so members see the chapter's name and logo when they sign in. Brand verification accepts only HTTPS origins and redirects on domains the project lists as authorized and that are verified in Search Console. The local origin is plain HTTP, and staging's host is on a domain the chapter doesn't own. The same day staging moved to `gdgocipb.space`, a domain of its own, with a league host beside it.

## Decision

Sign-in uses two Google Cloud projects, each with its own OAuth web client:

- **GDGoC Web** (`gdgoc-web-510006`), in production, for production only. Its only origin is `https://www.gdgocipb.com`, its only redirect `https://www.gdgocipb.com/api/auth/callback/google`, and its only authorized domain `gdgocipb.com`, verified in Search Console. Its branding links the home page, `/privasi` and `/ketentuan`.
- **GDGoC Web Dev** (`gdgoc-web-dev`), in Testing, for staging and local development. Its origins are `https://www.gdgocipb.space` and `http://127.0.0.1:3104`, with `/api/auth/callback/google` on each as the redirects.

Each Convex deployment stores the client of the project it belongs to. A staging, tunnel or local URL never goes on the production project.

## Consequences

- Production's consent screen can pass brand verification and stay verified: nothing on it points outside `gdgocipb.com`.
- A new origin for testing, such as another tunnel or `localhost` instead of `127.0.0.1`, goes on the development project, and needs no change to production.
- While the development project is in Testing, only the test users listed on it can sign in to staging or a local build. A tester is added there first.
- Staging's consent screen names the development project, not the chapter's verified brand, so it can't be used to check how production's sign-in looks.
- Discord keeps one application for every deployment ([ADR 0009](0009-discord-linked-never-sign-in.md)); only Google is split.
- Staging's old host, `gdgoc-ipb.yorhagarden.xyz`, is on neither project, so sign-in no longer works there.
