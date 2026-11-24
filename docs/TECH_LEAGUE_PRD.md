# Tech League platform: product requirements

- Status: Draft for review
- Season: 2026/27, on Program & Development's timeline of 11 November 2026 (#222)
- Date: 2026-11-24
- Owners: Web Tech (Aldio) for the platform; the Director of Program & Development for the competition and its rules
- Links: epic #33; #179, #183 and #192 (shipped); #180, #181, #182 and #245 (open); [ADR 0008](decisions/0008-league-subdomain-one-app-shared-login.md)

This document says what `league.gdgocipb.com` must do for participants, voters, judges and the committee from now until the season closes, and in what order it ships. Where the competition's rules are not settled yet, it takes a working decision so the platform can be built, and lists it in [Decisions taken in this draft](#12-decisions-taken-in-this-draft) for Program & Development and the Lead to confirm or change. Competition rules stay theirs: this document only says how the platform carries them.

Priorities: **P0** ships this season by its milestone, **P1** ships this season if time allows, **P2** waits for a later season.

## 1. Summary

Tech League is the chapter's flagship competition: national, paid, and team-based, in three tracks (Software Development, UI/UX Design, Business Plan). A team of 2 to 4 sends one final work and a poster by 6 January 2027, external judges pick five finalists per track, the finalists pitch online on 17 January, the public picks a favourite per track, and winners are celebrated offline on 30 January.

The committee is 8 to 10 people, fully online, with no mentors and one helpdesk. The platform's job is to make the competition run itself: every participant should always know where their team stands and what to do next without messaging anyone, every submission should arrive intact and on time, and every committee task that repeats per team (screening, sheets, certificates) should be a button, not a spreadsheet session.

## 2. Where it stands today

