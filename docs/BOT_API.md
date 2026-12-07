# Bot API

A read-only HTTP API for the chapter's Discord bot (#259, epic E12). The bot lives in its own repository and reads what it announces, reminds about and answers from here, and searches Gogo's community memory; it never writes to the site. This page describes the API, not the bot.

The routes are Convex HTTP actions in `convex/botApi.ts`, registered in `convex/http.ts`; the parts that need no database are in `src/lib/bot-api.ts`.

## Access

- **Base URL.** The deployment's site URL plus `/bot/v1/`: `https://convex-site.gdgocipb.com/bot/v1/` for production, the self-hosted backend ([ADR 0010](decisions/0010-convex-production-self-hosted.md)). The development deployment, which backs staging, serves the same routes at its own `.convex.site` URL.
- **Method.** `GET`, apart from the memory search, which is a `POST` so its words go in the body, never in a URL. Responses are JSON (`application/json; charset=utf-8`).
- **Key.** Send `Authorization: Bearer <BOT_READ_KEY>`. The server hashes both keys and compares the digests in constant time.
- **Setup.** Generate a key without spaces, for example with `openssl rand -hex 32`. Set it on each deployment the bot reads, typed at the prompt rather than on the command line, and put the same value in the bot host's environment:

  ```sh
  pnpm exec convex env --deployment dev set BOT_READ_KEY # prompts for the value
  ```

  For production, run `pnpm exec convex env set BOT_READ_KEY` with the self-hosted variables loaded, as the README's [Convex production](../README.md#convex-production) section shows. Never use `--prod`, which names the retired Convex Cloud deployment.

- **Rotation.** Set a new value in Convex and on the bot's host. Convex applies it at once, without a redeploy; the old key stops working immediately.

## Responses outside 200

They are checked in this order, so nothing about a path is revealed without the key.

