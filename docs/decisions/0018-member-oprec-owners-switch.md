# 0018. Member oprec is an owners' switch, closed by default, with a Tech League exception

- Status: Accepted
- Date: 2026-12-01
- Links: #464

## Context

A person becomes a member by finishing the kenalan after Google sign-in, and until now the site took that at any time. The chapter takes members in batches: the 2026/27 intake ran 10–30 November 2026, and batch 2 is planned for around February. Opening and closing intake in code would take a release each time.

Tech League (registration 7 December 2026 to 6 January 2027) is national and every teammate needs a completed kenalan, so closing intake must not close the league.

## Decision

- The member oprec is one Convex row, `memberOprec`: `open`, an optional public message of up to 200 characters, and who changed it and when. Only owners change it, from the Anggota page, and each change goes in the access log. Admins can't change it.
- With no row the oprec is closed, so a deployment is closed until an owner opens it.
- The server refuses the save that first completes a kenalan while the oprec is closed (`OPREC_CLOSED`). Earlier screens, completed profiles and profile edits are never gated. Owners are always let in, so they can't lock themselves out of the switch.
- The exception is Tech League's path: Daftar and team invite links send new members to `/onboarding?next=league`, and onboarding passes `via: "league"` with each save. While Tech League's team registration is open (the same window and the same `LEAGUE_TEAMS_OPEN` flag that `league.create` uses), that completion is let in and the profile is marked `joinedVia: "league"`, whether the oprec is open or not.

## Consequences

- Opening batch 2 is a switch on Anggota, with no release. Pages that read the state on the server show a change within a minute.
- `next=league` is a soft signal: during the league window anyone can add it to the URL and finish the kenalan. That is accepted: they become a normal member with the league mark, which staff can see and filter on Anggota.
- After the league window, the league path is a normal kenalan again: refused while the oprec is closed.
- A Catalyst invitation is not an exception yet. Catalyst is on hold; when it gets dates, accepted participants will need the oprec open or an exception of their own.
- Gogo reads the state from `GET /bot/v1/member-oprec`.
