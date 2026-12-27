# 0030. Attachments in Gogo's DMs are opened live from Discord, never copied

- Status: Accepted
- Date: 2026-12-26
- Links: #938, decided by Aldio (Web Tech); builds on [0028](0028-gogo-dms-in-the-dashboard.md), which shows an attachment's name and type only

## Context

People send Gogo screenshots and files, and a moderator who sees only "layar.png" can't help. Discord keeps the files and signs their addresses for about a day, so an address kept in the inbox would soon be dead. Copying the files would put private pictures, some from people under 18, into our storage and backups.

## Decision

- **Live.** When a moderator looks at a message, gdgoc-api reads that message from Discord with Gogo's token and passes on the files' names, types, sizes and fresh addresses. The browser loads the file from Discord.
- **Nothing kept.** No copy, no address in the database, and no name, address or text in the logs.
- **The same door.** The checks are those of reading the conversation: `gogo.dms`, one's own account, and that day's open on record. Who can read DMs, the notice and the 30 days don't change.
- **Only pictures inline:** jpeg, png, webp and gif. Never SVG or HTML, which can carry a script. Only addresses on Discord's own hosts.

## Consequences

- It works for messages that were in the inbox before this, as they have their Discord id.
- What is deleted in Discord is gone here at once, and nothing opens while Discord is down. The page says which it is.
- An address, once given out, works for up to a day for whoever has it, as with every Discord attachment. Links carry no referrer, and the page doesn't store them.
- The moderator's browser talks to Discord's file servers, which see its IP address.
- Opening a file isn't logged apart from opening the conversation.