| Status | Body | When |
| --- | --- | --- |
| 503 | `{"error":"unavailable"}` | `BOT_READ_KEY` is not set on the deployment. Every bot route answers this. |
| 401 | `{"error":"unauthorized"}` | The key is missing, wrong, or not a `Bearer` token. The answer is the same for each. |
| 429 | `{"error":"rate_limited"}` | The key's bucket is empty. `Retry-After` gives the seconds to wait. |
| 404 | `{"error":"not_found"}` | No such endpoint. |
| 400 | `{"error":"bad_request","message":"since must be epoch milliseconds"}` | `/changes` without a whole, non-negative `since`. |
| 400 | `{"error":"bad_request","message":"discordId must be a Discord user ID"}` | A [look-up by Discord ID](#look-ups-by-discord-id) whose ID isn't 17 to 20 digits. |
| 400 | `{"error":"bad_request","message":"…"}` | `/memory/search` with a body that isn't JSON or lacks a usable `query` or `limit`; the message says which. |
| 413 | `{"error":"too_large","message":"…"}` | `/memory/search` with a body over 4 KiB. |

## Limits and caching

- **Rate limit.** One token bucket for the key, the memory search included: a burst of 60 requests, refilling one a second. A wrong key takes nothing from it.
- **Caching.** Lists are sent with `Cache-Control: private, max-age=60`; `/changes`, the look-ups by Discord ID, the memory search and errors with `no-store`. Programs and events change only with a release of the site, so the bot can cache them for longer.

## Endpoints

Every response carries `serverTime`, the server's clock in epoch milliseconds. Times are epoch milliseconds, and days are WIB calendar days written `YYYY-MM-DD`. Links are absolute, built from the deployment's `SITE_URL`, and from `LEAGUE_URL` for Tech League where the league has its own host.

### `GET /bot/v1/programs`

The programs `/program` lists, in its order: the three flagships, then the regular ones. The list is `src/lib/programs.ts`, which the page renders too.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Stable: `catalyst`, `tech-league`, `tech-support`, `study-jam`, `google-programs`, `friday-tech-bulletin` |
| `name` | string | As on the card |
| `description` | string | Who it is for, in Indonesian |
| `schedule` | string | When it runs, as the card says it; Catalyst's says its schedule follows while the schedule is on hold |
| `url` | string or null | Its page, or null for a program announced only on Instagram |
| `scheduleUrl` | string or null | The page with its full schedule, where to send people when its [milestones](#get-botv1events) change (#538): Tech League's `/jadwal` on the league host (`/league/jadwal` on the main site where there is none), otherwise the same as `url` |

```json
{
  "programs": [
    {
      "id": "tech-league",
      "name": "Tech League",
      "description": "Untuk tim yang ingin menguji karya di kompetisi nasional.",
      "schedule": "Pendaftaran 7 Desember 2026 – 4 Januari 2027.",
      "url": "https://league.gdgocipb.com/",
      "scheduleUrl": "https://league.gdgocipb.com/jadwal"
    }
  ],
  "serverTime": 1794474000000
}
```

### `GET /bot/v1/events`

The dated items the public program pages show: Tech League's full timeline, and Catalyst's timeline only while `catalyst.scheduleOnHold` is false, as on its page. Gatherings from the dashboard are not included: no public page lists them, and some are Core Team meetings.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The program and the item's label as a slug, such as `tech-league/final-daring`. It survives a date change; renaming the item gives it a new id. |
| `kind` | string | `milestone` for a dated step of a program's schedule, `event` for one with its own page or registration (#538). Every item served today is a milestone. |
| `program` | string | The program's `id` |
| `title` | string | The item's label |
| `phase` | string or null | Its group on the page (`Registrasi`, `Karya`, `Seleksi`, `Final`), or null |
| `note` | string or null | The line under the label, or null |
| `start`, `end` | string | First and last day; equal for a one-day item |
| `startsAt` | number | 00:00 WIB on `start`, or the item's opening time when it has one (14.00 WIB for "Registrasi gelombang awal") |
| `endsAt` | number | 00:00 WIB on the day after `end` |
| `url` | string | The program's page |
| `updatedAt` | number or null | When the site first served the event as it is now: after a release that added it or changed its dates or text. Null for the events already there when the API first ran. |

```json
{
  "events": [
    {
      "id": "tech-league/final-daring",
      "kind": "milestone",
      "program": "tech-league",
      "title": "Final daring",
      "phase": "Final",
      "note": "Minggu, tiga cabang bersamaan.",
      "start": "2027-01-17",
      "end": "2027-01-17",
      "startsAt": 1800118800000,
      "endsAt": 1800205200000,
      "url": "https://league.gdgocipb.com/",
      "updatedAt": null
    }
  ],
  "serverTime": 1794474000000
}
```

Announcing by `kind`: a new or changed `event` is news on its own, worth a post of its own. A `milestone` isn't: one release can add or move many at once, as the Tech League timeline from the guidebooks did on 5 December 2026, so announce that the program's schedule changed, once, and link its `scheduleUrl`. A milestone starting or ending is not a change and never comes in `/changes`; `updatedAt` moves only when a release changes its dates or text.

`kind` and `scheduleUrl` are additive: a bot that reads the fields it knows by name, as gdgoc-bot does, ignores them. Sites from before them send neither, and every event they serve is a timeline step, so a bot should read a missing `kind` as `milestone`.

### `GET /bot/v1/cohorts`

Every cohort, newest first, whatever its status.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The cohort's Convex id |
| `slug` | string | As in `/dashboard/program/<slug>` |
| `name` | string | Such as `GDGoC Catalyst 2026/27` |
| `status` | string | `setup`, `active` or `ended` |
| `roles` | array of `{ key, name }` | Its roles; a key never changes once used |
| `discordChannelId` | null | The cohort's Discord channel, once the site creates one (#244) |

### `GET /bot/v1/member-oprec`

Whether new members can sign up on the site right now (#464). Member intake runs in batches: owners open and close it from the dashboard's Anggota page, and it is closed until an owner first opens it. While closed, only Tech League's own path finishes a kenalan, during its team registration; the bot should point everyone else to Instagram and Discord for the next batch, using the message when there is one.

| Field | Type | Meaning |
| --- | --- | --- |
| `memberOprec.open` | boolean | Whether a new member can finish the kenalan |
| `memberOprec.message` | string | The owners' public message, up to 200 characters, such as `Batch berikutnya dibuka sekitar Februari`; `""` when they left none |
| `memberOprec.updatedAt` | number or null | When an owner last changed it; null before the first change |
| `memberOprec.url` | string | `/bergabung`, which shows the same state |

```json
{
  "memberOprec": {
    "open": false,
    "message": "Batch berikutnya dibuka sekitar Februari",
    "updatedAt": 1796108400000,
    "url": "https://www.gdgocipb.com/bergabung"
  },
  "serverTime": 1796112000000
}
```

Who changed it is never sent. Changes are not in `/changes`; the response is cached for a minute like the lists, so poll it at most that often.

### `GET /bot/v1/tasks`

The open tasks members can see on the site, soonest deadline first, then the tasks without a deadline. A task is open while it is published: work after the deadline is accepted and marked late until staff close it, so the bot compares `dueAt` with the time itself. A task without a deadline (#276) is never late; it takes work, or flags, until staff close it. Included are:

- tasks for community tags that include **Member**;
- **cohort** tasks, which the cohort's active participants with one of the task's roles see.

Left out are drafts, closed tasks, tasks only for Core Team or BoD, tasks from before audiences existed (they were for Core Team), and tasks whose cohort was deleted.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | The task's Convex id |
| `title` | string | Its title; the description is not sent |
| `kind` | string | `regular` (graded by a reviewer) or `flag` (answered with a flag the site checks) |
| `cohort` | object or null | `{ id, name, roles }` for a cohort task, where `roles` are the role keys it is for and empty means every role; null for a community task |
| `dueAt` | number or null | The deadline; null for a task without one (#276) |
| `dueAtIso` | string or null | The same moment in ISO 8601, UTC; null when `dueAt` is |
| `url` | string | `SITE_URL/dashboard/tugas/<slug>`; members sign in to open it |
| `publishedAt` | number or null | When it was first published; null on tasks from before this was kept |
| `updatedAt` | number | Its last change: creation, publishing, an edit or a reviewer change |

```json
{
  "tasks": [
    {
      "id": "jd7f3k2m9x1q8w4e6r5t0y2u3i",
      "title": "Wireframe halaman utama",
      "kind": "regular",
      "cohort": { "id": "jh8a2b3c4d5e6f7g8h9i0j1k2l", "name": "GDGoC Catalyst 2026/27", "roles": ["hipster"] },
      "dueAt": 1796144340000,
      "dueAtIso": "2026-12-01T16:59:00.000Z",
      "url": "https://www.gdgocipb.com/dashboard/tugas/wireframe-halaman-utama",
      "publishedAt": 1794470400000,
      "updatedAt": 1794470400000
    },
    {
      "id": "jd8k4m2n7p1q3r5s6t9u0v2w3x",
      "title": "Join Discord",
      "kind": "flag",
      "cohort": null,
      "dueAt": null,
      "dueAtIso": null,
      "url": "https://www.gdgocipb.com/dashboard/tugas/join-discord",
      "publishedAt": 1794470400000,
      "updatedAt": 1794470400000
    }
  ],
  "serverTime": 1794474000000
}
```

### `GET /bot/v1/changes?since=<epoch ms>`

What to announce since the last call: the open tasks above with `updatedAt > since`, and the events with `updatedAt > since`. A task whose `publishedAt > since` is new; otherwise it changed, such as a deadline that moved or was removed. Only tasks that are open now come, so a task closed or narrowed since then is simply absent; `/tasks` is the whole list.

| Field | Type | Meaning |
| --- | --- | --- |
| `since` | number | As sent |
| `next` | number | The `since` for the next call: the server's clock less 10 seconds, so a change still being saved during this call comes in the next one. An item can therefore come twice; key posts on `id` and `updatedAt`. |
| `tasks` | array | Tasks, as in `/tasks` |
| `events` | array | Events, as in `/events` |
| `serverTime` | number | The server's clock |

To start, take `serverTime` from any response and pass it as the first `since`.

### `POST /bot/v1/memory/search`

Gogo's community memory, its facts and the rules teachers taught, searched by meaning and by words (gdgoc-bot#159, #489). How the vectors are made and kept is in [Gogo](GOGO.md#search-by-meaning). Members' `/memori` notes are never on the site, so no search can return one.

The body is JSON, at most 4 KiB:

| Field | Type | Meaning |
| --- | --- | --- |
| `query` | string | What to look for, 1 to 300 characters after spaces are collapsed, in any language |
| `limit` | number, optional | How many matches, 1 to 10; 5 when left out |

The site embeds the query with Voyage AI's `voyage-4` and takes the 16 nearest facts scoring at least 0.33 (cosine), and the 16 best matches by words from Convex's full-text search, then merges the two by rank, so a fact both find comes first. When Voyage can't be reached or `VOYAGE_API_KEY` isn't set, it answers with the matches by words and `meaning: false`. A fact deleted or changed since its vector was made is never returned by its old text.

| Field | Type | Meaning |
| --- | --- | --- |
| `matches` | array | Best first, at most `limit` |
| `matches[].id` | string | The fact's Convex id, as the sync API's `id` |
| `matches[].kind` | string | `fact` or `rule` |
| `matches[].topic` | string | Its topic, `umum` by default |
| `matches[].text` | string | The fact or the rule |
| `matches[].triggers` | array of strings | A rule's trigger words; empty for a fact |
| `matches[].source` | string | `staff`, `trusted` (a teacher's rule) or `member` (learned from chat, hearsay) |
| `matches[].pinned` | boolean | Pinned by staff |
| `matches[].score` | number or null | The cosine score by meaning, three decimals; null when found by words alone |
| `matches[].match` | string | `meaning`, `words` or `both` |
| `meaning` | boolean | Whether the search by meaning ran; false means words only |
| `serverTime` | number | The server's clock |

```json
{
  "matches": [
    {
      "id": "k17f3k2m9x1q8w4e6r5t0y2u3i",
      "kind": "fact",
      "topic": "acara",
      "text": "Komunitas sepakat ngoding bareng tiap Jumat sore di perpustakaan",
      "triggers": [],
      "source": "member",
      "pinned": false,
      "score": 0.512,
      "match": "meaning"
    }
  ],
  "meaning": true,
  "serverTime": 1796112000000
}
```

A teacher's Discord id, the bot's `ref`, who added a fact and its audit trail are never sent. The query is not stored or logged; it goes to Voyage only to be embedded.

## Look-ups by Discord ID

Two routes answer about one Discord account, by the Discord user ID Gogo sees: `/status` for #verifikasi's "Cek status" (#630, gdgoc-bot#203) and `/member` for a linked member's own data (#450, gdgoc-bot#149). Both read only the account linked to that ID through [Hubungkan Discord](DISCORD.md), never list accounts, and answer the same way for an ID nobody linked, a deactivated account and a deleted one, so the answer never says which. Both are `no-store`, take a token from the one bucket, and answer 400 for an ID that isn't 17 to 20 digits.

### `GET /bot/v1/discord/<discordId>/status`

Whether the site knows this Discord account, and what decides its roles ([DISCORD.md](DISCORD.md#roles)): the same facts the role sync reads (`discordRoles.roleFactsOf`), so the answer and the roles agree.

| Field | Type | Meaning |
| --- | --- | --- |
| `linked` | boolean | Linked to an active account; false for an unlinked ID, a deactivated account or a deleted one |
| `member` | boolean | An active chapter member who finished onboarding, the accounts that get Verified |
| `league` | object or null | The account's Tech League team this season: `{ category, categoryName }`, `category` one of `software`, `uiux`, `business`, `categoryName` as the site names it. Null with no team, or a team that withdrew |

```json
{
  "status": { "linked": true, "member": false, "league": { "category": "uiux", "categoryName": "UI/UX Design" } },
  "serverTime": 1796630400000
}
```

When not linked: `{"status": {"linked": false, "member": false, "league": null}, "serverTime": …}`.

### `GET /bot/v1/discord/<discordId>/member`

A linked member's own data, for an active member who finished onboarding; `{"member": null, "serverTime": …}` for anyone else, a linked participant who isn't a member or someone still onboarding included.

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | Their full name, as on their member profile. Gogo may use it in channels |
| `cohorts` | array | Their active cohort enrolments: `{ id, name, role: { key, name } }`. Gogo may use them in channels |
| `tasks` | array | The open tasks they see on the site as a member (their cohort roles, or their community tag, Core Team tasks for a Core Team member), soonest deadline first, each [as `/tasks` gives it](#get-botv1tasks) plus `progress`. **Only for a DM with that member** |
| `progress.submittedAt` | number or null | When they last handed it in, or solved a flag task; null when not yet |
| `progress.late` | boolean | Handed in after the deadline |
| `progress.reviewed` | boolean | Reviewed since they last handed it in; a solved flag task counts |
| `progress.revisionRequested` | boolean | A reviewer asked for a revision they haven't sent yet |

```json
{
  "member": {
    "name": "Rania Putri",
    "cohorts": [{ "id": "jh8a2b3c4d5e6f7g8h9i0j1k2l", "name": "GDGoC Catalyst 2026/27", "role": { "key": "hipster", "name": "Hipster" } }],
    "tasks": [
      {
        "id": "jd7f3k2m9x1q8w4e6r5t0y2u3i", "title": "Wireframe halaman utama", "kind": "regular",
        "cohort": { "id": "jh8a2b3c4d5e6f7g8h9i0j1k2l", "name": "GDGoC Catalyst 2026/27", "roles": ["hipster"] },
        "dueAt": 1796144340000, "dueAtIso": "2026-12-01T16:59:00.000Z", "url": "https://www.gdgocipb.com/dashboard/tugas/wireframe-halaman-utama",
        "publishedAt": 1794470400000, "updatedAt": 1794470400000,
        "progress": { "submittedAt": 1796100000000, "late": false, "reviewed": false, "revisionRequested": false }
      }
    ]
  },
  "serverTime": 1796630400000
}
```

No score, feedback, answer, file or email is sent.

## Never returned

Responses are built field by field from an allowlist, never by spreading a stored row, and the tests assert the exact keys of every endpoint. No endpoint returns emails, phone numbers, account IDs or Discord IDs, submissions' contents, scores, feedback, flag values, task descriptions, reviewers, Tech League team names and codes, or the access log, including who opened or closed the member oprec. Members' names, enrolments and their own progress come only from the [look-ups by Discord ID](#look-ups-by-discord-id), each about the one linked account asked for, and never in a list. The tests also check that a flag value, a submission, a score and the people in the test data never appear in any response they shouldn't.
