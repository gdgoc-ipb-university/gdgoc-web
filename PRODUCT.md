# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Chapter members.** Students of IPB University in GDGoC IPB. They work in the signed-in member dashboard (`/dashboard` on www.gdgocipb.com): assignments (Tugas), Apresiasi, their member card at the door, Tech Support requests, the Bogor Run leaderboard and their profile.
- **Tech League participants.** Active SMA/SMK (or equivalent) and D3/D4/S1 students anywhere in Indonesia, members of the chapter or not, in teams of two to four. Mostly on phones. On league.gdgocipb.com they sign in, form or join a team, the captain pays the fee, and the team hands in its work and follows the timeline in Dashboard Peserta (`/peserta`).
- **Chapter staff.** Owners, admins and the core team. They run members, cohorts such as GDGoC Catalyst, gatherings and attendance, the Tech League's teams, payments and works, and Gogo, from the staff parts of the member dashboard.
- **Partners and judges.** Sponsors and media partners who read the league's partner page and proposals, and judges who review the teams' works. The judges' tools are not built yet (#181).

## Product Purpose

gdgoc-web is GDGoC IPB's own platform: the community site with its campus landing, the member dashboard, and the host of Tech League, the chapter's national student competition (season 2026/27). Success means members do their chapter work in one place, league teams register, pay and hand in their work without staff stepping in, and staff run the chapter's programs from it.

## Positioning

- **One account, one home.** One Google sign-in carries a person across the chapter site, the member dashboard and Tech League.
- **Built by the chapter.** The chapter's own Web Tech team makes and runs it; the platform is itself evidence of what members build.
- **Runs the chapter.** It is the operations backbone: programs, assignments, attendance and the league run through it, connected to Gogo, the chapter's Discord bot.

## Operating Context

- The interface is in Indonesian.
- Sign-in is Google only. A first sign-in goes through onboarding (members) or the participant profile (league).
- Members and participants mostly use Android phones on mobile data; staff also work on laptops.
- Member cards carry a QR code scanned at the door of chapter gatherings.
- The chapter's Discord server is where members talk; Gogo answers there and reads the platform's data.
- Program & Development (P&D) decide every Tech League rule, date and figure in their guidebooks. Fees are paid through Ngonlenin (QRIS or virtual account).
- Staging runs at gdgocipb.space with switches that open league steps early for testing; production releases only on the maintainer's word.

## Capabilities and Constraints

- One Next.js app serves both hosts (www.gdgocipb.com and league.gdgocipb.com) on a self-hosted Convex backend.
- Tech League dates, prices and what each category hands in live in config (`src/lib/tech-league.ts`, `src/lib/league-submission.ts`) and follow P&D; the interface reads them and never states its own. Season 2026/27: registration 7 December 2026 to 4 January 2027, works 21 December to 6 January, final 17 January, awarding 30 January.
- Participants only ever see their team's invite code; the internal team code stays with staff and judges.
- Dashboard Peserta has five sections named as P&D's guidebooks name them: Status Tim, Pendaftaran, Dokumen, Karya, Bantuan.
- The site has a motion switch, and every animation also respects the system's reduced-motion setting.
- Undecided or not built yet: registration documents and staff verification (#520), the Bantuan contacts (#521), the eligibility wording across the site (#522), judging (#181), finals (#182), prize amounts, judges and the awarding venue.

## Brand Commitments

- **GDG on Campus brand.** The chapter is "GDGoC IPB", a Google Developer Groups on Campus chapter, with its logo and the four Google colours.
- **Pixel-art world.** Illustrations come from the chapter's GDGOC 26/27 Figma file, with Gogo, the chapter's mascot. Art is exported from Figma, never redrawn or generated.
- **Tech League has its own identity.** Its lettermark, lockup (`public/league/logo/`) and season theme sit apart from the chapter's look, with "GDGoC IPB" as attribution.

## Evidence on Hand

- Figma exports of the pixel art, mascot poses, places and scenes, and the Tech League lettermark and lockup as SVG.
- P&D's guidebook drafts for the three categories (Software Development, UI/UX Design, Business Plan) and their timeline.
- The league's sponsorship and media partner proposals (PDFs on the partner page).
- None yet: testimonials, past-season results, prize amounts, judges. Do not invent them. The league home shows one real number, how many teams there are in all (every team of the season, as the staff page counts them, #854, #867), read from the data and never typed in.

## Product Principles

1. **One home.** A person moves between the chapter and the league without proving who they are again or losing their place.
2. **P&D's word is the source.** Every rule, date and figure comes from config fed by P&D, never from the interface.
3. **The phone in a hand is the bar.** The least-equipped participant, on a phone at 360 px on mobile data, must finish the task.
4. **Honest states.** A section that is not ready says what it will hold and when; nothing offers an action that does nothing.
5. **Craft is part of the message.** The platform is the chapter showing what it builds.

## Accessibility & Inclusion

WCAG 2.2 AA; usable at 360 px wide with no sideways scrolling; complete with motion off.