Shipped on the league host (README, "Tech League"; [DASHBOARD.md](DASHBOARD.md#tech-league-teams)):

- `league.gdgocipb.com` (staging `league.gdgocipb.space`), served by this app with one login shared with the chapter site (ADR 0008).
- A landing with the three tracks, the registration state for the current date, the full timeline by phase, and a FAQ.
- `/daftar`: Google sign-in, member onboarding on the main site, then create a team or join one with an invite code or link, confirmed before joining. Captains share, replace, hand over, remove, rename and change track.
- Staff: every team at `/dashboard/tech-league` with a CSV, and the import of Program & Development's registration form results, matched by the captain's email.

Not built yet: submissions (#180), the judging sheet (#181), finals, passes and certificates (#182), Discord team channels (#245), the favourite vote, announcements, and any theme. Issues #180 to #182 still carry the dates of 4 November and are updated to section 6 once this document is accepted.

## 3. Goals, non-goals and measures

**Goals**

1. A team can go from "I saw a poster" to "registered and working" in one sitting on a phone.
2. No submission is lost, late by the platform's fault, or disputed for lack of evidence.
3. Participants answer their own questions from their team page and the FAQ; the helpdesk gets the rest.
4. Judges get anonymous, complete, openable work without logging in anywhere.
5. Every repeated committee task per team is automated: screening checks, the judging sheet, ranking, certificates.
6. The league looks like GDGoC IPB (pixel, Google colours) and carries a season theme that can change without a redesign.

**Non-goals this season**

- Payment inside the platform; registration and payment stay on Program & Development's form (D7).
- A judge portal; judges score on a Google Sheet (#33, decision 4).
- Mentoring, office hours, progress meetings, written feedback for every team, a separate Discord server or LMS. Program & Development's operating rules for the committee cut these on purpose.
- English-language pages. Participant pages are in Indonesian (D3).

**Measures**

| Measure | Target | Read from |
| --- | --- | --- |
| Teams formed, then registered and paid | 100 paid teams, the committee's planning figure; the chapter KPI minimum is 60 | Staff page |
| Teams that form and then submit | At least 70 percent of paid teams | Staff page |
| Lost or corrupted submissions | Zero | Receipts against storage |
| Platform incidents in the last 4 hours before a deadline | Zero minutes down | Incident channel |
| Helpdesk questions per registered team | Under 0.5 | Helpdesk form count |
| Rows in the judging sheet after the deadline | All final submissions within 1 minute each | Sheet sync status |
| Certificates issued after results | Within 24 hours, for every eligible member | Staff page |

## 4. People and what they come to do

| Who | Comes to | Signs in |
| --- | --- | --- |
| Visitor | Learn what Tech League is, the tracks, prices, prizes, dates and rules; decide to join | No |
| Captain | Form the team, invite teammates, register and pay, submit, confirm as finalist; the committee's one contact | Yes |
| Teammate | Join with an invite, see the team's status, upload drafts, submit if needed | Yes |
| Voter | Vote for a favourite finalist per track, share a finalist's poster | Yes, Google only, no onboarding (D15) |
| Judge | Open anonymous work from the sheet, score it there | No |
| Committee staff | Import registrations, screen submissions, run the sheet, confirm finalists, run the final, issue certificates | Yes, staff |
| Media & Creative | Supply the season theme, post announcements to Instagram | Staff for announcements |

## 5. Principles

These come from how the better competition platforms work (section 14) and from the committee's own rules.

1. **One status, one next step.** The team page always shows where the team is in the season and the one thing to do next, with its deadline. The landing's main button changes with the visitor's state, the way Devpost's "Join hackathon" becomes "Enter a submission".
2. **Self-serve before support.** Every question a team would message the committee about ("are we registered?", "did our file arrive?", "are we finalists?") is answered by a status on the page, with when it was last updated.
3. **Check early, not at screening.** Format, size, page count and missing items are checked when the team uploads, so screening rarely rejects anyone for things a machine could have caught.
4. **Evidence for every submission.** A receipt with the time, who submitted, and each file's SHA-256, kept for every version.
5. **Deadlines in one time zone, said plainly.** Every deadline carries a day, a date, an hour and "WIB", and the page adds the visitor's local time when it differs (participants come from WITA and WIT too).
6. **The theme lives at the edges.** The hero, dividers, empty states, the gallery, certificates and passes carry the season theme; forms and the submission flow stay plain and legible.
7. **Built for phones.** Every participant flow works at 360 px wide, including uploads.

## 6. Season timeline and platform states

Dates are Program & Development's timeline of 11 November, as the site shows it. Hours are this draft's (D9, D13, D15).

| When (WIB) | Platform state | Main button, signed out / signed in |
| --- | --- | --- |
| Now to Sun 6 Dec 2026 | Landing, rules and rubric; teams can already form (D6) | Daftar / Bentuk tim |
| Mon 7 to Wed 9 Dec | Registration opens, early wave price | Daftar / Selesaikan pendaftaran |
| Thu 10 Dec to Mon 4 Jan 2027 | Regular wave | Same |
| Mon 21 Dec | Submission uploads open; the list of what to submit shows from 7 Dec | Kumpulkan karya |
| Tue 5 to Wed 6 Jan | Extension wave | Same |
| **Wed 6 Jan, 20.00** | Submission deadline; new registrations, joins and leaves close with it (D9) | Lihat tanda terima |
| Thu 7 to Tue 12 Jan | Screening by 7 Jan 12.00, then judging on the sheet | Karya sedang dinilai |
| Wed 13 Jan, 12.00 | Finalists announced; favourite vote opens | Finalis: Konfirmasi / others: Lihat finalis |
| Thu 14 Jan, 12.00 | Finalist confirmation closes; reserves until 18.00 (D13) | |
| Thu 14 Jan, evening | Technical Meeting for finalists | |
| **Sat 16 Jan, 20.00** | Pitch deck deadline | |
| Sun 17 Jan | Online final, three tracks at once | Jadwal final |
| Wed 20 Jan | Vote closes 12.00; results that evening; certificates | Lihat hasil / Unduh sertifikat |
| Sat 30 Jan | Offline awarding, check-in with the finalist pass | |
| Feb onward | Winners' gallery; files kept until 30 June 2027 (D18) | Lihat pemenang |

The season's dates and hours live in `src/lib/tech-league.ts`, so a change from Program & Development is one pull request, and every page reads the state from them.

## 7. Pages on the league host

| Path | For | Priority |
| --- | --- | --- |
| `/` | Landing: status button, tracks, prices, timeline, prizes and judges once set, FAQ, latest announcements | P0 (exists, extended) |
| `/kategori/<track>` | Per track: the challenge, what to submit, the rubric summary, judges | P1 |
| `/daftar` | Sign-in, onboarding hand-off, invite confirmation; signed in, the team home (8.5) | P0 (exists, extended) |
| `/daftar/karya` | The team's submission: draft, checks, preview, submit, receipts | P0 |
| `/daftar/final` | Finalist confirmation, pitch deck, final schedule, pass | P0 |
| `/finalis` | Finalists by track, posters, and the favourite vote while it is open | P0 |
| `/pengumuman` | Announcements, newest first | P1 |
| `/hasil` | Winners and favourites; later the season gallery | P0 for results, P2 for the gallery |
| `/sertifikat/<id>` | Public check that a certificate is genuine | P0 |
| `/berkas/<token>` | Judges' file links from the sheet (#181) | P0 |

Member pages (`/dashboard`, `/onboarding`) stay on the main host, as ADR 0008 set.

## 8. Requirements by journey

### 8.1 Discover

- **P0** The main button follows the visitor: signed out "Daftar"; no team "Bentuk tim"; team not registered "Selesaikan pendaftaran"; registered "Kumpulkan karya"; submitted "Lihat karya tim"; then the selection, finalist and result states of section 6.
- **P0** Prices per wave, with the current wave and when it ends ("Harga gelombang awal berlaku sampai Rabu, 9 Desember"). Hidden until Program & Development sets the amounts.
- **P0** A countdown to the next deadline, in WIB, with the local-time hint.
- **P0** Links to the guidebook, the rubric and the helpdesk (`guidebookUrl`, a new `rubricUrl` and `helpdeskUrl` in `src/lib/tech-league.ts`).
- **P0** Per track: the one-paragraph challenge and what to submit (8.6), so a visitor sees the work before paying.
- **P1** Prizes and judges sections, hidden until set.
- **P1** How many teams have formed per track, shown only from 20 teams, so an early page never looks empty.
- **P1** Track pages (`/kategori/<track>`) with the rubric written out on the page, not only in a PDF, and the latest three announcements on the landing.
- **P1** A dated list of guidebook changes, posted as announcements, so a rule change is never silent.

### 8.2 Account and profile

- **P0** Every team member has their own account and completed profile, not only the captain (D4). This answers #33 open decision 2 and is what certificates, receipts and the Discord channel need.
- **P0** Onboarding started from the league reads as a participant profile ("Lengkapi profil peserta") and returns to the league. Living in Bogor is not required for Tech League (D5); `/bergabung` keeps its wording for chapter activities.
- **P0** Before certificates are issued, each member sees "Nama di sertifikat" with their profile name and can fix it until results day.
- **P0** The captain gives a WhatsApp number only when confirming as a finalist, for final-day emergencies (D14). No phone numbers are collected before that.

### 8.3 Team

Exists: create, join by invite code or link with confirmation, hand over, remove, leave, rename, change track until the first submission, 2 to 4 members (`leagueTeamSize`).

- **P0** Teams can form before registration opens (D6), so day one is about paying, not forming.
- **P0** The roster locks at the submission deadline: no joining, leaving, removal or renaming after it.
- **P0** "Bagikan undangan" opens the phone's share sheet, with a WhatsApp option carrying the invite link and a ready line of text.
- **P0** "Belum punya tim?" points to a `#cari-tim` forum channel in the chapter's Discord server, where people look for teammates themselves (D8). The committee does not match people.
- **P1** Discord role and private channel per team (#245).
- **P2** A teammate board on the league itself.

### 8.4 Registration and payment

This season registration and payment stay on Program & Development's Google Form, and staff import the results (D7, exists).

- **P0** Registration is a step on the team home with three states: "Belum terdaftar", "Menunggu verifikasi pembayaran" (imported, not paid), "Terdaftar" (paid).
- **P0** Only the captain gets the form button, and the link prefills the team name and the captain's email (`entry.<id>` parameters), so the import matches by email. Teammates see "Kapten timmu yang mendaftarkan tim".
- **P0** The step shows when staff last imported ("Diperbarui Senin, 7 Desember, 21.00 WIB"). Staff import at least once a day during registration.
- **P2** Registration questions and payment proof inside the league with a staff verification queue, replacing the form; a payment gateway only once the chapter has a merchant account.

Which wave a team pays, and whether the fee is per team or per person, are Program & Development's rules (section 13).

### 8.5 Team home

The signed-in `/daftar` becomes the team's home for the whole season.

- **P0** A step list: Profil, Tim, Pendaftaran, Karya, Seleksi, Final, Sertifikat. Each step shows its state and deadline; the first unfinished one is open, with its action. Finished steps collapse to one line.
- **P0** A "Langkah berikutnya" card at the top: the one action, its deadline and the countdown.
- **P0** Every member sees everything. Any member can upload and submit, not only the captain, so a team is not stuck when the captain is offline on deadline day; the receipt names who submitted (D10).
- **P0** Every state reads from the server; nothing is cached in the browser past a reload.

### 8.6 Submission

Builds #180. What each track submits is this draft's proposal (D11); Program & Development confirms it in the guidebook.

| Item | All tracks | Software Development | UI/UX Design | Business Plan |
| --- | --- | --- | --- | --- |
| Title and a summary of up to 280 characters | Required | | | |
| Deck: PDF, at most 10 pages and 20 MB, no team name, campus or logo | Required | | | |
| Poster: PNG or JPG, 1080 × 1350, at most 5 MB, for the favourite vote | Required | | | |
| Repository link, public or shared with an account the guidebook names | | Required | | |
| Demo: a running app or a video of up to 3 minutes | | Required | Optional walkthrough video | |
| Figma prototype link, viewable by anyone with the link | | | Required | |
| One supporting link (model, sheet, prototype) | | | | Optional |

- **P0** The list of what to submit shows on the team home from 7 December; uploads open on 21 December.
- **P0** Checks on upload, before anything is saved as final: file type by content, size, the deck's page count, the poster's dimensions, and the shape of each link (for example a `figma.com` link for the prototype). A failed check says what to fix ("Dek berisi 12 halaman. Maksimal 10.").
- **P0** The draft saves as the team works. Files upload straight from the browser to storage with progress, and can be replaced.
- **P0** "Pratinjau seperti juri" shows exactly what a judge receives: the files under their anonymous names and the fields, with no team name.
- **P0** "Kumpulkan karya" opens a summary with two checkboxes, "Dek tidak memuat nama tim, nama kampus, atau logo" and "Kami sudah membaca dan mengikuti guidebook", stored with the time, then submits. The server checks the deadline on its own clock, the team's version and that every required item is there, in one transaction; a retry never submits twice.
- **P0** A team can submit again to replace its work until the deadline. The latest final submission counts, every version is kept, and each has its own receipt (D12).
- **P0** The receipt: time in WIB, who submitted, each file's name, size and SHA-256, the links, and a receipt number, shown to every member and saved as a PDF.
- **P0** The deadline is Wednesday 6 January 2027, 20.00 WIB (D9). Uploads started before it may finish and be submitted until 20.15; after that the page is read-only.
- **P0** Banners on the team home at 7 days, 3 days, 1 day and 3 hours before the deadline for teams that have not submitted.
- **P0** Rate limits on upload URLs and submitting, and a load test of 300 teams submitting within 30 minutes with uploads, with no errors or lost work.
- **P0** Files go to a private Cloudflare R2 bucket through short-lived signed URLs (#33, proposal 1). If R2 cannot be enabled by 14 December, files go to the self-hosted Convex deployment's file storage, which no longer has Convex Cloud's 1 GB cap ([ADR 0010](decisions/0010-convex-production-self-hosted.md)) (D17).
- **P1** A warning, not a block, when the deck's text contains the team's name or the captain's campus.
- **P1** A server-side check that each link opens without a login.

### 8.7 Screening and judging

Builds #181. Judges never sign in.

- **P0** Screening per submission on the staff page. Automatic: on time, format and size, required items, team registered and paid, 2 to 4 members. By hand: no team name, campus or logo in the deck. The result is "Layak" or "Tidak layak" with a reason the team sees on its home. Screening is done by Thursday 7 January, 12.00.
- **P0** Each final submission upserts a row in the judging sheet within a minute, keyed by team code, with links to `/berkas/<token>` (unguessable, revocable, no account needed). A scheduled retry catches failed writes; the staff page shows the sync state. A CSV or XLSX export per track is the fallback.
- **P0** "Impor nilai" reads the score tab, ranks each track, and shows the result with ties marked; staff confirm five finalists and the reserve order per track.
- **P0** The rubric is public from the day registration opens.
- **P0** While judging runs, the team home says "Karya sedang dinilai. Finalis diumumkan Rabu, 13 Januari."
- **P1** Early check: teams that submit by Wednesday 30 December are screened in the following days and see "Layak" or what to fix, while they can still replace their work.
- **P1** The import can even out strict and lenient judges by ranking each judge's scores, if Program & Development chooses it. A judge who recognises a team marks the row, and it moves to the track's third judge.
- **P1** After results, each team that passed screening can see its own average per criterion, if Program & Development switches it on. No written feedback (competition rules). None of the platforms studied shows teams their scores, so this would set Tech League apart.
- **P2** A judge portal.

The team code stays internal throughout: participants never see, type or write it (#192).

### 8.8 Finalists and the final

Builds #182, on the dates of section 6.

- **P0** On 13 January at 12.00 the team home shows the result of the preliminary round, and `/finalis` lists each track's five finalists with team name, title and poster. Anonymity ends at the announcement (D16).
- **P0** The captain confirms by 14 January, 12.00: attendance, who presents, and a WhatsApp number for the day. A finalist that does not confirm in time is replaced by the next team in the reserve order, which has until 18.00.
- **P0** The Technical Meeting link shows only to finalists, and its recording within two days.
- **P0** Pitch deck upload by Saturday 16 January, 20.00, reusing the submission intake. The work submitted on 6 January cannot change.
- **P0** Each finalist sees its room, slot, presentation and question lengths, the meeting link (from 16 January) and the technical check time.
- **P0** Final scores come back through the sheet and the same import, weighted 60 percent work and 40 percent pitch (competition rules).
- **P1** A printable finalist pass in the CR80 card system, with a QR checked at the awarding through the gathering check-in ([ADR 0005](decisions/0005-member-card-for-chapter-gatherings.md)).

### 8.9 Favourite vote

The timeline has a favourite vote on the finalists' posters. This draft runs it on the league instead of Instagram likes (D15).

- **P0** Open from Wednesday 13 January, 12.00 to Wednesday 20 January, 12.00, on `/finalis`.
- **P0** Voting needs a Google sign-in, not onboarding, as Bogor Run scores do. One vote per account per track; a voter can move their vote until the close. Members of a finalist team cannot vote in their own track.
- **P0** Counts stay hidden until the vote closes, so early leads do not snowball.
- **P0** Each poster has its own link with the poster as its preview image, for teams to share on Instagram Stories and WhatsApp.
- **P0** Staff see votes by account age and burst, and can void votes they judge fraudulent before publishing; the rule is written in the guidebook in advance.
- **P1** The share link opens straight to the vote for that poster.

### 8.10 Results, certificates and the awarding

- **P0** On 20 January, `/hasil` and each team home show the winners per track and the favourite per track.
- **P0** Certificates for every member of every team that submitted (competition rules), in variants: Peserta, Finalis, Juara 1, 2 and 3, Juara Favorit. Drawn as PDF in the browser with the existing PDF writer, each with a QR to `/sertifikat/<id>` that confirms it.
- **P1** The awarding on 30 January: venue and time on the finalists' homes, the pass, and check-in at the door.
- **P1** Winners added to Apresiasi after the awarding.
- **P2** A season gallery of finalists' and winners' work, for teams that agree.

### 8.11 Announcements and help

The competition rules allow one announcement channel and one helpdesk.

- **P0** The helpdesk is Program & Development's form (`helpdeskUrl`), linked from the team home and the FAQ. The FAQ stops pointing to Instagram messages.
- **P0** The FAQ covers each step of section 6 and is updated at most twice a week, as the rules say.
- **P1** `/pengumuman`: staff write announcements in the dashboard; the league shows them, and the bot API exposes them so Gogo posts them to the server's Tech League channel. Instagram stays a copy made by Media & Creative.
- **P1** Email for the moments a team must not miss: joining a team, registration verified, submission receipt, screening result, finalist, results. Sent through Cloudflare's email service on the chapter's account, if it can be enabled.
- **P2** A helpdesk inside the league, captains only, on the Tech Support queue's pattern.

### 8.12 Staff

Exists: teams by track, status and registration, a CSV, the registration import.

- **P0** Submissions: each team's state, times, receipts, screening, the sheet sync state, and an export.
- **P0** Ranking, finalist confirmation and reserves; vote results and voiding; issuing certificates.
- **P0** Staff actions go to the existing access log.
- **P1** A "Tech League staff" permission for Program & Development members who are not admins, granted by owners like the Tech Support handler.
- Season settings (dates, hours, prices, links, theme) stay in code, changed by pull request, not in a settings screen.

## 9. Visual design: the pixel base and a season theme

The league keeps the chapter's pixel look and adds a theme that changes each season. The 2026/27 theme is not chosen yet, so this draft defines the slot and ships a placeholder (D2).

**The base, the same every season** ([DESIGN.md](DESIGN.md)): VCR OSD Mono for titles, Pixelify Sans for small accents, the body font for everything readable, JetBrains Mono for codes, times and countdowns; Pixelarticons; the Figma pixel object sets; hard pixel edges and stepped borders; the motion switch.

**Track colours, fixed:** Software Development blue `#4285F4`, UI/UX Design yellow `#FBBC05` (as a fill under dark ink), Business Plan green `#34A853`. Red is kept for errors and the final hours before a deadline. No state is shown by colour alone.

**The theme slot**, one module (`src/lib/league-theme.ts`) and one asset folder (`public/league/themes/<slug>/`):

| Part | What it is | Where it shows |
| --- | --- | --- |
| Name and tagline | The season's theme line | Landing hero, Open Graph image |
| Palette | An accent and its ink, a surface tint, checked for AA contrast in tests | Hero, dividers, highlights |
| Hero scene | A pixel illustration, PNG at 1× and 2× with nearest-neighbour scaling, an optional sprite loop that obeys the motion switch | Landing |
| Mascot | A sprite sheet with four poses: idle, waiting, success, error | Empty, waiting, success and error states |
| Pattern | A tile for section dividers and the gallery frame | Landing, `/finalis`, `/hasil` |
| Print frames | The certificate and pass borders | Certificates, passes |

Swapping the theme is one pull request that touches only these. Forms, the submission flow and the staff pages never take theme colours or art.

**Placeholder until the theme is chosen:** "Level Select", an arcade cabinet frame in the chapter's colours, continuing the landing's level-select program cards (#165). It ships with the registration opening so nothing waits for the theme.

**Brief to Media & Creative:** the six parts above, with sizes, by Monday 14 December to be live before the regular wave's promotion; any later date still works, since the theme swaps without other changes.

The league does not load the landing's 3D scene: its hero is a still image, so the page stays light on phones.

## 10. Quality bars

- **Accessibility:** WCAG 2.2 AA. Pixel fonts never carry body or form text. Keyboard and screen-reader paths for every flow; reduced motion respected.
- **Performance:** the landing's Largest Contentful Paint under 2.5 s on a mid-range Android phone on 4G; the submission page loads its PDF reader only when a file is chosen.
- **Time:** the server's clock decides every deadline. Pages say "Rabu, 6 Januari 2027, 20.00 WIB" and add "21.00 di perangkatmu" when the device is not on UTC+7.
- **Deadline days** (6 and 16 January, and the final on 17 January): no deploys from 48 hours before until the deadline passes; a backup form prepared and announced in the guidebook, opened by staff only if the league is down for more than 15 minutes; someone watching the incident channel and the backend logs for the last 4 hours.
- **Capacity:** 300 teams submitting within 30 minutes. Files bypass the backend; the self-hosted backend has no plan caps, so the limit is the VM, which the load test measures.
- **Security:** private storage, signed URLs that expire in minutes, revocable judge links, rate limits, files checked by content not by extension, no executable formats accepted.
- **Privacy:** `/privasi` and `/ketentuan` describe submissions, scores, votes and certificates before uploads open. Votes are deleted after results, keeping only counts. Submitted files are deleted on 30 June 2027, except winners' work that teams agreed to show (D18).

## 11. Delivery plan

Each milestone is a stack of pull requests under about 500 lines each, ready on staging before its release.

| Milestone | Staging | Released | Contents | Issue |
| --- | --- | --- | --- | --- |
| M1 Registration opening | Fri 4 Dec | Sun 6 Dec | Status button, prices, rubric and helpdesk links, participant onboarding copy, team home steps, prefilled registration link and import time, invite sharing, `#cari-tim`, theme slot with the placeholder | New, under #33 |
| M2 Submissions | Fri 18 Dec | Mon 21 Dec | Storage, draft, checks, judge preview, submit and replace, receipts, screening, staff table, `/privasi` | #180 |
| M3 Deadline readiness | Wed 30 Dec | Thu 31 Dec | Load test, deadline banners, runbook, backup form; freeze from Mon 4 Jan, 20.00 | #180 |
| M4 Judging | Wed 6 Jan | Thu 7 Jan, after 20.15 on the 6th | Sheet sync, judge links, export, score import and ranking | #181 |
| M5 Finalists and vote | Mon 11 Jan | Tue 12 Jan | Finalist states, confirmation and reserves, `/finalis`, the vote, pitch deck, final schedule; freeze from Thu 14 Jan, 20.00 to the end of the final | #182, new for the vote |
| M6 Results | Mon 18 Jan | Tue 19 Jan | `/hasil`, certificate names, certificates and their check | #182 |
| M7 Awarding and after | Wed 27 Jan | Thu 28 Jan | Pass and check-in, Apresiasi; the gallery in February | #182 |

If time runs short, P1 items drop first, then the vote falls back to Instagram (D15). M2 and M3 never slip: the deadline is fixed.

## 12. Decisions taken in this draft

Each is a working choice so the build can start. Confirming or changing one is a one-line reply; an accepted decision that later work could undo by accident gets an ADR.

| No. | Decision | Why | Confirm with |
| --- | --- | --- | --- |
| D1 | The league stays on `league.gdgocipb.com`. A themed domain, if wanted for posters, only redirects there | One login across both hosts needs both under `gdgocipb.com` (ADR 0008); another domain means a second sign-in and another OAuth origin | Aldio |
| D2 | Pixel base plus a swappable season theme; "Level Select" placeholder until the theme is chosen; fixed track colours | The look stays the chapter's while the theme is open; nothing waits on it | Aldio, Media & Creative |
| D3 | Participant pages in Indonesian only | The competition is national within Indonesia; one language halves copy work | Director P&D |
| D4 | Every team member has an account and a completed profile | Certificates, receipts and team channels are per person; already how teams work | Director P&D |
| D5 | Living in Bogor is not required for Tech League | The competition is national; `/bergabung`'s rule is about chapter activities | Lead |
| D6 | Teams can form before registration opens on 7 December | Moves the forming rush off day one | Director P&D |
| D7 | Registration and payment stay on Program & Development's form this season, with the import | Already built and matched; payment in the league needs storage and a verification queue that compete with submissions for the same weeks | Director P&D |
| D8 | Teammate search happens in a Discord forum channel, not by the committee | Zero committee load; the server already exists | Director P&D, C&E |
| D9 | Deadlines at 20.00 WIB (6 and 16 January), with a 15-minute grace for uploads already started; registration closes at the same moment | The committee is awake to handle trouble; a team that registers after the submission deadline could not submit | Director P&D |
| D10 | Any member can submit; the receipt names who did | A team is not stuck when its captain is offline | Director P&D |
| D11 | What each track submits, in the table of 8.6; deck as PDF only, not PPT | PDF opens the same for every judge and its pages can be counted on upload | Director P&D, Technical |
| D12 | Teams can replace their final submission until the deadline; the latest counts | Teams submit early and refine instead of all at the last minute; "no changes after the deadline" still holds | Director P&D |
| D13 | Finalists confirm by 14 January, 12.00; reserves until 18.00 | The Technical Meeting is that evening and must know who comes | Director P&D |
| D14 | The captain's WhatsApp is asked only at finalist confirmation | Least personal data; it is only needed on final day | Aldio |
| D15 | The favourite vote runs on the league, one vote per Google account per track, counts hidden until it closes on 20 January, 12.00 | Likes can be bought and are not countable; votes on the league bring visitors to it; Instagram is the fallback | Director P&D, Lead |
| D16 | Anonymity ends when finalists are announced | Finalists pitch live and the public votes on their posters | Director P&D |
| D17 | Files in Cloudflare R2, falling back to the self-hosted backend's storage | R2 downloads are free and keep judges' traffic off the VM; the fallback needs no new account | Aldio |
| D18 | Files deleted on 30 June 2027, except winners' work shown with consent | Ends with the chapter period; keeps no more than needed | Lead |

## 13. Open questions for Program & Development and the Lead

The platform reads these from config, so none blocks the build; each blocks the copy or a launch.

1. The price of each wave, and whether it is per team or per person (B2).
2. Who may enter: active students of any campus, which levels, and whether vocational school students can.
3. Team size: 2 to 4 is in the code; the old document said 3 to 5 (K4).
4. The prizes, including the favourite's.
5. The rubric per track and the judges, including Business Plan's (B1).
6. Whether the poster is judged or only used for the vote.
7. Whether links are allowed next to the deck, given the guidebook's "no attachments".
8. The preliminary window of six days, and who judges it (T2).
9. Final day: slot length, question time, and how three rooms run at once.
10. The awarding venue and how winners from outside Bogor take part (T3).
11. Who signs the certificates.
12. The season theme.

## 14. Platforms studied

Read on 24 November 2026 from public pages and help centres. Devpost's event pages and Kaggle's docs could not be fetched directly, so those come from their help centre and rules pages.

| Platform | What this document takes | Where |
| --- | --- | --- |
| [Devpost](https://help.devpost.com) | A main button that changes with the participant's state; submissions editable until the deadline with a history; a review notice for teams that submit early; one vote per account per project, counts never shown, likes not counted | 5, 8.1, 8.6, 8.7, 8.9 |
| [ETHGlobal](https://ethglobal.com/showcase) | Published judging criteria; a dashboard that shows each finalist its pitch slot; deadlines stated with their time zone; videos checked for length at upload | 8.6, 8.7, 8.8 |
| [Kaggle](https://www.kaggle.com/docs/competitions) | Rules accepted by every member; a dated team lock; the leader as the main contact | 8.3, 8.6 |
| [MLH organiser guide](https://guide.mlh.com) | Minimal personal data at registration; at least three judges per entry and ranking to even out strict and lenient judges; a check of winners before announcing | 8.2, 8.7 |
| Taikai, DoraHacks | No voting for your own team; an audit of votes before results | 8.9 |
| [COMPFEST](https://compfest.id), [Hology](https://hology.ub.ac.id), [Arkavidia](https://arkavidia.com), Gemastik | A countdown to the next deadline in WIB, early bird and extended waves, create-or-join on one page, a showcase with login to vote; and what to avoid, below | 6, 8.1, 8.3 |

What Indonesian student competitions often do, and what this document does instead:

- **Personal WhatsApp numbers as the helpdesk.** One helpdesk form and the FAQ (8.11).
- **No receipt**, so teams keep screenshots as proof of upload. A receipt per submission with each file's hash (8.6).
- **Rules only in a Drive PDF, FAQ answers missing, dates "TBA".** Rules, rubric and FAQ on the page, with dated changes (8.1, 8.11).
- **Finalists named only in a PDF letter or an Instagram post.** The team home changes, with a confirm button and its deadline (8.8).
- **Votes by social media likes, or free entry for sharing posts.** A vote on the league with sign-in and audit (8.9).
