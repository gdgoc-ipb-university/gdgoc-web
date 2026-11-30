# 0017. The Discord roles the site manages are named in one Convex variable

- Status: Accepted
- Date: 2026-11-29
- Links: #243, epic #241

## Context

The role sync (#243) gives linked members Discord roles: Member, Core Team, BoD and one per division. The site needs each role's ID, and the issue left the place open: a config owners edit on the site, or env, whichever is simpler. The IDs belong to one server, and which server is already chosen per deployment in env (`DISCORD_GUILD_ID`; the development deployment can point at a test server). The bot's role sits above every other role, so whatever ID the map names, the bot can hand it to every linked member, an Administrator role included.

## Decision

The role IDs are one Convex environment variable per deployment, `DISCORD_ROLE_IDS`, written as `key=ID` pairs (`member`, `core`, `bod` and the five division keys). The site manages only the roles named there.

## Consequences

- There is no table, page or audit trail to build. Changing the map takes Convex admin access, as the bot token does, so no dashboard account, owner or not, can point the bot at a privileged role.
- A deployment's server and its role IDs are set side by side, so a test server never receives production's IDs from a shared table.
- Convex applies a change at once; each member's roles follow at their next sync. Owners who don't run the deployment ask the maintainer to change it.
- A malformed value turns the whole sync off rather than managing some roles by a guess. A role taken out of the map stays on the members who hold it, because the site stops touching it.
