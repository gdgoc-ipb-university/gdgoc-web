# 0031. Reactions in Gogo's DMs are kept with the message, and read only

- Status: Accepted
- Date: 2026-12-27
- Links: #945, decided by Aldio (Web Tech); builds on [0028](0028-gogo-dms-in-the-dashboard.md)

## Context

A person often answers Gogo with just 👍, and Gogo reacts to messages too. The inbox showed neither. Unlike files and stickers ([0030](0030-gogo-dm-attachments-live-from-discord.md)), reactions can't be read live at a fair cost: that is one request to Discord per message on screen, again with every poll.

## Decision

- **Stored, as little as possible:** the emoji, and whether the person or Gogo gave it. A reaction that is taken back leaves nothing behind.
- **With the message.** They are on its row, so they go with it: deleted in Discord, after 30 days, with the conversation or with the account. The notice, who can read DMs and the 30 days don't change.
- **DMs only.** The bot asks Discord for reactions in DMs and never for those in the server.
- **View only.** Staff can't react from the dashboard. A reaction doesn't move a conversation up, mark it unread or change who answers.
- **No backfill.** Reactions from before the release, or made while the bot is offline, stay unknown.

## Consequences

- `/privasi` names reactions as stored data, in the release that brings them.
- A reaction can reach the site before its message does. It then waits, by message id, for at most two days.
- The bot must not send reactions to a gdgoc-api from before them, which refuses the whole request. The order is API, web, bot, and the reverse on the way back, once the bot's queue is empty.
- What the page shows can be behind Discord after the bot was offline.
