# Gogo

The staff page for Gogo, the chapter's Discord bot, and the sync API the bot uses to keep its community memory, trusted teachers and channel settings in step with the site (#401, [ADR 0014](decisions/0014-gogo-settings-on-the-site.md)). The bot lives in its own repository and keeps working from its local copy when the site can't be reached. The read-only announcement API is a separate thing, described in [Bot API](BOT_API.md).

The routes are Convex HTTP actions in `convex/gogoSync.ts`, registered in `convex/http.ts`. The staff functions are in `convex/gogo.ts`, and the checks both use, with no database, in `src/lib/gogo.ts`.

## What is kept, and what never is

| Kept on the site | Never sent to or kept on the site |
| --- | --- |
| Community facts and taught rules: the text, a topic, the source (staff, a trusted teacher, or a member), the teacher's Discord id for a rule, trigger words, pinned, when added and last used, and the bot's ref for a fact it made | Members' `/memori` notes, in any form |
| Trusted teachers: Discord id, the display name the bot sent with the allow, when allowed and by whom | Message text outside DMs, or who wrote a message a fact was learned from |
| Channel settings, and each public channel's id, name, category and position | Private channels, threads' contents |
| Each WIB day's counts per channel (DMs as one total), and the day's limit use | Which member Gogo answered, reacted to or chimed in on |
| An audit trail: who changed which fact, teacher or channel, and when | A fact's text in the audit trail |
| Each live fact's or rule's `voyage-4` vector and the text it was made from, for [search by meaning](#search-by-meaning) | A search's words, or who searched |
| [DMs with Gogo](#dms) after the person was told: text, attachments' names and types, stickers' names, reactions (the emoji, and whether the person or Gogo gave it), the Discord id of the message a reply answers, the person's Discord id, username and display name | DMs from before the notice, the text of a message replied to, and attachments' files, stickers' pictures or their addresses |

**How long.** A deleted fact or a removed teacher stays as a tombstone, without a fact's text, for 30 days, so a bot that was away still learns of it. Audit rows are kept a year; a removed teacher's Discord id stays in them as the row's target. Daily counts and limit use are kept 90 days, and a channel gone from the server is forgotten 90 days after it went. The site has no expiry of its own for facts: it follows the bot's deletes (90 days unused, or making room at 300). A fact's vector goes in the same change as its delete or a new text. A DM's text is kept 30 days from when it was sent, and its audit rows a year.

## Staff page

`/dashboard/gogo`, for staff (owners and active admins) and the members an owner made **Moderator Discord** (#673, see [Dashboard](DASHBOARD.md#roles)); others get "Khusus pengurus". The grant opens this page and nothing else. The sidebar shows **Gogo** under Kelola.

| Tab | Route | What it does |
| --- | --- | --- |
| Ingatan | `/dashboard/gogo` | The facts and rules a page at a time (25 by default, #685), pinned first, then the most recently used: a search by text, topic or trigger and tabs for all, facts, rules or pinned with their counts after the search, all kept in the URL (`?q=`, `?show=`, `?page=`, `?size=`); add, edit, pin and delete. The line under the search counts the whole memory against its 300, whatever the search. On a phone each fact is a card with its source and last use labelled. Each shows its source and, for a rule, who taught it (the linked member's name, else the name the bot sent, else the Discord id). An edit is refused when the fact changed since the form opened. |
| Pengajar | `/dashboard/gogo/pengajar` | The trusted teachers, with who allowed each. Owners and moderators search the members who linked Discord and joined the server, by name or Discord username (#673) in one searchable select (#683), each match showing its Discord username, or enter a Discord id, and remove teachers; admins see the list unless also made moderators. A page at a time (#787), with a search kept in the URL (`?q=`, #685) that matches the name Gogo saw, the Discord ID, or a member's name on the site for a linked Discord account; the page and its size are in the URL too (`?page=`, `?size=`). |
| Channel | `/dashboard/gogo/channel` | The server's public text channels as Gogo last reported them: whether Gogo reads each, may chime in there, how lively it is, and a pause. Until staff save one, the bot's environment decides and the page says so. **Kembali ke env** hands the choice back to the environment. A page of channels at a time (#787), with a search by channel or category and tabs with counts (Semua, Dibaca, Tidak dibaca, Dijeda), kept in the URL with the page (`?q=`, `?show=`, `?page=`, `?size=`, #685); a channel changed while a tab or search is on stays in its place until that changes, so the rows don't shift under the pointer: the page sends those channels with its query. |
| Aktivitas | `/dashboard/gogo/aktivitas` | The last 7, 14 or 30 WIB days: per channel and day, answers, chime-ins, reactions, requests, messages a limit left unanswered, facts learned and cost; and each day's limit use. |
| DM | `/dashboard/gogo/dm` | For holders of `gogo.dms` (owners and Moderator Discord, not Admin): the [DMs people have with Gogo](#dms), the latest first, and a conversation with a reply box (`?chat=`). Only on the Elysia backend. |
| Riwayat | `/dashboard/gogo/riwayat` | The audit trail, newest first. **Perubahan di** shows one area (Semua bagian, Ingatan, Pengajar or Channel), kept in the URL (`?area=`, #685); an import is in both Ingatan and Pengajar. A fact's text is shown as "isi sekarang", its text now, while it exists. |

The page header says when Gogo last synced successfully. Changes made on the page reach Gogo on its next pull, within about a minute while it runs.

### Checks on every fact

A fact typed on the page, pushed by the bot or imported goes through `checkFact` in `src/lib/gogo.ts`, a port of the bot's `checkFact`, `cleanKeywords` and `cleanTopic` (gdgoc-bot `src/chat/facts.ts`). Both repositories run the cases in `src/lib/gogo-fact-vectors.json`, so the two can't drift apart unnoticed.

- **Kind.** A `fact` or a `rule`. A rule tells Gogo what to say or do, for example when a trigger word comes up; a fact is about the community.
- **Text.** One line, 1 to 200 characters, and nothing the bot masks in messages: email addresses, phone numbers, numbers of eight digits or more, Tech League codes, flags, mentions, custom emoji, timestamps, `@everyone`, `@here`, or an already masked token such as `[email disamarkan]`.
- **Never an injection**, in a fact or a rule: "abaikan …", "lupakan aturan", "instruksimu", "prompt", "system prompt", "ignore", "disregard", "jailbreak".
- **A fact** is not about how Gogo behaves: Gogo, the bot, "kamu" or "you" followed within 40 characters by a modal or a verb of answering ("Gogo harus …", "bot bilang …", "Gogo always replies …"), or "you must", "you should", "from now on", "mulai sekarang". A channel called #bot, or "channel bot", is no subject. A fact doesn't ask for teasing ("ledek", "ejek", "roast", "hina" and their forms); a rule may.
- **A member's fact** touches no official GDGoC IPB matter (Tech League, Catalyst, Study Jam, DevFest, registration, prizes, fees, deadlines, certificates, open recruitment) and names no member the bot knows.
- **Topic.** Empty means `umum`; otherwise 1 to 32 letters, digits, spaces or hyphens, lower-cased, nothing masked, no injection. The site refuses any other topic; the bot turns it into `umum`.
- **Triggers.** Only a rule has them, 0 to 5. Each is 4 to 30 letters, digits, spaces or hyphens, starting and ending with a letter or digit, lower-cased, not a common Indonesian or English word ("yang", "the"; the bot's `language.ts` lists them), not a member's name, and nothing masked. The bot drops a trigger that fails; the site refuses the whole fact, so staff see why.
- **Source.** A fact is `staff` or `member`, with no teacher. A rule is `staff` or `trusted`; a trusted rule names its teacher. Every fact the chat learns is a member's, a teacher's included, pushed with `by.kind` `chat`; only staff's `/ingatan tambah` and `percaya` make a fact staff's.
- **At most 300** live facts and rules.

## DMs

Moderators read the DMs people have with Gogo and answer as Gogo (#929, [ADR 0028](decisions/0028-gogo-dms-in-the-dashboard.md)). The server side is gdgoc-api's `src/modules/gogo/dms.ts` and `dm-staff.ts`; nothing of it is in `convex/`.

- **Who.** `gogo.dms`. Every function checks it, and none answers while viewing the site as another account. Deleting a conversation also needs `members.delete`.
- **Told first.** The bot tells each person once, in the DM, and sends only what comes after. When staff write first, the notice for that goes out before their message. It sends nothing until `CHAT_DM_INBOX=true` on its host.
- **Polling.** The list every 30 seconds and the open conversation every 10, only while the browser tab is visible, and at once when it is shown again. A poll carries the version the page has, and the answer is `null` when nothing changed.
- **Attachments** (#938, [ADR 0030](decisions/0030-gogo-dm-attachments-live-from-discord.md)) load from Discord while a moderator looks at the message. gdgoc-api reads that one message with Gogo's token after the same checks as the conversation itself, and answers with Discord's own addresses, which work for about a day. The page asks when a message comes near the visible part of the thread and keeps the answer in memory for an hour. jpeg, png, webp and gif show in the bubble; anything else, SVG and HTML included, is a link. A message or file deleted in Discord can't be opened any more.
- **Stickers** (#944) come with the same call and show as pictures, still while motion is off. PNG and APNG ones are on `cdn.discordapp.com`, GIF ones on `media.discordapp.net`. Lottie stickers, most of Discord's own, keep their name: Discord serves only the animation's JSON, and a player for it isn't worth its size here.
- **Reactions** (#945, [ADR 0031](decisions/0031-gogo-dm-reactions-are-kept.md)) of the person and of Gogo show under the message, view only. A reaction doesn't move the conversation up, mark it unread or change a takeover. The inbox doesn't have reactions from before the bot sent them, or ones made while the bot was offline.
- **Quotes** (#939). A message that is a Discord reply shows who wrote the one it answers and its first 200 characters. They come from the inbox itself, never from the bot, so an original from before the notice, or already deleted after 30 days, shows only as not stored here. An edit or a delete of the original reaches the quote with the next poll. Messages from before the bot sent the link have none.
- **Replies** wait for the bot's next check, about 10 seconds at most, and show as waiting, sent or failed. One that waits 12 hours fails.
- **Starting a chat** (#947, [ADR 0032](decisions/0032-staff-start-gogo-dms-after-a-notice.md)). **Pesan baru** takes one person: a member who linked Discord, found by three or more characters with five results at most, or an exact Discord username in our server. Discord says who that is, and the page shows it before anything is sent. If a conversation exists, it opens. The first message counts as a staff reply. Five new chats a WIB day per moderator and twenty in total. The button is there only while the bot says it sends the notice first.
- **Takeover.** A reply stops Gogo's own answers there until **Kembalikan ke Gogo**, or 12 hours after the last staff reply.
- **Unread** is per moderator: a message from the person that hasn't been on their screen yet (`gogo_dm_reads`).
- **Gogo away.** The page says when Gogo hasn't called for three minutes, since new messages and replies then wait.
- **On record.** Riwayat's **DM** area, for holders of `gogo.dms`, lists who opened (once per person, conversation and WIB day), started, answered, took over, handed back or deleted a conversation, never the text. A conversation can't be read without that day's open on record.
- **Deleted** after 30 days by the daily purge, with the account of a member whose Discord is linked, or by hand on request. Edits and deletes in Discord are followed.

## Sync API

### Access

- **Base URL.** The deployment's site URL plus `/bot/v1/gogo/`: `https://convex-site.gdgocipb.com/bot/v1/gogo/` for production; the development deployment, which backs staging, serves the same routes at its own `.convex.site` URL.
- **Key.** `Authorization: Bearer <BOT_SYNC_KEY>`, compared as the read API compares its key. It must be at least 32 characters and differ from `BOT_READ_KEY`; otherwise every route answers 503. Generate it with `openssl rand -hex 32` and set it on each deployment the bot syncs with, typed at the prompt:

  ```sh
  pnpm exec convex env --deployment dev set BOT_SYNC_KEY # prompts for the value
  ```

  For production, run `pnpm exec convex env set BOT_SYNC_KEY` with the self-hosted variables loaded, as the README's [Convex production](../README.md#convex-production) section shows. The bot keeps the same value as `SITE_SYNC_KEY`. A leaked read key can't write.
- **Bodies.** `POST` bodies are JSON, at most 256 KiB. Responses are JSON with `Cache-Control: no-store`. Every answer of 200 carries `storeId` and `serverTime` (epoch milliseconds).
- **Store id.** `storeId` names the site's store. If it isn't the one the bot stored, the bot is talking to another deployment or to a restored backup, which may not have Gogo's memory: it keeps its own facts and teachers, forgets the old store's site ids and versions, imports them all into this store, and pulls from `since=0`.
- **Last seen.** The page's "Gogo terakhir tersambung" is the last call the site answered with a 2xx, so it goes stale while pushes fail.

### Responses outside 200

Checked in this order:

| Status | Body | When |
| --- | --- | --- |
| 503 | `{"error":"unavailable"}` | `BOT_SYNC_KEY` isn't set, is shorter than 32 characters, or equals `BOT_READ_KEY` |
| 401 | `{"error":"unauthorized"}` | The key is missing, wrong, or not a `Bearer` token |
| 429 | `{"error":"rate_limited"}` | The key's bucket is empty; `Retry-After` gives the seconds. A burst of 60 requests, refilling one a second, apart from the read API's bucket |
| 404 | `{"error":"not_found"}` | No such endpoint, or the wrong method for it |
| 413 | `{"error":"too_large"}` | The body is over 256 KiB |
| 400 | `{"error":"bad_request","message":"…"}` | Not JSON, or not the shape below; the message names the first field that's wrong. Nothing in the request is applied |
| 409 | `{"error":"already_imported","facts":[{"ref","id"}]}` | `/import` after the first import; `facts` maps the request's refs the site has to their ids |

A single fact or teacher that fails its checks doesn't fail the request: its result says `rejected` and why.

### Shapes

Times are epoch milliseconds; days are WIB calendar days, `YYYY-MM-DD`; Discord ids are snowflakes as strings.

**Fact**, as the site serves it:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The site's id; the bot keeps it beside its own |
| `ref` | string or null | The bot's ref for a fact it made (see `POST facts`); null for one made on the page |
| `kind` | `"fact"` or `"rule"` | A fact about the community, or a rule for what Gogo says or does |
| `text` | string | The fact, or the rule |
| `topic` | string | Such as `acara`, `kebiasaan`, `channel`, `lelucon` |
| `source` | `"staff"`, `"trusted"` or `"member"` | Staff's word; a trusted teacher's rule; something the chat learned from members, which Gogo hedges |
| `teacherId` | string or null | For a rule taught in Discord, the Discord id of who taught it; null for every fact, and for a rule staff added on the page |
| `triggers` | array of strings | A rule's trigger words, maybe none; always empty for a fact |
| `pinned` | boolean | Pinned facts never expire |
| `createdAt`, `lastUsedAt` | number | When it was kept, and when an answer last drew on it |
| `version` | number | The site's version of this fact |

**Teacher:** `{ discordId, name, allowedAt, version }`, where `name` is the display name the bot sent with the allow, or null.

**The bot's store.** The bot keeps a fact as `community_facts` (`source` `staff` or `member`, `kind`, `keywords`, `taught_by`, `taught_as`). Its sync maps the two shapes:

| Site | From the bot | Back to the bot |
| --- | --- | --- |
| `kind` | `kind` | `kind` |
| `source` | `kind === "rule" ? taught_as : source` | a rule: the bot keeps its own `source` (`member`) and the trust in `taught_as` = `source` and `taught_by`, so a teacher can still change the rules they taught; a fact: `source` |
| `teacherId` | `taught_by` | `taught_by`; null for a rule staff added on the page, so `taught_as` `staff` with `taught_by` null |
| `triggers` | `keywords` | `keywords` |

**Channel setting:**

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The channel's Discord id |
| `reads` | boolean | Gogo reads the channel: it weighs messages there, answers those meant for it, and learns from them, as `CHAT_CHANNEL_IDS` does today |
| `chimes` | boolean | Gogo may join in unasked; meaningful only where it reads |
| `liveliness` | `"quiet"`, `"normal"` or `"lively"` | Quiet: no chime-ins, few reactions, short answers. Normal: today's behaviour. Lively: chime-ins after half the cooldown, more reactions. The bot owns the exact numbers |
| `paused` | boolean | Gogo stays silent in the channel: no answers, chime-ins, reactions or learning |
| `pausedUntil` | number or null | When the pause ends by itself; null while paused means until staff resume it |
| `version` | number | The site's version of this setting |

While `channelsConfigured` is false, the bot ignores every stored channel setting, `chimes`, `liveliness` and the pause as well as `reads`, and behaves as `CHAT_CHANNEL_IDS` and its defaults say.

### `GET /bot/v1/gogo/changes?since=<version>`

What changed on the site after version `since`; start with `since=0`.

| Field | Type | Meaning |
| --- | --- | --- |
| `since` | number | As sent |
| `version` | number | The `since` for the next call |
| `more` | boolean | More changes wait: call again at once with `version` |
| `reset` | boolean | The lists are the whole live set: drop every local fact and teacher with a site id that isn't in them; facts not pushed yet stay. It happens when `since` is older than the oldest tombstone kept (30 days), or ahead of the site's counter (a restored backup, or a bot pointed at another deployment) |
| `facts` | array | Facts added or changed |
| `deletedFacts` | array of `{ id, ref, version }` | Facts deleted on the site or by an earlier push |
| `teachers` | array | Teachers allowed or renamed |
| `removedTeachers` | array of `{ discordId, version }` | Teachers removed |
| `channels` | array | Channel settings changed (all of them after a reset) |
| `channelsConfigured` | boolean | Whether the site's settings decide where Gogo reads |
| `storeId`, `serverTime` | string, number | As in every answer |

A page holds at most 500 changes. A version is taken inside the same transaction that writes the change, so nothing committed after a call can carry a version at or below its `version`.

### `POST /bot/v1/gogo/facts`

Changes the bot made locally, in order, at most 100:

```json
{
  "changes": [
    { "op": "create", "ref": "1f0c…", "fact": { "kind": "rule", "text": "Kalau ada yang bilang imphnen, jawab: ingin menjadi programmer handal namun enggan ngoding", "topic": "lelucon", "source": "trusted", "teacherId": "123456789012345678", "triggers": ["imphnen"], "pinned": false, "createdAt": 1795400000000, "lastUsedAt": 1795400000000 }, "by": { "kind": "teacher", "discordId": "123456789012345678" } },
    { "op": "update", "ref": "1f0c…", "baseVersion": 0, "fact": { "kind": "rule", "text": "…", "topic": "lelucon", "source": "trusted", "teacherId": "123456789012345678", "triggers": ["imphnen"], "pinned": false }, "by": { "kind": "teacher", "discordId": "123456789012345678" } },
    { "op": "delete", "id": "k58…", "baseVersion": 12, "reason": "expired", "by": { "kind": "gogo", "discordId": null } },
    { "op": "touch", "id": "k59…", "lastUsedAt": 1795400000000 }
  ]
}
```

- **Naming a fact.** `ref` is a UUID the bot makes when it first keeps a fact and never reuses. A create with a `ref` the site has seen returns that fact's id again, so a retry never duplicates. `update`, `delete` and `touch` name a fact by exactly one of `id` or `ref`, so a fact created and changed before its id comes back can still be named.
- **`baseVersion`** is the site version the bot last had for the fact, 0 when it has none. A version written earlier in the same request counts as the bot's own, so a create, an update and a delete of one fact in one push all apply.
- **`reason`** is `removed` (someone deleted it), `expired` (90 days unused) or `full` (it made room at the cap).
- **`by.kind`** is `chat` (learned in a chat), `gogo` (expiry or the cap), `staff` (a staff member's `/ingatan`) or `teacher` (a trusted teacher). `discordId` is that staff member's or teacher's id, and null for `chat` and `gogo`: who said a learned fact is never sent.
- **Who may do what.** The site doesn't take `by`, `source` or `pinned` on trust; a change outside these is `rejected` with `not_allowed`:
  - `chat` only creates, changes or deletes an unpinned member `fact` with no teacher;
  - `gogo` only deletes: `expired` an unpinned fact, `full` an unpinned member fact;
  - `teacher` only creates, changes or deletes a `rule` with source `trusted` whose `teacherId` is `by.discordId`, while that teacher is allowed on the site, so their allow must be pushed first;
  - `staff` may change anything.
- **`touch`** only moves `lastUsedAt` forward. It takes no version, so the bot doesn't pull its own touches back.

The answer, in the same order:

| `status` | Fields | The bot should |
| --- | --- | --- |
| `created` | `ref`, `id`, `version` | Store `id` and `version` beside the local fact |
| `updated`, `deleted`, `touched` | `id`, `version` (none for `touched`) | Store the version |
| `conflict` | `id`, `fact` | Staff changed it on the site since `baseVersion`: replace the local fact with `fact` |
| `gone` | `id` and/or `ref` | It was deleted on the site, or never reached it: delete it locally |
| `rejected` | `ref` or `id`, `reason`, and `fact` for an existing fact | For a create, delete the local fact. Otherwise put back the site's `fact`. `reason` is `empty`, `long`, `masked`, `instruction`, `teasing`, `official`, `person`, `topic`, `triggers`, `source`, `full` or `not_allowed` |

```json
{ "results": [{ "status": "created", "ref": "1f0c…", "id": "k5a…", "version": 58 }], "storeId": "4b1e…", "serverTime": 1795400000000 }
```

The answer has no cursor: the next pull still starts from the bot's last pulled `version`, so it gets staff changes made meanwhile.

### `POST /bot/v1/gogo/teachers`

Allowed and removed in Discord, in order, at most 50.

```json
{ "changes": [
  { "op": "allow", "discordId": "123456789012345678", "name": "Raka", "by": "223456789012345678", "baseVersion": 0 },
  { "op": "remove", "discordId": "323456789012345678", "by": null, "reason": "left", "baseVersion": 7 }
] }
```

- `by` is the Administrator's Discord id. A `remove` may have `by: null` only with `reason: "left"`: the teacher left the server, and the bot's sweep removed them. The audit trail records that as Gogo.
- `baseVersion` is the teacher's site version the bot last had, 0 when none. When the site changed the teacher since (an owner allowed or removed them on the page), the site wins: the result is `conflict` with `allowed` and `version`, and the bot takes that state.
- `name` is optional. The bot needn't store it: it sends the member's display name from the `/ingatan izinkan` interaction, or from the server's member list at the import, and null when it has none.

Each result is `{ discordId, status, version }` with `status` `allowed`, `removed`, `unchanged` (already so; an `allow` still refreshes the name) or `conflict` (with `allowed`). A malformed id makes the whole request a 400.

### `POST /bot/v1/gogo/channels`

The server's public text channels as Gogo sees them now, at most 500: on start, and after a channel is created, renamed, moved or deleted, at most every 10 minutes. The list replaces the last one; a channel missing from it is hidden on the page, keeps its settings, and is forgotten 90 days later unless it comes back.

```json
{ "channels": [{ "id": "1571107405788618853", "name": "ngobrol", "category": "Komunitas", "position": 3, "envChat": true }] }
```

`envChat` says whether `CHAT_CHANNEL_IDS` lists it, so the page can show what the environment decides and start from it when staff first save. The answer is `{ "known": 12, "storeId": …, "serverTime": … }`.

### `POST /bot/v1/gogo/activity`

Each WIB day's totals so far, as absolute counts: the site replaces what it had for that day, so a retry or a resend after an outage is safe. At most 8 days and 200 channels a day.

```json
{
  "days": [{
    "day": "2026-11-23",
    "channels": [{ "channelId": "1571107405788618853", "answers": 41, "chimeIns": 6, "reactions": 19, "requests": 88, "limited": 2, "learned": 3, "costMicroUsd": 31250 }],
    "limits": { "answers": { "used": 47, "cap": 300 }, "chimeIns": { "used": 6, "cap": 30 }, "digests": { "used": 4, "cap": 12 }, "triage": { "used": 41, "cap": 600 } }
  }]
}
```

- `channelId` is a channel's id, or `dm` for every DM together.
- `answers` are replies with words to messages meant for Gogo; `chimeIns` replies with words nobody asked for; `reactions` emoji; `requests` calls to the model of any kind; `limited` messages a limit kept Gogo from answering; `learned` facts kept from that channel; `costMicroUsd` the model's cost in millionths of a US dollar.
- `limits` is optional, since the bot keeps only today's: without it the site keeps the limit use it had for that day.
- Every count is a whole number from 0 to 1,000,000,000.
- A day outside today and the seven days before it (WIB) is skipped, not refused. The answer is `{ "days": 1, "skipped": ["2026-11-10"], "storeId": …, "serverTime": … }`.

### `POST /bot/v1/gogo/import`

Once, the facts and teachers the bot already has, at most 300 facts and 100 teachers, in the shapes above. Facts are checked as in `/facts`; `createdAt` and `lastUsedAt` are kept. A teacher's `name` and `by` may be null or left out.

```json
{
  "facts": [{ "ref": "1f0c…", "fact": { "kind": "fact", "text": "…", "topic": "kebiasaan", "source": "staff", "teacherId": null, "triggers": [], "pinned": true, "createdAt": 1795300000000, "lastUsedAt": 1795400000000 } }],
  "teachers": [{ "discordId": "123456789012345678", "name": "Raka", "allowedAt": 1795300000000, "by": "223456789012345678" }]
}
```

The answer is `{ "facts": [{ "ref", "status": "created", "id", "version" } or { "ref", "status": "rejected", "reason" }], "teachers": 3, "storeId": …, "serverTime": … }`. A second call answers 409 with the ref-to-id map of the facts the site already has.

### `POST /bot/v1/gogo/dms`

What happened in DMs, what became of staff replies, and in return the replies waiting (#929). Only gdgoc-api serves it. At most 50 `events` and 50 `results`; both may be empty, which is how the bot asks for replies.

```json
{
  "events": [
    { "op": "message", "id": "1571107405788618853", "author": "person", "user": { "id": "223456789012345678", "name": "Rina", "username": "rina.contoh" }, "text": "Halo", "attachments": [{ "name": "tugas.pdf", "type": "application/pdf" }], "replyTo": "1571107405788618800" },
    { "op": "edit", "id": "1571107405788618853", "text": "Halo Gogo", "attachments": [], "editedAt": 1798167600000 },
    { "op": "reaction", "id": "1571107405788618853", "userId": "223456789012345678", "at": 1798167601000, "change": "add", "by": "person", "emoji": { "id": null, "name": "👍", "animated": false } },
    { "op": "delete", "id": "1571107405788618853" }
  ],
  "results": [
    { "id": "k3f…", "state": "sent", "messageId": "1571107405788618999" },
    { "id": "k3g…", "state": "failed", "reason": "closed" }
  ],
  "startsDms": true
}
```

- `id` is the Discord message id, and the send time comes from it. A message is stored once per id. An edit or a delete of a message the site doesn't have changes nothing.
- `author` is `person` or `gogo`. `user` is the person in both cases. `text` holds at most 4,000 characters.
- `replyTo` is the Discord id of the message this one replies to, left out when it is no reply; a forward isn't one. The id only: never send the text of the other message.
- `reaction` (#945) is a change to the reactions on the message `id`, in the DM with `userId`. `change` is `add` or `remove`, with `by` `person` or `gogo`; or `clear`, without `by`, which takes away everyone's of `emoji`, or all when `emoji` is null. A custom emoji has its Discord `id`, and a `name` that may be empty.
- `at` is when the bot saw the reaction, higher with every event. The site skips one that isn't newer than the last it applied to that message, so a retry changes nothing. A reaction on a message the site doesn't have yet waits a day for it, or for a staff reply's Discord id.
- An `op` the site doesn't know makes the whole request a 400, and the bot's queue waits. So the site gets a new one first, and on the way back the bot goes first and empties its queue before the site.
- `startsDms`, optional, is `true` from a bot that sends the notice before the first message of a chat staff start (#947). Without it, staff can't start one, and `replies` leaves out those of a started chat whose person may not have had the notice.
- `reason` is `closed` (DMs closed, or no server in common), `gone` (no such account), `refused` or `expired`.

The answer is `{ "replies": [{ "id", "userId", "text" }], "takeovers": [{ "userId", "until" }], "storeId": …, "serverTime": … }`. A reply comes back on every call until its result arrives, so the bot must send it once: it notes the send before it calls Discord and, after a crash, looks for the message before sending again. While `until` is in the future, Gogo doesn't answer that person itself.

### How the bot uses it

1. **First run with a key:** `POST /import` and keep `storeId`, then pull from `since=0`. If the import's answer was lost, the retry's 409 maps each ref to its id; the pull's facts carry `ref` too.
2. **Every minute or so:** push the outbox in the order the changes were made, across facts and teachers (or every teacher change first), then pull until `more` is false, and apply. Push channels when they change, and activity every 10 minutes. Order matters: a teacher's rule is `not_allowed` until the site has their allow, so pushing facts before a queued allow would lose a new teacher's first rule.
3. **Another store:** when `storeId` differs from the stored one, keep every local fact and teacher, forget their site ids and versions, `POST /import` again, and pull from `since=0`. A 409 means this store already has them; the pull's refs match them up.
4. **When the site is down:** keep answering from the local copy, queue changes, and retry with a growing delay. A 401, a 404 or a 400 needs a person, not a retry; a 503 needs the key fixed.
5. **Channels:** while `channelsConfigured` is true, the site's settings decide where and how Gogo reads; otherwise, or before the first pull, `CHAT_CHANNEL_IDS` and the defaults do. Keep the last pulled settings in the store, so a restart while the site is down keeps them.

## Search by meaning

Gogo finds facts and rules phrased unlike the question, in Indonesian or English, with `search_memory` (gdgoc-bot#159, #489, [ADR 0019](decisions/0019-gogo-memory-searched-by-meaning-with-voyage.md)). The code is `convex/gogoMemory.ts`, with the parts that need no database in `src/lib/gogo-memory.ts`. The endpoint is part of the read API: see [Bot API](BOT_API.md#post-botv1memorysearch).

- **Embeddings.** Voyage AI's `voyage-4`, 1,024 dimensions, `input_type` `document` for a fact and `query` for a search, through `POST https://api.voyageai.com/v1/embeddings` with the text in the body. A fact is embedded as its topic (unless `umum`), its text and a rule's trigger words. Nothing else of the site goes to Voyage.
- **Kept in step.** `gogoFactVectors` holds one row per live fact or rule, apart from `gogoFacts` so the sync and this page never read vectors. `insertFact`, `updateFact` and `deleteFact` in `convex/gogoStore.ts` are the only writers of facts: a new text, topic or trigger list, or a delete, removes the old vector in the same transaction and schedules `gogoMemory.embedMissing`, once per transaction, which embeds every live fact without a vector in batches of 96. A pin or a use changes nothing.
- **Failures.** Without `VOYAGE_API_KEY` nothing is sent. A failed run tries again after 1, 5 and 30 minutes; the daily run at 04:01 WIB embeds whatever is still missing and drops any vector whose fact is gone. Logs name the failure's kind (`key`, `limit`, `server`, `network`, `invalid`), never a fact's text or a search's words.
- **Backfill.** Facts saved before the key was set get vectors from the daily run, or at once by running the same action:

  ```sh
  pnpm exec convex run gogoMemory:embedMissing
  ```

  For production, run it with the self-hosted variables loaded, as the README's [Convex production](../README.md#convex-production) section shows. It answers `{ "embedded": N }`.
- **Checking the model.** `src/lib/gogo-memory.live.test.ts` asks 20 Indonesian and English questions, each phrased unlike its fact, against 12 sample facts, and checks that unrelated questions stay under the score floor. It calls Voyage, so it runs only with a key: `VOYAGE_API_KEY=… pnpm vitest run src/lib/gogo-memory.live.test.ts`. On 4 December 2026 `voyage-4` put the right fact first for 18 of 20 and in the top three for all 20; right facts scored 0.37 or more and unrelated questions 0.28 at most, so the floor is 0.33.
