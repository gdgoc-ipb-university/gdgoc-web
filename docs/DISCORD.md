# Discord

Members, and Tech League participants who aren't members, connect a Discord account to the account they signed in with through Google, and the site adds them to the chapter's Discord server (#242, #630, epic #241). Discord and the WhatsApp group were equal community spaces, used together; since 5 December 2026 the WhatsApp group is full (a WhatsApp Community holds 2,000 members), so Discord is where the community gathers (#530). Google stays the only sign-in, and there is one server ([ADR 0009](decisions/0009-discord-linked-never-sign-in.md)).

## Setup

The maintainer does this once; none of it is code.

1. **Application.** In the [Discord Developer Portal](https://discord.com/developers/applications), create an application owned by a chapter account, or better by a developer team of chapter accounts. Its name and icon appear on Discord's consent screen.
2. **Redirects.** Under **OAuth2 → Redirects**, add these exactly:

   ```text
   https://www.gdgocipb.com/api/auth/callback/discord
   https://www.gdgocipb.space/api/auth/callback/discord
   http://127.0.0.1:3104/api/auth/callback/discord
   ```

   They are each deployment's `SITE_URL` plus `/api/auth/callback/discord`: production, staging (the development deployment, at `www.gdgocipb.space` since 24 November 2026), and a local backend. Like Google's, the callback stays on the main host; the league host never receives it. A new origin needs its callback here too, and the callback of a host that's no longer used, such as staging's old `gdgoc-ipb.yorhagarden.xyz`, can come off. Unlike Google sign-in, which keeps production in a project of its own ([Google authentication](APRESIASI.md#google-authentication)), one Discord application serves every deployment.
3. **Bot.** Under **Bot**, reset the token and copy it. Turn off **Public Bot**, so only the application's owners can add it to a server, and leave **Requires OAuth2 Code Grant** off. The site never connects to Discord's gateway, so no privileged intents are needed.
4. **Add the bot to the server.** Open `https://discord.com/oauth2/authorize?client_id=<application ID>&scope=bot&permissions=268435473` and pick the chapter server. Add Guild Member needs **Create Instant Invite**; the same link also grants **Manage Channels** and **Manage Roles**, which the cohort channels (#244) and the role sync (#243) need. Then, in **Server Settings → Roles**, drag the bot's role above every role the site will manage.
5. **Server ID.** Turn on **Developer Mode** in Discord (**User Settings → Advanced**), right-click the server, and choose **Copy Server ID**.
6. **Convex settings.** Set the four values on each deployment that should offer Discord. Secrets are typed at the prompt, never on the command line:

   ```sh
   pnpm exec convex env set DISCORD_CLIENT_ID <application ID>
   pnpm exec convex env set DISCORD_CLIENT_SECRET # prompts for the value
   pnpm exec convex env set DISCORD_BOT_TOKEN # prompts for the value
   pnpm exec convex env set DISCORD_GUILD_ID <server ID>
   ```

   Run them for production with the self-hosted variables loaded, as the README's [Convex production](../README.md#convex-production) section shows, never with `--prod`, which names the retired Convex Cloud deployment. Repeat with `--deployment dev` for the development deployment, which backs staging. One application serves every deployment. To keep staging testers out of the chapter server, point the development deployment's `DISCORD_GUILD_ID` at a test server with the same bot in it.

7. **Roles.** In **Server Settings → Roles**, check that each role the site will manage exists below the bot's role ("Member Team" is the Member role), and copy each ID: with Developer Mode on, right-click the role and choose **Copy Role ID**. Set them as one value on each deployment, `key=ID` pairs separated by commas:

   ```sh
   pnpm exec convex env set DISCORD_ROLE_IDS 'member=<ID>,core=<ID>,bod=<ID>,program-development=<ID>,media-creative=<ID>,technical=<ID>,community-external=<ID>,secretary-treasurer=<ID>,verified=<ID>,league=<ID>,league-software=<ID>,league-uiux=<ID>,league-business=<ID>'
   ```

   Leave a key out to keep that role unmanaged. On the chapter server the #630 roles are `verified=1579309925639913643`, `league=1570610827721973821`, `league-software=1579310192120692766`, `league-uiux=1579310297800507442` and `league-business=1579310354121359553`; run the preview in [Turning a key on](#turning-a-key-on) before adding each. Role IDs aren't secret. Discord's onboarding must not hand out the Member role: only the site grants it.

   **One deployment per server.** Set `DISCORD_ROLE_IDS` only on the deployment whose members the server should follow, production for the chapter server. A development deployment whose `DISCORD_GUILD_ID` is the chapter server must never have it: it would sync the same Discord accounts from its own data and undo production's roles, for example taking Member from someone who hasn't onboarded on staging. Staging gets roles only with a test server of its own, and that server's role IDs.

Until all four values are set, Profil and onboarding say Discord isn't set up yet, Better Auth has no Discord provider, and nothing else changes. Until `DISCORD_ROLE_IDS` is set too, the site manages no roles. Convex applies environment changes at once, without a redeploy.

## Where members see it

- **Profil** (`/dashboard/profil`), beside the photo: "Hubungkan Discord"; once linked, the Discord username, the link date (WIB), the join status with Discord's last error, "Coba lagi" after a failure, "Buka server" (`https://discord.com/channels/<server ID>`) once in, and "Putuskan" after a confirmation.
- **Dashboard Peserta**, Status Tim (`/peserta` on the league host, #630): the same card for any Tech League participant, member or not, with "Hubungkan Discord supaya kamu masuk kanal cabang lombamu." while unlinked. Once `league` is in `DISCORD_ROLE_IDS`, a linked participant's card names their category's channels. "Putuskan" asks once more in place. On the league host, Discord's return goes back to the league host (`discordReturnUrls` with the league origin, which Better Auth trusts through `LEAGUE_URL`); Discord's redirect URI itself stays on the main host.
- **Onboarding**, screen 4 (Komunitas): a Discord card, beside the WhatsApp group's with the same weight while that group is open (`whatsappGroupOpen` in `src/lib/community.ts`; the group is full, so the card stands alone). Once linked, its "Terhubung sebagai" line follows the join status, with "Coba lagi" after a failure as on Profil. It can be skipped and done later from Profil.
- **Anyone** can join through the server's permanent invite, `communityLinks.discord` in `src/lib/community.ts`, which never expires and opens the general channel (#264). It is the "Server Discord" card on `/bergabung`, beside the WhatsApp group's, and the Discord link beside Instagram in the site footer and the Tech League footer. The invite gives no member roles; those come from connecting Discord on Profil, so the copy around it promises none.
- **Staff** (owners and admins) see the linked Discord username under the member's email on `/dashboard/anggota`, and a Discord fact on the member's page with the link date, the join status and the last error. The Discord ID stays on the server. Once the member is in the server and the role sync is on, the fact also lists the managed roles they held after the last sync, when it ran, and its error; owners get **Sinkronkan ulang** (`discordRoles.resync`), which runs it at once, even while a retry waits. While the sync is off because `DISCORD_ROLE_IDS` is malformed, the fact says why.
- **The members list** shows staff a notice while any member's last role sync failed or is being retried, naming the first five with links to their pages, while Discord keeps refusing a removal after an unlink or deletion, with its reason, or while a malformed `DISCORD_ROLE_IDS` keeps the sync off (`discordRoles.health`).
- After Discord's consent page, the member returns to the page they left with `discord=terhubung`, or `discord=gagal` and Better Auth's `error`, which the page turns into an Indonesian message and then removes from the address. The message after linking, and the one after "Coba lagi", are built from the join status as it changes, never fixed when the member returns (#261): being added, already in the server (also for someone who was there before linking), or not yet, with the reason. While that message shows, Profil's "Server" row keeps only its badge, so the reason appears once.

## Linking

"Hubungkan Discord" calls Better Auth's `linkSocial` for a signed-in member. Discord asks for two scopes only: `identify` (the account's ID and username) and `guilds.join` (leave to add it to the server). The site never asks for the email, the server list or messages. After the consent screen, Discord returns to `/api/auth/callback/discord` on the main host, Better Auth stores the account with its tokens encrypted (`encryptOAuthTokens`), and the member lands back where they started.

- **One each way.** A member has at most one Discord account, and a Discord account belongs to one member. Better Auth refuses a Discord account that another member holds (`error=account_already_linked_to_different_user`, shown in Indonesian), `/link-social` refuses a member who has one, and the account trigger settles a race.
- **Who may link.** `discord.linkProblem` answers `/link-social` first: Discord must be set up, and the account active (not deactivated). No member profile is needed: onboarding counts, so a new member can link on the community screen, and so does a Tech League participant who isn't a member.
- **Name and photo** stay Google's: linking copies nothing from Discord onto the account.

### Never a sign-in

`convex/discordAuth.ts` keeps Discord off the sign-in path with three locks, each tested in `convex/discordAuth.test.ts` against Better Auth with Discord mocked:

1. `/sign-in/social` refuses Discord with a 403.
2. Discord's profile is mapped to no email. Better Auth's OAuth state names no provider, so a state from a Google sign-in can be replayed on Discord's callback; without this lock that signs in the member who linked the Discord account. With it, the callback stops at `email_not_found` before looking up or creating anyone.
3. Sign-up is off for the provider.

Linking needs Discord in `trustedProviders` (it is never asked for an email that could vouch for the account) and `allowDifferentEmails`.

## Joining the server

Recording a link schedules `discord.join`, a Convex action:

1. It reads the member's Discord token through Better Auth's `getAccessToken`, which refreshes it when it has expired, and checks with `/users/@me` that the token belongs to the linked account. That call also gives the username.
2. It calls Discord's [Add Guild Member](https://discord.com/developers/docs/resources/guild#add-guild-member) (`PUT /guilds/{server}/members/{user}`) with the member's token and the bot's. 201 (added) and 204 (already a member) both count as joined, and set `lastSyncedAt`.
3. A 429 uses Discord's `retry_after`, with a minimum of one second and a maximum of one hour per retry. A 5xx or a network failure retries after 5 s, 30 s, 2 min, 10 min and 30 min. After five retries, including any 429 retries, the join is marked failed. Meanwhile Profil says Discord is busy and the site keeps trying.
4. Any other refusal is recorded at once in Indonesian, for example a ban (40007), the 100-server limit (30001), a bot without permission (403) or an unknown server (404). A deactivated account, or a token that no longer works, is not added.

"Coba lagi" on Profil and on onboarding's card (`discord.retryJoin`) starts a new round after a failure. A join scheduled for a link that has since gone finds nothing and stops.

Every Discord REST call, the join's and the role sync's, goes through `convex/discordApi.ts`, which returns the status, Discord's error code and the wait for a 429 instead of throwing, and holds the retry schedule both use. Tests stub `fetch` (`convex/discordApi.test.ts`, `convex/discord.test.ts`, `convex/discordRoles.test.ts`).

## Roles

The site gives linked accounts Discord roles from what it knows about them and keeps them in step (#243, #630). It manages only the roles named in `DISCORD_ROLE_IDS` ([ADR 0017](decisions/0017-discord-role-ids-in-env.md)): a role staff give by hand, and any role outside the map, is never touched.

| Role | Key | Who holds it |
| --- | --- | --- |
| Member | `member` | Every active member who finished onboarding |
| Core Team | `core` | A Core Team tag staff set or confirmed (`tagConfirmedAt`) |
| BoD | `bod` | A BoD tag staff set or confirmed |
| A division | `program-development`, `media-creative`, `technical`, `community-external`, `secretary-treasurer` | A confirmed Core Team or BoD tag with that division |
| Verified | `verified` | Every active member who finished onboarding, the same accounts as Member (#630) |
| Tech League | `league` | Anyone in a Tech League team this season (`leagueSeason`) that hasn't withdrawn, member or not |
| TL · Software Development, TL · UI/UX, TL · Business Plan | `league-software`, `league-uiux`, `league-business` | The same, by the team's category |
| Flag Hunter | `flag-hunter` | Every active account that solved the flag task `join-our-discord-server` (#967). Only gdgoc-api gives it: Convex doesn't read the solve, so never add this key to a Convex deployment |

A tag a member chose themselves before #156, never confirmed, gives Member only. A participant who isn't a member gets the league roles only. A deactivated account holds no managed role. The rules are `wantedRoleKeys` in `src/lib/discord-roles.ts`; `discordRoles.roleFactsOf` reads the facts they take, which the bot API's status look-up reads too ([BOT_API.md](BOT_API.md)). The league roles open the private category channels set up in Discord by hand on 7 December 2026 (announcements and diskusi per category); the site creates no channel for them.

**When.** Each of these asks for a sync of that member, which starts at once:

- the server join succeeds, so a member who links Discord gets their roles as they land in the server;
- onboarding finishes, for a member who linked Discord on the community screen;
- staff set or confirm the community tag (`dashboard.setMemberType`);
- staff deactivate the account, which takes every managed role away, or reactivate it, which gives them back (`dashboard.setActive`);
- Tech League (#630): creating or joining a team (`league.create`, `league.join`); leaving, a captain's removal, a confirmed member withdrawal and account deletion, which all go through `league.removeRow`, including a team deleted with its last member; and, for every member of the team, a category change (`league.changeTrack`) and a confirmed team withdrawal (`leagueWithdrawals.decide`). A captain hand-over changes no role and asks for none;
- a correct flag for the task `join-our-discord-server` (#967), under any slug the task has had. Other flag tasks change no role;
- the link goes, by unlink or account deletion, which takes every managed role away (below).

**How.** `discordRoles.sync`, a Convex action, reads the member's roles with [Get Guild Member](https://discord.com/developers/docs/resources/guild#get-guild-member), then gives or takes away only the managed roles that differ, removals first, one [Add](https://discord.com/developers/docs/resources/guild#add-guild-member-role) or [Remove Guild Member Role](https://discord.com/developers/docs/resources/guild#remove-guild-member-role) call each. It never sends the whole role list, so a role staff give by hand during a sync survives. The server's audit log shows each change with the reason "Sinkronisasi peran dari website GDGoC IPB". A run reads the member as they are when it starts, so two runs for one member never overlap: a change while one runs asks for one more run after it.

**Rate limits and failures.** Role sync uses the same five retries as the join, including the one-hour cap per 429. Any other refusal is kept in Indonesian on the link while the other changes still run: for example a bot without Manage Roles or below a managed role (403), a role ID the server doesn't have (10011), or a member who has left the server (10007). The link keeps the managed roles the member held after the last sync, when it finished, and its error, which the next successful sync clears.

**After a link goes.** Unlinking and account deletion (`discordLinks.removeLink`) leave the member in the server but take the managed roles off. The link is gone by then, so a `discordRoleRemovals` row holds the Discord ID alone until `discordRoles.removeRoles` has taken them off, with the same retries; a failure stays on that row with its reason. Nothing needs taking off from someone no longer in the server. If the same Discord account is linked again and is in the server before the removal runs, the new link gets a sync instead; a new link not in the server yet still has the old roles taken off. While `DISCORD_ROLE_IDS` is malformed, the row waits with the reason, and the reconcile does it once the value is fixed. A sync that was giving roles while the member unlinked asks for another removal when it ends.

**Daily reconcile.** At 04:07 WIB, `discordRoles.reconcile` tries pending removals again (at most 200 a day), then syncs every linked member who is in the server, one a second, so a missed call or a managed role changed by hand in Discord heals within a day. A change on the site moves a member's waiting run up.

**Turning it on.** A member's first sync, and the first reconcile, make Discord match the site: a managed role given by hand stays only where the site agrees. Before setting `DISCORD_ROLE_IDS` on production, confirm the tag of everyone who holds Core Team, BoD or a division role in Discord, or they lose it, and expect a linked account that hasn't finished onboarding to lose Member. A gentle start is `member=…` alone, then the other roles once tags are confirmed.

<a id="turning-a-key-on"></a>**Turning a key on.** Only linked accounts in the server are ever touched, so who would lose a role given by hand is knowable beforehand. `discordRoles:preview` takes a key and the role's ID, reads each linked account the site wouldn't give that role with Get Guild Member, and lists those who hold it in Discord (Discord ID and username), plus any it couldn't read. It changes nothing and works while `DISCORD_ROLE_IDS` is unset or lacks the key. Run it where the key is about to go, with the self-hosted variables loaded for production:

```sh
pnpm exec convex run discordRoles:preview '{"key":"league","roleId":"1570610827721973821"}'
```

Expect `league` to list linked judges, mentors or staff given Tech League by hand, and `verified` linked accounts given Verified by hand that aren't active members who finished onboarding, such as a participant who isn't a member. Someone who never linked Discord keeps every role. Give them another role first, or accept that they lose it, then add the key.

**A new key needs its code first.** A key the running code doesn't know turns the whole map off, so every role stops syncing. Release the code to the API and its worker before adding the key to `DISCORD_ROLE_IDS`, and take the key out before rolling back to code without it.

On gdgoc-api the preview is `bun tools/discord-preview.ts <key> <roleId>`, and a new `DISCORD_ROLE_IDS` applies when the API and the worker restart.

**Changing the map.** A new `DISCORD_ROLE_IDS` applies at once, and each member's roles follow at their next sync, at the latest the next reconcile. A role taken out of the map stays on the members who hold it, since the site no longer touches it: remove it in Discord by hand if it should go. A malformed value turns the whole sync off rather than managing some roles by a guess, and staff pages say why.

## Data

`discordLinks` holds one row per linked account, member or Tech League participant: the Discord user ID, the username (from Discord on the first sync), when it was linked, the server join status, how many join attempts were made, the last successful sync, and the last error. For the role sync it also keeps the managed roles the member held after the last sync, when that sync finished, its last error, and the run scheduled or running. Account triggers in `convex/auth.ts` write and remove it in the same transaction as Better Auth's account row, so the two never disagree. Staff views and the role sync (#243 to #245) read this table, never Better Auth's. A search index on the username (`search_username`) lets Gogo's pengajar search find a member by their Discord name (#673).

- **Unlink.** "Putuskan" (`discord.unlink`) removes the row and Better Auth's Discord account together. The member stays in the server without the roles the site manages.
- **Deletion.** `dashboard.deleteAccount` removes the row (counted as `discordLinks`) and the Discord account with the other Better Auth accounts, and the managed roles come off as on unlink.
- **Link tries.** `discordLinkTries` keeps one row per account that started a link: its token bucket (tries left and when), nothing else (#329). `dashboard.deleteAccount` removes it, uncounted.
- **Pending removals.** A `discordRoleRemovals` row keeps only a Discord ID, from the unlink or deletion until the managed roles are off, usually seconds; while Discord refuses, until the daily reconcile succeeds.
