# 0024. Staff view the site as a member or a role, read-only, for up to an hour, with a logged reason

- Status: Accepted (Aldio, Web Tech, 8 December 2026)
- Date: 2026-12-08
- Links: #801 (E19), #802–#806, #810

## Context

Incidents reach Web Tech as "it doesn't work for me": a sign-in that fails, a payment that fails, a page that times out. Settling one means seeing what that person sees: the states, refusals and empty lists their account gets on the member dashboard and on Tech League. Until now the only way was to ask for screenshots. Aldio (Web Tech) asked on 8 December 2026 for a "view as" like Discord's "View server as role", for a role or a specific account.

Showing the site as someone else is the most sensitive thing the platform can do. Members include SMA and SMK students under 18, and a participant's own pages show their school, contacts and registration documents. A view must therefore never let staff act in someone's name, never open more than the viewer could open as themselves, and always leave a trace.

Roles and permissions are already data (ADR 0023): a catalog of keys in code, roles in the database, `requirePermission` on every staff function, and owners from the environment holding every key. One Better Auth session covers www and the league, because `AUTH_COOKIE_DOMAIN` puts its cookie on the parent domain (ADR 0008).

## Decision

- **Who.** A new key, `impersonate.view` ("Lihat sebagai"), in the Akses group, marked as showing personal data. Owners hold it as they hold every key. It is not in the Admin system role, and owners can give it to a role on Peran like any other key.
- **Whom.** Any account: a member, a Tech League participant who is not a member, or an account stuck before onboarding (the sign-in incidents). Or a role, which shows the viewer's own account holding only that role's keys, as Discord does. Or "Member tanpa peran", the viewer's own account with no keys.
- **No escalation.**
  - Nobody views as an owner, or as themselves.
  - Viewing as a role needs every key the role carries; viewing as an account needs every key that account holds now. The refusal names the keys.
  - The same check runs again on every call, not only at the start. The view stops showing the member as soon as the viewer loses the key or the member gains a key the viewer lacks, and ending it then is logged as "revoked". Owners hold every key, so for them this recheck reads nothing more.
- **Read-only, on the server.** While a session views as someone, every public mutation and action is refused, except ending the view and opening a file. Nothing is sent, decided, paid, uploaded or edited in someone else's name. It is enforced in three places:
  1. Every public `mutation` and `action` is built from `convex/functions.ts`, which checks the session's view before the handler runs. A test fails on any public write built from Convex's own builders; only `viewAs.stop` is, and the three file downloads use the builder for opening files.
  2. `dashboardAccess`, which every access helper builds on, refuses inside any mutation while a view runs. This covers the internal mutations an action calls with the caller's identity.
  3. The browser's Convex client refuses writes before sending them, so a control the page doesn't mark fails with the same message.

- **Opening files is the one exception** (#810). A failed upload or a rejected document is often the incident itself, so staff may open, during a view, the Tech League files the viewed account can open: works, registration documents (often a minor's ID card) and withdrawal statements.
  - The check runs as the viewed account, or for a role view as the viewer holding only that role's keys, so it opens nothing the viewer couldn't open as themselves.
  - Every open during a view is logged, the member's own files included, under the real staff account and never the viewed one. The row carries the view (its id, the member or role), so Riwayat akses reads "… saat melihat sebagai …".
  - Download addresses are signed on the fly for five minutes and kept nowhere, so the log row is the record.
  - Files that come with a page as Convex storage addresses, such as assignment attachments and profile photos, show as they do on any visit and aren't logged per open.
- **Accountability.**
  - Starting a view needs a reason of 10 to 300 characters, such as an incident or a ticket number.
  - Each start and each end goes in the access log (`viewAsStarted`, `viewAsEnded`) with the member or role, the reason and how it ended ("stopped", "expired" or "revoked"). Owners read it on Riwayat akses.
  - The viewer chooses 15, 30 or 60 minutes, 30 by default, and the log keeps the length. A view ends by itself when the time runs out, through a function scheduled when it starts. There is no extending: for more time, end the view and start a new one with a new reason.
  - The member is not notified. `/privasi` says that staff may view the site as a member to fix a problem, read-only and logged, and may open the member's files, which is logged too.
- **One place on the server.**
  - A `viewAs` table holds one row per Better Auth session that is viewing as someone: the actor, the mode, the account or role, the reason, the start and the end. The row is deleted when the view ends, and the log keeps the history.
  - The key is the `sessionId` inside the Convex token, so finding the row is one indexed read with no call to the auth component. The view covers both hosts, which share the session, and not the viewer's other devices, which have their own.
  - One resolver feeds `dashboardAccess`, and through it `requireMember`, `requirePermission`, `participantAccess`, `requireLeagueAccount` and `requireParticipant`, and the few functions that read the account directly. Queries see the member; the real actor stays on the result for the checks above.
  - Viewing as an account adds one account read (about 20 ms). Starting or ending a view changes a row every open query depends on, so the pages switch on both hosts at once.
- **UI.**
  - "Lihat sebagai" appears on a member's page and on a role's page, and a picker in the sidebar.
  - A banner sits at the top of every page that reads the account, on both hosts: who is shown, "Hanya baca", the reason, the time left and "Selesai".
  - Write controls stay visible but disabled, with a tooltip, so the page still looks like the member's.

## Consequences

- An incident can be reproduced as the member sees it, on both hosts, without asking for screenshots and without the member's password or device.
- A new public mutation or action must come from `convex/functions.ts`, or a test fails. Ending a view and opening one of the three kinds of file are the only writes allowed during one; a new kind of file to open during a view is a change to this decision.
- Pages that run a write on load, such as claiming cohort enrolments, see it refused during a view. They already treat a failure as "try again next load".
- Better Auth's own endpoints act on the signed-in account itself and are outside the guard. Signing out ends the session and with it the view. Linking Discord would link the viewer's own Discord, so the browser locks it during a view. Neither acts in the member's name.
- Without `AUTH_COOKIE_DOMAIN`, as in local development, each host has its own session, and a view applies only on the host where it started.
- What a role or a member could see is exactly what the viewer sees, including personal data on the member's own pages and the files they can open. The reason, the time limit and the log are the guard, which is why the key is owner-only by default.
