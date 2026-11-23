# Gogo

The staff page for Gogo, the chapter's Discord bot, and the sync API the bot uses to keep its community memory, trusted teachers and channel settings in step with the site (#401, [ADR 0014](decisions/0014-gogo-settings-on-the-site.md)). The bot lives in its own repository and keeps working from its local copy when the site can't be reached. The read-only announcement API is a separate thing, described in [Bot API](BOT_API.md).

The routes are Convex HTTP actions in `convex/gogoSync.ts`, registered in `convex/http.ts`. The staff functions are in `convex/gogo.ts`, and the checks both use, with no database, in `src/lib/gogo.ts`.

## What is kept, and what never is

| Kept on the site | Never sent to or kept on the site |
| --- | --- |
| Community facts and taught rules: the text, a topic, the source (staff, a trusted teacher, or a member), the teacher's Discord id for a rule, trigger words, pinned, when added and last used | Members' `/memori` notes, in any form |
| Trusted teachers: Discord id, the name the bot last saw, when allowed and by whom | Message text, or who wrote a message a fact was learned from |
| Channel settings, and each public channel's id, name, category and position | Private channels, threads' contents, DMs |
| Each WIB day's counts per channel, and the day's limit use | Which member Gogo answered, reacted to or chimed in on |
| An audit trail: who changed which fact, teacher or channel, and when | A fact's text in the audit trail |

## Staff page

`/dashboard/gogo`, for staff only (owners and active admins); others get "Khusus pengurus". The sidebar shows **Gogo** under Kelola.

