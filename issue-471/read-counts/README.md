# #471: documents read per run, before and after

Measured on 6 Dec 2026 on a local anonymous Convex backend (`CONVEX_AGENT_MODE=anonymous convex dev`), not on production or the shared dev deployment. The data is made up and production-sized: 4,501 onboarded profiles (one owner, 9 admins, 113 Core Team, 23 BoD, 47 deactivated, 900 joined through Tech League) with matching Better Auth users, plus 300 unfinished profiles.

Each query ran once as the owner with `convex run --identity`; the number is `usageStats.databaseReadDocuments` from `convex logs --jsonl --success`, top-level function only (the Better Auth user lookups run in the component and are not counted on either side). "Before" is `main` at 3fad564; "after" is the stack's tip after `memberCounts:rebuild`. A live query re-runs with the same reads every time a document it read changes. `measure.sh` is the script.

| Query | Before | After | After, how it runs |
|---|---:|---:|---|
| `dashboard.stats` | 4,505 | 6 | live; re-runs only when a counted fact changes |
| `dashboard.members`, page 1 of 25 | 4,529 | 54 | live |
| `dashboard.members`, page 100 of 181 | 4,529 | 2,055 | live; reads from the nearer end, so at most half the list |
| `dashboard.members`, last page | 4,505 | 6 | live |
| `dashboard.members`, sorted by name | 4,529 | 4,529 | loaded once, not subscribed |
| `dashboard.members`, filtered (deactivated) | 4,529 | 4,529 | loaded once, not subscribed |
| `dashboard.members`, picker search of 6 | 1,033 | 1,033 | live, search index (unchanged) |

The search row matches about 1,024 profiles only because every made-up name starts with "Anggota"; real names match far fewer.

`stats-scan.json` is `dashboard.stats` counted from every profile (the `memberStats` row emptied) and `stats-counted.json` the same query after `memberCounts:rebuild`. They are identical.
