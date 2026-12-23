# 0028. Moderators read and answer Gogo's DMs in the dashboard, after the person was told

- Status: Accepted
- Date: 2026-12-24
- Links: #929, decided by Aldio (Web Tech); the bot's side is gdgoc-bot ADR 0037; amends [0014](0014-gogo-settings-on-the-site.md), which said message text never reaches the site

## Context

Gogo answers every DM since 24 December 2026, and nobody at the chapter could see those conversations. Aldio asked for a chat page in the dashboard where moderators read them and answer as Gogo, polling instead of realtime to save resources.

[ADR 0014](0014-gogo-settings-on-the-site.md) and `/privasi` promised that the site never gets message text. DMs are private, and some members are under 18.

## Decision

- **DMs only, and told first.** The site takes the text of DMs with Gogo and of nothing else. Gogo tells each person once, in the DM, and nothing from before that is sent. `/privasi` changes in the release that brings the page, and the bot's switch goes on after it.
- **A permission of its own**, `gogo.dms`, for owners and Moderator Discord. Admin doesn't get it.
- **Reading is on record.** Opening a conversation is a write that logs it, and reading on needs that day's record. The log is apart from Gogo's other audit trail, because who writes to Gogo is itself private.
- **30 days.** Text goes with the daily purge, earlier with the account or on request.
- **Staff take over by answering.** Gogo's own answers stop there until staff hand back, or 12 hours after their last reply.
- **Polling with a version**, only while the tab is visible. No websockets, although gdgoc-api has them ([ADR 0025](0025-backend-on-elysia-bun-postgres.md)).
- **Not on Convex.** The page calls gdgoc-api through Eden. The tab is missing from a Convex build.

## Consequences

- A reply reaches the person about 10 seconds after it is written, and staff see that it did on their next poll.
- The first DM someone sends isn't in the inbox, because it came before the notice.
- Deleting a request's data now includes DMs, also for people without an account here: a conversation can be deleted from the page.
- Someone without the permission can't answer for a moderator who is away. For up to 12 hours after a staff reply, nobody answers unless staff do.
- `gogo.dms` has to be in the live catalog before a role holds it, because the Peran page doesn't expect a key it doesn't know.