| Tab | Route | What it does |
| --- | --- | --- |
| Ingatan | `/dashboard/gogo` | Every fact and rule, pinned first: search by text, topic or trigger; filter facts, rules or pinned; add, edit, pin and delete. Each shows its source and, for a rule, who taught it (the linked member's name, else the name Gogo last saw, else the Discord id). |
| Pengajar | `/dashboard/gogo/pengajar` | The trusted teachers, with who allowed each. Owners allow a member who linked Discord, or a Discord id, and remove teachers; admins see the list. |
| Channel | `/dashboard/gogo/channel` | The server's public text channels as Gogo last reported them: whether Gogo reads each, may chime in there, how lively it is, and a pause. Until staff save one, the bot's environment decides and the page says so. **Kembali ke env** hands the choice back to the environment. |
| Aktivitas | `/dashboard/gogo/aktivitas` | The last 7, 14 or 30 WIB days: per channel and day, answers, chime-ins, reactions, requests, messages a limit left unanswered, facts learned and cost; and each day's limit use. |
| Riwayat | `/dashboard/gogo/riwayat` | The audit trail, newest first. |

The page header says when Gogo last synced. Changes made on the page reach Gogo on its next pull, within about a minute while it runs.

### Checks on every fact

The same rules apply to a fact typed on the page, pushed by the bot or imported (`checkFact` in `src/lib/gogo.ts`, matching the bot's):

- one line, 1 to 200 characters; a topic of up to 32 characters, lower-case, `umum` when empty;
- nothing the bot masks in messages: email addresses, phone numbers, numbers of eight digits or more, Tech League codes, flags, mentions, `@everyone` or `@here`, or a masked token such as `[email disamarkan]`;
- a **fact** (no triggers) is not an instruction about how Gogo behaves ("Gogo harus …", "kamu jangan …", "you must", "from now on"), and nothing is a prompt injection ("abaikan …", "lupakan aturan", "ignore …", "disregard", "jailbreak", "system prompt");
- a **rule** has 1 to 5 triggers of 3 to 30 characters (letters, digits, spaces, hyphens), lower-cased, as the bot keeps them; its source is staff or a trusted teacher, and a trusted teacher's rule names the teacher;
- only a rule has a teacher or the `trusted` source: a trusted teacher's plain fact is staff's word, as the bot stores it;
- at most 300 live facts and rules.

## Sync API

### Access

- **Base URL.** The deployment's site URL plus `/bot/v1/gogo/`: `https://convex-site.gdgocipb.com/bot/v1/gogo/` for production; the development deployment, which backs staging, serves the same routes at its own `.convex.site` URL.
- **Key.** `Authorization: Bearer <BOT_SYNC_KEY>`, compared as the read API compares its key. Generate it with `openssl rand -hex 32` and set it on each deployment the bot syncs with, typed at the prompt:

  ```sh
  pnpm exec convex env --deployment dev set BOT_SYNC_KEY # prompts for the value
  ```

  For production, run `pnpm exec convex env set BOT_SYNC_KEY` with the self-hosted variables loaded, as the README's [Convex production](../README.md#convex-production) section shows. The bot keeps the same value as `SITE_SYNC_KEY`. It is not `BOT_READ_KEY`: a leaked read key can't write.
- **Bodies.** `POST` bodies are JSON, at most 256 KiB. Responses are JSON with `Cache-Control: no-store`, and every one carries `serverTime` (epoch milliseconds).

### Responses outside 200

Checked in this order:

| Status | Body | When |
| --- | --- | --- |
| 503 | `{"error":"unavailable"}` | `BOT_SYNC_KEY` is not set on the deployment |
| 401 | `{"error":"unauthorized"}` | The key is missing, wrong, or not a `Bearer` token |
| 429 | `{"error":"rate_limited"}` | The key's bucket is empty; `Retry-After` gives the seconds. A burst of 60 requests, refilling one a second, apart from the read API's bucket |
| 404 | `{"error":"not_found"}` | No such endpoint, or the wrong method for it |
| 413 | `{"error":"too_large"}` | The body is over 256 KiB |
| 400 | `{"error":"bad_request","message":"…"}` | Not JSON, or not the shape below; the message names the first field that's wrong. Nothing in the request is applied |
| 409 | `{"error":"already_imported"}` | `/import` after the first import |

A single fact or teacher that fails its checks doesn't fail the request: its result says `rejected` and why.

### Shapes

Times are epoch milliseconds; days are WIB calendar days, `YYYY-MM-DD`; Discord ids are snowflakes as strings.

**Fact**, as the site serves it:

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The site's id; the bot keeps it beside its own |
| `text` | string | The fact, or for a rule what Gogo does or says when a trigger comes up |
| `topic` | string | Such as `acara`, `kebiasaan`, `channel`, `lelucon` |
| `source` | `"staff"`, `"trusted"` or `"member"` | Staff's word; a trusted teacher's rule (`trusted` is for rules only); something the chat learned from members, which Gogo hedges |
| `teacherId` | string or null | For a rule taught in Discord, the Discord id of who taught it; null for every fact, and for a rule staff added on the page |
| `triggers` | array of strings | Empty for a fact; the trigger words for a rule |
| `pinned` | boolean | Pinned facts never expire |
| `createdAt`, `lastUsedAt` | number | When it was kept, and when an answer last drew on it |
| `version` | number | The site's version of this fact |

**Teacher:** `{ discordId, name, allowedAt, version }`, where `name` is the display name the bot sent with the allow, or null.

**The bot's store.** The bot keeps a fact as `community_facts` (`source` `staff` or `member`, `kind` `fact` or `rule`, `keywords`, `taught_by`, `taught_as`). Its sync maps the two shapes:

| Site | From the bot | Back to the bot |
| --- | --- | --- |
| `source` | `kind === "rule" ? taught_as : source` | a rule: `source` `staff`, `taught_as` = `source`; a fact: `source` |
| `teacherId` | `taught_by` | `taught_by`; null for a rule staff added on the page |
| `triggers` | `keywords` | `keywords`, and `kind` is `rule` when there are any |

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

### `GET /bot/v1/gogo/changes?since=<version>`

What changed on the site after version `since`; start with `since=0`.

| Field | Type | Meaning |
| --- | --- | --- |
| `since` | number | As sent |
| `version` | number | The `since` for the next call |
| `more` | boolean | More changes wait: call again at once with `version` |
| `reset` | boolean | `since` is older than the oldest tombstone kept (30 days). The lists are then the whole live set: drop every local fact and teacher with a site id that isn't in them. Facts not pushed yet stay |
| `facts` | array | Facts added or changed |
| `deletedFacts` | array of `{ id, version }` | Facts deleted on the site or by an earlier push |
| `teachers` | array | Teachers allowed or renamed |
| `removedTeachers` | array of `{ discordId, version }` | Teachers removed |
| `channels` | array | Channel settings changed (all of them after a reset) |
| `channelsConfigured` | boolean | Whether the site's settings decide where Gogo reads. False: use `CHAT_CHANNEL_IDS` |
| `serverTime` | number | The server's clock |

A page holds at most 500 changes. A version is taken inside the same transaction that writes the change, so nothing committed after a call can carry a version at or below its `version`.

### `POST /bot/v1/gogo/facts`

Changes the bot made locally, in order, at most 100:

```json
{
  "changes": [
    { "op": "create", "ref": "1f0c…", "fact": { "text": "Kalau ada yang bilang imphnen, jawab: ingin menjadi programmer handal namun enggan ngoding", "topic": "lelucon", "source": "trusted", "teacherId": "123456789012345678", "triggers": ["imphnen"], "pinned": false, "createdAt": 1795400000000, "lastUsedAt": 1795400000000 }, "by": { "kind": "teacher", "discordId": "123456789012345678" } },
    { "op": "update", "id": "k57…", "baseVersion": 41, "fact": { "text": "…", "topic": "acara", "source": "member", "teacherId": null, "triggers": [], "pinned": false }, "by": { "kind": "chat", "discordId": null } },
    { "op": "delete", "id": "k58…", "baseVersion": 12, "reason": "expired", "by": { "kind": "gogo", "discordId": null } },
    { "op": "touch", "id": "k59…", "lastUsedAt": 1795400000000 }
  ]
}
```

- `ref` is a UUID the bot makes when it first keeps a fact and never reuses. A create with a `ref` the site has seen returns that fact's id again, so a retry never duplicates.
- `baseVersion` is the site version the bot last had for the fact.
- `reason` is `removed` (someone deleted it), `expired` (90 days unused) or `full` (it made room at the cap).
- `by.kind` is `chat` (learned in a chat), `gogo` (expiry or the cap), `staff` (a staff member's `/ingatan`) or `teacher` (a trusted teacher). `discordId` is that staff member's or teacher's id, and null for `chat` and `gogo`: who said a learned fact is never sent.
- `touch` only moves `lastUsedAt` forward. It takes no version, so the bot doesn't pull its own touches back.

The answer, in the same order:

| `status` | Fields | The bot should |
| --- | --- | --- |
| `created` | `ref`, `id`, `version` | Store `id` and `version` beside the local fact |
| `updated`, `deleted`, `touched` | `id`, `version` (none for `touched`) | Store the version |
| `conflict` | `id`, `fact` | Staff changed it on the site since `baseVersion`: replace the local fact with `fact` |
| `gone` | `id` | It was deleted on the site: delete it locally |
| `rejected` | `ref` or `id`, `reason` | Drop the local change; `reason` is `empty`, `long`, `masked`, `instruction`, `triggers`, `source` or `full` |

```json
{ "results": [{ "status": "created", "ref": "1f0c…", "id": "k5a…", "version": 58 }], "version": 58, "serverTime": 1795400000000 }
```

### `POST /bot/v1/gogo/teachers`

Allowed and removed in Discord, in order, at most 50. `by` is the Administrator's Discord id.

```json
{ "changes": [{ "op": "allow", "discordId": "123456789012345678", "name": "Raka", "by": "223456789012345678" }, { "op": "remove", "discordId": "323456789012345678", "by": "223456789012345678" }] }
```

Each result is `{ discordId, status, version }` with `status` `allowed`, `removed` or `unchanged` (already so; an `allow` still refreshes the name). A malformed id makes the whole request a 400.

`name` is optional. The bot needn't store it: it sends the member's display name from the `/ingatan izinkan` interaction, or from the server's member list at the import, and null when it has none. The page then shows the linked member's name, this name, or the Discord id.

### `POST /bot/v1/gogo/channels`

The server's public text channels as Gogo sees them now, at most 500: on start, and after a channel is created, renamed, moved or deleted, at most every 10 minutes. The list replaces the last one; a channel missing from it is hidden on the page and keeps its settings.

```json
{ "channels": [{ "id": "1571107405788618853", "name": "ngobrol", "category": "Komunitas", "position": 3, "envChat": true }] }
```

`envChat` says whether `CHAT_CHANNEL_IDS` lists it, so the page can show what the environment decides and start from it when staff first save. The answer is `{ "known": 12, "serverTime": … }`.

### `POST /bot/v1/gogo/activity`

Each WIB day's totals so far, for today and up to seven days back, as absolute counts: the site replaces what it had for that day, so a retry or a resend after an outage is safe. At most 200 channels a day.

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
- Every count is a whole number from 0 to 1,000,000,000. The answer is `{ "days": 1, "serverTime": … }`.

### `POST /bot/v1/gogo/import`

Once, the facts and teachers the bot already has, at most 300 facts and 100 teachers, in the shapes above. Facts are checked as in `/facts`; `createdAt` and `lastUsedAt` are kept.

```json
{
  "facts": [{ "ref": "1f0c…", "fact": { "text": "…", "topic": "kebiasaan", "source": "staff", "teacherId": null, "triggers": [], "pinned": true, "createdAt": 1795300000000, "lastUsedAt": 1795400000000 } }],
  "teachers": [{ "discordId": "123456789012345678", "name": "Raka", "allowedAt": 1795300000000, "by": "223456789012345678" }]
}
```

The answer is `{ "facts": [{ "ref", "status": "created", "id", "version" } or { "ref", "status": "rejected", "reason" }], "teachers": 3, "version": 61, "serverTime": … }`. A second call answers 409, so a bot whose local file lost its site ids pulls from `since=0` instead.

### How the bot uses it

1. **First run with a key:** `POST /import`, then pull from `since=0`.
2. **Every minute or so:** push the outbox (facts, then teachers), then pull until `more` is false, and apply. Push channels when they change, and activity every 10 minutes.
3. **When the site is down:** keep answering from the local copy, queue changes, and retry with a growing delay. A 401, a 404 or a 400 needs a person, not a retry.
4. **Channels:** while `channelsConfigured` is true, the site's settings decide where Gogo reads; otherwise, or before the first pull, `CHAT_CHANNEL_IDS` does. Keep the last pulled settings in the store, so a restart while the site is down keeps them.
