# Decision log

Each file here records one decision about the site or how it is built: what was decided, why, and what it costs. Decisions are made on issues and epics; a record keeps the reason findable after the issue is closed and its thread is long forgotten.

## When to write one

Write a record when a decision settles something a later change could undo by accident: a URL scheme, which system owns a flow, a repository rule. A choice that only affects one file belongs in a code comment or the pull request instead.

## Format

Copy [`0000-template.md`](0000-template.md) to the next free number with a short kebab-case title, for example `0007-tech-support-requests-in-the-dashboard.md`, and fill in:

- **Status:** Proposed, Accepted, or Superseded by a later record (link it).
- **Date:** the day the decision was made, not the day it was written down.
- **Links:** the issue, decision number, and pull request where it was made or shipped.
- **Context, Decision, Consequences:** a few sentences each.

Records are not edited after they are accepted, except to mark them superseded. A changed decision gets a new record.

## Records

| No. | Decision | Date |
| --- | --- | --- |
| [0001](0001-program-urls-without-a-year.md) | Program pages live at `/program/<slug>`, with no year | 2026-10-13 |
| [0002](0002-catalyst-oprec-on-google-forms.md) | Catalyst oprec runs on Google Forms, not the site | 2026-10-08 |
| [0003](0003-squash-only-merges.md) | `main` accepts squash merges only | 2026-10-04 |
| [0004](0004-no-ai-attribution.md) | No AI identity or attribution in commits, pull requests, code or docs | 2026-10-13 |
| [0005](0005-member-card-for-chapter-gatherings.md) | The member card checks people in at the chapter's own gatherings; public events stay on Bevy | 2026-11-01 |
| [0006](0006-production-deploys-from-release.md) | Production deploys from the `release` branch, not `main` | 2026-11-02 |
| [0007](0007-staff-assign-community-tags.md) | Members register as Member; only staff assign Core Team, BoD and divisions | 2026-11-03 |
| [0008](0008-league-subdomain-one-app-shared-login.md) | Tech League's subdomain is served by this app, routed by host, with one login across both hosts | 2026-11-08 |
| [0009](0009-discord-linked-never-sign-in.md) | Discord is linked to a member's Google account for the server, never used to sign in | 2026-11-12 |
| [0010](0010-convex-production-self-hosted.md) | Convex production runs self-hosted on Evergarden, not on Convex Cloud; the host superseded by [0016](0016-production-on-mitya-and-aws.md) | 2026-11-13 |
| [0011](0011-frontend-self-hosted-on-evergarden.md) | The frontend runs self-hosted on Evergarden, deployed from `release` by a timer, not by Vercel | 2026-11-18 |
| [0012](0012-frontend-on-vercel-again-evergarden-standby.md) | The frontend runs on Vercel again, deployed from `release`, with Evergarden as a standby | 2026-11-22 |
| [0013](0013-frontend-on-evergarden-vercel-not-used.md) | The frontend runs on Evergarden, deployed from `release` by a timer; Vercel is not used; the host superseded by [0016](0016-production-on-mitya-and-aws.md) | 2026-11-22 |
| [0014](0014-gogo-settings-on-the-site.md) | Gogo's community memory, trusted teachers and channel settings are kept on the site, and the bot syncs with them | 2026-11-23 |
| [0015](0015-separate-google-oauth-project-for-development.md) | Production signs in through its own Google OAuth project; staging and local development use another | 2026-11-24 |
| [0016](0016-production-on-mitya-and-aws.md) | Production leaves Evergarden: the frontend runs on Mitya, Convex on an AWS VM | 2026-11-26 |
| [0017](0017-discord-role-ids-in-env.md) | The Discord roles the site manages are named in one Convex variable, `DISCORD_ROLE_IDS` | 2026-11-29 |
| [0018](0018-member-oprec-owners-switch.md) | Member oprec is an owners' switch on Anggota, closed by default, with a Tech League exception | 2026-12-01 |
| [0019](0019-gogo-memory-searched-by-meaning-with-voyage.md) | Gogo's community memory is searched by meaning, with Voyage AI embeddings kept in Convex | 2026-12-04 |
| [0020](0020-league-payments-through-ngonlenin.md) | Tech League registration payments go through Ngonlenin: merchant `gdgocipb` in production, `gdgocipbstaging` on staging; who pays the fees superseded by [0021](0021-participants-pay-the-payment-service-fee.md) | 2026-12-05 |
| [0021](0021-participants-pay-the-payment-service-fee.md) | Participants pay the payment service fee: the league asks Ngonlenin for the total that nets the registration fee | 2026-12-07 |
| [0022](0022-discord-roles-for-league-participants.md) | Discord roles follow Tech League teams for members and participants alike: Verified with Member, Tech League and the category role while in a team | 2026-12-07 |
| [0023](0023-roles-and-permissions-in-the-database.md) | Dashboard roles are kept in the database as sets of permissions from a catalog in code; owners stay env-based superusers | 2026-12-07 |
| [0024](0024-view-as-read-only-and-logged.md) | Staff holding `impersonate.view` view the site as a member, a participant or a role: read-only on the server except opening files, for 15, 30 or 60 minutes, with a logged reason | 2026-12-08 |
| [0025](0025-backend-on-elysia-bun-postgres.md) | The backend moves off Convex to Elysia on Bun with Postgres, in the `gdgoc-api` repository, switched in one rehearsed night once its gate holds | 2026-12-10 |
| [0026](0026-frontend-only-elysia-releases-after-the-switch.md) | After the switch to Elysia, frontend-only releases deploy again during the Convex retention window, built for Elysia and never pushing Convex functions | 2026-12-16 |
| [0028](0028-gogo-dms-in-the-dashboard.md) | Moderators read and answer Gogo's DMs in the dashboard with a permission of their own, after the person was told; text kept 30 days | 2026-12-24 |
| [0029](0029-production-on-aws-dev-built-on-evergarden.md) | Production's frontend and the bot run on aws-dev beside the API; Evergarden builds each release, serves it as the standby and ships it over SSH | 2026-12-27 |
| [0030](0030-gogo-dm-attachments-live-from-discord.md) | Attachments in Gogo's DMs are opened live from Discord for moderators, never copied or stored | 2026-12-26 |
| [0031](0031-gogo-dm-reactions-are-kept.md) | Reactions in Gogo's DMs are kept with their message, by emoji and side, and are view only | 2026-12-27 |
| [0032](0032-staff-start-gogo-dms-after-a-notice.md) | Staff start a DM as Gogo with one person in the server at a time, after a notice the bot can't skip, within daily limits | 2026-12-27 |
