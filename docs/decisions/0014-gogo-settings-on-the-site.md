# 0014. Gogo's community memory, teachers and channel settings are kept on the site, and the bot syncs with them

- Status: Proposed
- Date: 2026-11-23
- Links: #401 (decisions D1 to D5), #402; gdgoc-bot#116, gdgoc-bot#118, gdgoc-bot#119, gdgoc-bot#129; decided by Aldio (Web Tech)

## Context

Gogo, the chapter's Discord bot, is getting a community memory (gdgoc-bot#118): facts it learns from its channels and uses at once, rules and running jokes that trusted members teach it with trigger words (such as "imphnen"), and an Administrator's list of those trusted teachers. It also joins chats on its own (gdgoc-bot#119), so where it reads and how lively it is should be a staff choice per channel, not a line in the bot host's environment. Everything lives in the bot's SQLite file and in `CHAT_CHANNEL_IDS`, and staff can see it only through Discord commands that answer twelve facts at a time.

Aldio asked for a page to manage it, with four features: manage the memory, the trusted teachers, the channel settings, and activity counts. The options were a page served by the bot, a separate admin app, or a page in this site's dashboard. Aldio chose the dashboard, backed by Convex, so it works wherever the site is hosted and uses the sign-in and roles staff already have.

## Decision

- **The site keeps the shared copy.** Convex holds Gogo's community facts and rules, its trusted teachers, its channel settings, daily activity counts, and an audit trail. The bot keeps working from its own local copy and syncs with the site over HTTP actions under `/bot/v1/gogo/`, with a key of its own, `BOT_SYNC_KEY`, separate from the read-only `BOT_READ_KEY`. The contract is [Gogo](../GOGO.md).
- **Versions, not clocks.** Every change on the site takes the next number from one counter, so the bot pulls "everything after version N" and misses nothing. Deletions stay as tombstones for 30 days; a bot further behind gets the whole set again.
- **Both sides write, the site wins a clash.** The bot pushes facts it learned, `/ingatan` changes made in Discord, and teachers an Administrator allowed there. A push names the version it last saw; when staff changed or deleted the fact on the site since, the site's copy wins and the bot takes it. Every fact goes through the same checks on both sides.
- **Who may do what.** Staff (owners and active admins) manage the memory and the channels and see the activity. Only owners allow or remove trusted teachers, the site's counterpart of a server Administrator; admins see the list.
- **Channels.** Once staff save a channel setting, the site's list of channels Gogo reads replaces `CHAT_CHANNEL_IDS`. Until then, and whenever staff reset it, the environment decides, as today.
- **Counts only.** Activity is pushed as each WIB day's totals per channel: answers, chime-ins, reactions, requests, messages left unanswered by a limit, facts learned, and cost. Never message text or who sent it.
- **Members' notes stay in the bot.** The opt-in `/memori` notes ([gdgoc-bot ADR 0012](https://github.com/gdgoc-ipb-university/gdgoc-bot/blob/main/docs/decisions/0012-opt-in-member-notes.md)) are never sent to the site, stored here or shown to staff. The sync API has no field that could carry one.

## Consequences

- Staff manage Gogo from any browser, and every change is logged with who made it. The audit keeps which fact changed, not its text, so a fact a member asked staff to remove is gone from the log too.
- The bot needs a sync loop, an outbox for changes made while the site is down, a site id beside each local fact, a one-time import of the facts and teachers it already has, and channel settings over the environment's list (gdgoc-bot#129). Until it ships, the page shows nothing from Gogo and changes made there wait.
- A fact now lives in two places. `/privasi` says that staff see learned facts, who taught each rule and per-channel counts on the dashboard.
- One counter document serializes every Gogo write on the site. At a few hundred facts and a sync a minute that is nothing, but a busier use would need a sharded counter.
- A second key on the bot's host. Rotating one doesn't touch the other.
