# 0019. Gogo's community memory is searched by meaning, with Voyage AI embeddings kept in Convex

- Status: Accepted
- Date: 2026-12-04
- Links: #489, gdgoc-bot#159, decided by Aldio (Web Tech); extends [0014](0014-gogo-settings-on-the-site.md)

## Context

Gogo's community memory, up to 300 facts and the rules teachers taught, lives in the bot's store and on the site ([0014](0014-gogo-settings-on-the-site.md)), where staff see and delete it. The bot matched facts only by sending all of them with each answer. Members ask in Indonesian, English and slang, rarely in the words a fact was saved with, so Gogo needs to find a fact by what it means.

## Decision

- **Embeddings come from Voyage AI**, model `voyage-4`, 1,024 dimensions, `input_type` `document` for stored text and `query` for searches, through `POST https://api.voyageai.com/v1/embeddings` with a bearer key. Text always goes in the request body, never in a URL. The key is `VOYAGE_API_KEY` on each Convex deployment.
- **Vectors live in Convex**, in `gogoFactVectors` with a vector index, one per live fact or rule, and the fact text gets a full-text index. The self-hosted backend production runs (the pinned `convex-backend` image) supports both: checked on 4 December 2026 by running that image with a vector and a full-text index.
- **Vectors follow the facts.** A new text, topic or trigger list, or a delete, removes the vector in the same transaction, and a scheduled action embeds what's missing. Retries, a daily catch-up and a one-time backfill cover failures and the facts saved before.
- **The bot searches through the read API**, `POST /bot/v1/memory/search` with the read key, the query in a JSON body. Meaning and words are merged; with Voyage down the search still answers by words and says so.
- **Only community-level memory.** Members' `/memori` notes stay off the site, so a search can never return one, and nothing about a person is inferred, scored or profiled.

## Consequences

- Fact and rule text, and what Gogo searches for, go to Voyage AI, a processor named on `/privasi`. The account's opt-out of training must stay on, which also means Voyage keeps none of it.
- The release needs `VOYAGE_API_KEY` on the production deployment before the backfill, and the site released before a bot that calls the search. Until the key is set, search matches by words only.
- A vector is 1,024 numbers, about 8 KB, so 300 facts are about 2.5 MB. Finding what's missing reads them all, which is fine at this size; a much larger memory would want a cheaper check.
- Voyage's score floor (0.33) came from a small Indonesian check (`src/lib/gogo-memory.live.test.ts`) and should be checked again if the model changes.
