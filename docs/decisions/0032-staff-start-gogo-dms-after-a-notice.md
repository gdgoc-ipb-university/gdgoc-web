# 0032. Staff start a DM as Gogo with one person at a time, after Gogo's notice

- Status: Accepted
- Date: 2026-12-27
- Links: #947, decided by Aldio (Web Tech); extends [0028](0028-gogo-dms-in-the-dashboard.md), where chats began only with the person

## Context

Moderators could answer in Gogo's DMs only after someone wrote first. Aldio asked for a way to write first. Whoever gets such a message has not been told that moderators read the chat, some are under 18, and Discord limits and flags bots that open many DMs.

## Decision

- **The notice goes first**, in wording for this case, once per person whoever writes first. If it can't be sent, the message isn't either.
- **It can't be skipped by release order.** The bot says with each call that it sends the notice. Without that, gdgoc-api refuses a new chat and holds back its messages.
- **Only people in our server**, one at a time. A typed username has to match exactly, asked of Discord's member search, which needs no privileged intent. Never a guess from a display name.
- **No way into the member list.** `gogo.dms` doesn't open it, so the search takes three characters or more and gives at most five members who linked Discord: name, Discord username and Discord ID.
- **Limits:** five new chats a WIB day per moderator and twenty in total, counted from the audit log.
- **A staff reply in every other way:** Gogo's own answers stop for 12 hours, and it is on record, as its own action.

## Consequences

- The site can hold someone's Discord ID, username and display name before they ever wrote to Gogo, for 30 days.
- With DMs closed, the first message shows as failed, and the chat stays in the list until the purge.
- Two moderators who start with the same person at once share one conversation, and only one first message goes out.
- To go back, the web goes first, then the API, then the bot. An older bot with an older API would send a waiting first message without the notice.
