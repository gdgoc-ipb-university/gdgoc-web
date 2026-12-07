# 0022. Discord roles follow Tech League teams, for members and participants alike

- Status: Accepted
- Date: 2026-12-07
- Links: #630, #243, #450, gdgoc-bot#203

## Context

The role sync ([ADR 0017](0017-discord-role-ids-in-env.md), #243) gave roles only to accounts with a member profile: Member, and Core Team, BoD and the divisions by a confirmed tag. Tech League (#458) is open to anyone, and participants who aren't members sign in with Google on the league host without ever becoming members. The server now has a private category per Tech League category and a #verifikasi channel where Gogo asks people to link Discord. Aldio (Web Tech) decided the roles on 7 December 2026, in #630.

## Decision

- **Verified** is held by exactly the accounts that hold Member: active, onboarded chapter members with Discord linked. Participants who aren't members don't get it.
- **Tech League** and one category role (TL · Software Development, TL · UI/UX, TL · Business Plan) are held by any linked account in a team of the current season that hasn't withdrawn, member or not. They come with joining or creating a team and go with leaving, removal, a confirmed withdrawal, the team's deletion or the account's; a category change moves the category role.
- Each is a key in `DISCORD_ROLE_IDS` (`verified`, `league`, `league-software`, `league-uiux`, `league-business`), so each stays unmanaged until the maintainer adds it.
- Non-members link Discord from Dashboard Peserta, with the same join to the server as members.
- Gogo can ask what decides these roles for one linked Discord ID (linked, member or not, the team's category), through the read key, never as a list.

## Consequences

- An account with no member profile can now hold managed roles. A deactivated member account still holds none, in a team or not.
- Adding `league` strips Tech League from linked accounts that hold it by hand but aren't in a team (judges, mentors, staff), and `verified` strips Verified from linked accounts that aren't onboarded members. `discordRoles:preview` lists them before a key goes in.
- Only the current season counts: when `leagueSeason` moves on, last season's teams lose the roles at the next sync or reconcile.
- The channels themselves stay in Discord's hands; the site creates none for the league (per-team channels are #245).
