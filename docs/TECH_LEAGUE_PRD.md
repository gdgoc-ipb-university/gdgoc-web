# Tech League platform: product requirements

- Status: Draft for review
- Season: 2026/27, on Program & Development's guidebook drafts as read on 5 December 2026 (#509), which replace their timeline of 11 November 2026 (#222)
- Date: 2026-11-24, updated 2026-12-01 with the decisions Aldio settled that day, and 2026-12-05 when the Lead confirmed D20 and again to follow Program & Development's guidebook drafts
- Owners: Web Tech (Aldio) for the platform; the Director of Program & Development for the competition and its rules
- Links: epic #33; #179, #183, #192 and #455 (shipped); #180, #181, #182, #245, #458 to #463 and #509 (open); [ADR 0008](decisions/0008-league-subdomain-one-app-shared-login.md), [ADR 0016](decisions/0016-production-on-mitya-and-aws.md), [ADR 0020](decisions/0020-league-payments-through-ngonlenin.md)

This document says what `league.gdgocipb.com` must do for participants, voters, judges and the committee from now until the season closes, and in what order it ships. Where the competition's rules are not settled yet, it takes a working decision so the platform can be built, and lists it in [Decisions taken in this draft](#12-decisions-taken-in-this-draft) for Program & Development and the Lead to confirm or change. Competition rules stay theirs: Program & Development decide every competition rule and figure, and where this document and their material differ, theirs wins. This document only says how the platform carries them. On 1 December 2026 Aldio (Web Tech) settled several of them: the league is open to non-members, teams form only from 7 December, teams register and pay on the league, and the league stays on the one Convex backend. Section 12 marks each change. On 5 December 2026 the document was brought in line with Program & Development's three guidebooks (Software Development, UI/UX Design, Business Plan) and their dashboard sheet. The guidebooks are still drafts, so their figures can change again; each decision they changed says "Changed 5 Dec 2026: per P&D's guidebook draft".

Priorities: **P0** ships this season by its milestone, **P1** ships this season if time allows, **P2** waits for a later season.

## 1. Summary

Tech League is the chapter's flagship competition: national, paid, and team-based, in three tracks (Software Development, UI/UX Design, Business Plan). Active SMA/SMK (or equivalent) students and active D3, D4 and S1 students can enter, members of the chapter or not: each participant makes a participant profile on the league, which does not make them a member (D4, D19). A team of 2 to 4 forms from 7 December and registers and pays on the league through Ngonlenin until 4 January 2027 (D7, D20): Rp69.000 per team in the early wave, Rp79.000 after it. The team submits its track's works and a poster by 6 January 2027, 23.59 WIB. Judges pick five finalists per track by 11 January, the finalists pitch online on 17 January, the public picks a favourite per track on Instagram, results come on 20 January, and winners are celebrated offline on 30 January.

The committee is 8 to 10 people, fully online, with no mentoring of its own; help is a "Bantuan" menu and a contact per track (8.11). The platform's job is to make the competition run itself: every participant should always know where their team stands and what to do next without messaging anyone, every submission should arrive intact and on time, and every committee task that repeats per team (screening, sheets, certificates) should be a button, not a spreadsheet session.

## 2. Where it stands today

Shipped on the league host (README, "Tech League"; [DASHBOARD.md](DASHBOARD.md#tech-league-teams)):

- `league.gdgocipb.com` (staging `league.gdgocipb.space`), served by this app with one login shared with the chapter site (ADR 0008).
- A landing with the three tracks, the registration state for the current date, how many teams have registered in all (#854; since 14 December 2026, #867, every team of the season as the staff Tim tab counts them, paid or not; never split by category, shown once there is at least one), the full timeline by phase, and a FAQ.
- `/daftar`: Google sign-in, member onboarding on the main site, then create a team or join one with an invite code or link, confirmed before joining. Captains share, replace, hand over, remove, rename and change track.
- Since #456 (29 November), forming and joining a team open only inside `techLeague.registration`, from 7 December; before that Daftar says when. `LEAGUE_TEAMS_OPEN=true` opens them early, and is only for staging's development deployment.
- Every league function checks `requireMember` (`convex/access.ts`): signed in, member onboarding finished, account active. Finishing member onboarding makes the account a Member of the chapter (`/privasi`), so today only members can enter. Member open recruitment closed on 30 November 2026.
- Staff: every team at `/dashboard/tech-league` with a CSV, and the import of Program & Development's registration form results, matched by the captain's email.
- Submissions (#180): Dashboard Peserta's Karya section takes each category's links and files from 21 December to 6 January 2027, 23.59 WIB, with "Kumpulkan karya" and "Ubah karya" by the captain, a receipt, and the staff view with downloads and the history of saves ([ARCHITECTURE.md](ARCHITECTURE.md#tech-league-submissions)). `LEAGUE_SUBMISSIONS_OPEN=true` opens it early, and is only for staging's development deployment. Of 8.6, the page-count warning, the receipt as a PDF and the deadline banners are not built yet.
- Registration documents (#520): Dashboard Peserta's Dokumen section takes each member's three documents from the captain while registration is open and once the team has paid (#857), a reviewers' page in the member dashboard accepts each or asks for it again, and a team is "Diterima" once it is paid and every document is accepted (D23, [ARCHITECTURE.md](ARCHITECTURE.md#tech-league-registration-documents)). "Kumpulkan" waits until every document is uploaded (D24).
- Withdrawals (#589): on a registered team a member leaves, the captain withdraws the team, or the captain removes a member (#672, D28), only with a signed statement that staff confirm (D25, [ARCHITECTURE.md](ARCHITECTURE.md#tech-league-withdrawals)). Status Tim's Dokumen step is done once every document is uploaded, and a Karya step follows it.

Not built yet: the participant profile (8.2), payment (8.4), the judging sheet (#181), finals, passes and certificates (#182), Discord team channels (#245), announcements, and any theme. The favourite vote is not the league's to build (D15). Issues #180 to #182 still carry the dates of 4 November and are updated to section 6 once this document is accepted.

## 3. Goals, non-goals and measures

**Goals**

1. A team can go from "I saw a poster" to "registered, paid and working" in one sitting on a phone, whether or not its members are GDGoC IPB members.
2. No submission is lost, late by the platform's fault, or disputed for lack of evidence.
3. Participants answer their own questions from their team page and the FAQ; the helpdesk gets the rest.
4. Judges get complete, openable work without logging in anywhere. Teams are not anonymous (D16).
5. Every repeated committee task per team is automated: screening checks, the judging sheet, ranking, certificates.
6. The league looks like GDGoC IPB (pixel, Google colours) and carries a season theme that can change without a redesign.

**Non-goals this season**

- Membership through the league. Entering Tech League does not make anyone a GDGoC IPB member: no member roster or count, no Instagram step, no Discord role sync, no member card (D19).
- A second backend or database for the league (D21).
- Payouts or transfers from the platform. The payment key can create and read payments, nothing else (8.4).
- A judge portal; judges score on a Google Sheet (#33, decision 4).
- A favourite vote on the league. The vote runs on Instagram (D15).
- Mentoring, office hours, progress meetings, written feedback for every team, a separate Discord server or LMS. Program & Development's operating rules for the committee cut these on purpose.
- English-language pages. Participant pages are in Indonesian (D3).

**Measures**

| Measure | Target | Read from |
| --- | --- | --- |
| Teams formed, then registered and paid | 100 paid teams, the committee's planning figure; the chapter KPI minimum is 60 | Staff page |
| Paid teams shown "Terdaftar" | Within 5 minutes of paying, even when the webhook is lost | Payments table |
| Teams that form and then submit | At least 70 percent of paid teams | Staff page |
| Lost or corrupted submissions | Zero | Receipts against storage |
| Platform incidents in the last 4 hours before a deadline | Zero minutes down | Incident channel |
| Help requests per registered team | Under 0.5 | Bantuan reports |
| Rows in the judging sheet after the deadline | All final submissions within 1 minute each | Sheet sync status |
| Certificates issued after results | Within 24 hours, for every eligible member | Staff page |

## 4. People and what they come to do

| Who | Comes to | Signs in |
| --- | --- | --- |
| Visitor | Learn what Tech League is, the tracks, prices, prizes, dates and rules; decide to join | No |
| Captain | Form the team, invite teammates, upload each member's documents, register and pay, submit the works and the pitch deck, confirm as finalist; the committee's one contact (D10) | Yes, with a participant profile (D19) |
| Teammate | Join with an invite, see the team's status and what it handed in, with the receipt | Yes, with a participant profile (D19) |
| Voter | See the finalists and their posters; the favourite vote itself is on Instagram (D15) | No |
| Judge | Open each team's work from the sheet, score it there | No |
| Committee staff | Verify each member's documents, check payments and mark backup transfers paid, screen submissions, run the sheet, confirm finalists, run the final, issue certificates | Yes, staff |
| Treasurer | Reconcile the payments export with Ngonlenin's settlements | Staff, the export only |
| Media & Creative | Supply the season theme, post announcements to Instagram | Staff for announcements |

## 5. Principles

These come from how the better competition platforms work (section 14) and from the committee's own rules.

1. **One status, one next step.** The team page always shows where the team is in the season and the one thing to do next, with its deadline. The landing's main button changes with the visitor's state, the way Devpost's "Join hackathon" becomes "Enter a submission".
2. **Self-serve before support.** Every question a team would message the committee about ("are we registered?", "did our file arrive?", "are we finalists?") is answered by a status on the page, with when it was last updated.
3. **Check early, not at screening.** Format, size, page count and missing items are checked when the team uploads, so screening rarely rejects anyone for things a machine could have caught.
4. **Evidence for every submission.** A receipt with the time and who submitted, and each file's SHA-256 for staff, kept for every save.
5. **Deadlines in one time zone, said plainly.** Every deadline carries a day, a date, an hour and "WIB", and the page adds the visitor's local time when it differs (participants come from WITA and WIT too).
6. **The theme lives at the edges.** The hero, dividers, empty states, the gallery, certificates and passes carry the season theme; forms and the submission flow stay plain and legible.
7. **Built for phones.** Every participant flow works at 360 px wide, including uploads.

## 6. Season timeline and platform states

Changed 5 Dec 2026: per P&D's guidebook draft. Dates and the 23.59 deadlines are Program & Development's guidebook drafts as read on 5 December 2026, as the site shows them since #509. The other hours (screening by 12.00, finalists shown at 12.00) are this draft's. The timeline of 11 November had a 5–6 January extension and later dates after the works deadline. Program & Development's sheet keeps that extension in reserve in case the site goes down; it is in no guidebook and not public, and `src/lib/tech-league.ts` says how to reopen it.

| When (WIB) | Platform state | Main button, signed out / signed in |
| --- | --- | --- |
| Now to Sun 6 Dec 2026 | Landing, rules and rubric; from 6 December, sign-in and the participant profile (M1a). Teams cannot form yet (D6, #456) | Daftar / Lengkapi profil, then "Tim dibentuk mulai 7 Desember" |
| Mon 7 to Wed 9 Dec | Teams form; registration opens at the early wave, Rp69.000 per team, and "Daftar" locks the wave and its price (D22); payment is open on the league from 7 December (M1b; planned for 10 December until Aldio opened it early) | Daftar / Bentuk tim, then Selesaikan pendaftaran, then Bayar pendaftaran |
| Thu 10 Dec, 10.00 WIB, to Mon 4 Jan 2027 | Regular wave, Rp79.000 per team; teams registered earlier pay at their locked price. From 00.00 to 10.00 WIB on 10 December only "Daftar" waits (#825) | Same, then Bayar pendaftaran |
| Mon 21 Dec | Submission uploads open; the list of what to submit shows from 7 Dec | Kumpulkan karya |
| **Mon 4 Jan, 23.59** | Registration closes; the roster locks (8.3) | |
| **Wed 6 Jan, 23.59** | Works and poster deadline, with no grace (D9) | Lihat tanda terima |
| Thu 7 to Sun 10 Jan | Screening by 7 Jan 12.00, then the preliminary judging on the sheet | Karya sedang dinilai |
| Mon 11 Jan | Finalists announced, shown at 12.00; finalists confirm by 23.59 (D13); the favourite vote opens on Instagram (D15) | Finalis: Konfirmasi / others: Lihat finalis |
| Tue 12 Jan | Technical Meeting for finalists, on Zoom | |
| Tue 12 to Sat 16 Jan | Final preparation | |
| **Sat 16 Jan, 23.59** | Pitch deck deadline | |
| Sun 17 Jan | Online final on Zoom, three tracks in parallel | Jadwal final |
| Tue 19 Jan, 23.59 | The favourite vote closes on Instagram | |
| Wed 20 Jan | Results; certificates | Lihat hasil / Unduh sertifikat |
| Sat 30 Jan | Offline awarding, check-in with the finalist pass | |
| Feb onward | Winners' gallery; files kept until 30 June 2027 (D18) | Lihat pemenang |

The season's dates, hours and wave prices live in `src/lib/tech-league.ts`, so a change from Program & Development is one pull request, and every page reads the state from them.

## 7. Pages on the league host

| Path | For | Priority |
| --- | --- | --- |
| `/` | Landing: status button, tracks, prices, timeline, prizes and judges once set, FAQ, latest announcements | P0 (exists, extended) |
| `/kategori/<track>` | Per track: the challenge, what to submit, the rubric summary, judges | P1 |
| `/daftar` | Sign-in, the participant profile, invite confirmation; signed in, the team home (8.5) with registration and payment | P0 (exists, extended) |
| `/daftar/karya` | The team's submission: draft, checks, preview, submit, receipts | P0 |
| `/daftar/final` | Finalist confirmation, pitch deck, final schedule, pass | P0 |
| `/finalis` | Finalists by track and their posters, linking to the favourite vote on Instagram (D15) | P0 |
| `/pengumuman` | Announcements, newest first | P1 |
| `/hasil` | Winners and favourites; later the season gallery | P0 for results, P2 for the gallery |
| `/sertifikat/<id>` | Public check that a certificate is genuine | P0 |
| `/berkas/<token>` | Judges' file links from the sheet (#181) | P0 |

Member pages (`/dashboard`, `/onboarding`) stay on the main host, as ADR 0008 set. The participant profile is a league page, not member onboarding, so signing up never leaves the league.

## 8. Requirements by journey

### 8.1 Discover

- **P0** The main button follows the visitor: signed out "Daftar" (before registration opens at 14.00 WIB on 7 December, "Dibuka 14.00 WIB" as text, not a link; D27); no participant profile "Lengkapi profil"; no team "Bentuk tim" (before 7 December it reads "Tim dibentuk mulai 7 Desember" and opens the team home); team not registered "Selesaikan pendaftaran"; registered and not paid "Bayar pendaftaran"; paid "Kumpulkan karya"; submitted "Lihat karya tim"; then the selection, finalist and result states of section 6.
- **P0** Prices per wave, with the current wave and when it ends ("Harga gelombang awal berlaku sampai Rabu, 9 Desember"): Rp69.000 per team in the early wave (7–9 December) and Rp79.000 in the regular wave (10 December – 4 January), from the guidebooks (#509).
- **P0** A countdown to the next deadline, in WIB, with the local-time hint.
- **P0** Links to the guidebooks, the rubric and the helpdesk (`guidebooks`, `rubricUrl` and `helpdeskUrl` in `src/lib/tech-league.ts`). Each appears once it is set. The guidebooks are one per category plus an optional general one (#512). Each offers "Lihat guidebook" in a new tab and "Unduh", which for a Google Drive file is Drive's direct download for its id, for a Google Docs document is its PDF export, for a link to a PDF is the link, on another site or in `public/`, and is hidden otherwise. Until a guidebook is set, its place says "Guidebook dibagikan di sini setelah terbit." Since 7 Dec 2026 the three categories' guidebooks are PDFs exported from Program & Development's Figma file, in `public/league/guidebook/` by category slug (#637).
- **P0** Per track: the one-paragraph challenge and what to submit (8.6), so a visitor sees the work before paying.
- **P1** Prizes and judges sections, hidden until set.
- **P1** How many teams have formed per track, shown only from 20 teams, so an early page never looks empty.
- **P1** Track pages (`/kategori/<track>`) with the rubric written out on the page, not only in a PDF, and the latest three announcements on the landing.
- **P1** A dated list of guidebook changes, posted as announcements, so a rule change is never silent.

### 8.2 Account and profile

Tech League is open to active SMA/SMK (or equivalent) students and active D3, D4 and S1 students, members of the chapter or not (D4). The rule is not limited to schools and universities in Indonesia. Non-members enter through the participant profile. Member open recruitment closed on 30 November 2026, and entering the league must not make anyone a member.

- **P0** Every team member has their own account and a completed participant profile, not only the captain (D4). This answers #33 open decision 2 and is what certificates, receipts and the Discord channel need.
- **P0** The participant profile is its own record, not a member profile (D19): a `leagueParticipants` row per account and season with name, level (Mahasiswa or Siswa SMA/SMK), campus or school, and study program or major. It never creates a `memberProfiles` row, so a participant is not in the member roster or its counts and gets no Instagram step, no Discord role sync, no member card and no dashboard.
- **P0** Sign-up stays on the league: Google sign-in, then "Lengkapi profil peserta" on `/daftar`, without member onboarding. It asks nothing about where the participant lives (D5).
- **P0** A member who joins reuses their member profile: the participant form is prefilled from it, and they confirm it. The two records stay separate afterwards, so each keeps its own retention.
- **P0** League functions check a participant instead of `requireMember`: a new check in `convex/access.ts` that the caller is signed in with a verified email and has a complete participant profile this season. A member account that staff deactivated is still refused, as today. Staff functions keep `requireStaff`.
- **P0** `/privasi` and `/ketentuan` describe the participant profile, who sees it and how long it is kept, before it opens. Today `/privasi` says Google sign-in is only for member accounts and that Tech League uses the member account, so both lines change with it. The first sits in "Data dari akun Google", which was to stay unchanged while Google's brand verification runs (#449), so Aldio times that edit.
- **P0** The profile's levels follow who may enter (D4): Siswa SMA/SMK sederajat, or Mahasiswa D3, D4 or S1.
- **P0** Registration documents for each member, from the guidebooks. Changed 5 Dec 2026: per P&D's guidebook draft. They are:
  - proof of active student status: a student card, a KTM or a letter of active status;
  - proof of following Instagram `@gdgoc.ipb`;
  - proof of a twibbon post on the member's own Instagram, tagging `@gdgoc.ipb`.

  The captain uploads them for the team (8.4), and staff verify them. They are personal data, so `/privasi` describes them before they are collected.
- **P0** Before certificates are issued, each member sees "Nama di sertifikat" with their profile name and can fix it until results day.
- **P0** The captain gives a WhatsApp number only when confirming as a finalist, for final-day emergencies (D14). No phone numbers are collected before that.

### 8.3 Team

Exists: create, join by invite code or link with confirmation, hand over, remove, leave, rename, change track until the first submission, 2 to 4 members (`leagueTeamSize`), and forming and joining only while registration is open (#456).

- **P0** Teams form and join only from Monday 7 December, 14.00 WIB (moved from 00.00 by the maintainer on 6 December 2026, #600), to the close of registration (D6). Before that the team home says when, and participants can finish their profiles, so day one is about forming and registering, not signing up.
- **P0** The captain removes a member until the team is registered (#672, asked by Aldio (Web Tech), 7 Dec 2026): after a confirmation that names them, never themselves, so no one removes the captain. The member's documents and Tech League roles in Discord go with them, as when leaving. The invite code changes with the removal, so the code they joined with does not bring them back; the captain may still send them the new one. Their Status Tim says who removed them from which team and when, and leads to forming or joining another team while registration is open. After "Daftar" the captain asks the committee instead, with a reason and a signed statement, and staff confirm or refuse it like a withdrawal (D28); the staff Tech League page pins a team with a waiting request.
- **P0** Joining a team needs a complete participant profile. Members already in a team keep their place and see the Profil step with their prefilled profile to confirm; the team cannot register until they do.
- **P0** The roster locks when registration closes, Monday 4 January 2027, 23.59 WIB: no joining, leaving, removal or replacement after it. A member who withdraws later is not replaced, and the team goes on with those who remain. Changed 5 Dec 2026: per P&D's guidebook draft; the roster was to lock at the submission deadline. Renaming still closes at the submission deadline.
- **P0** Each person is in one team, in one track, per season (guidebooks). The league already refuses a second team.
- **P0** "Bagikan undangan" opens the phone's share sheet, with a WhatsApp option carrying the invite link and a ready line of text.
- **P0** "Belum punya tim?" points to a `#cari-tim` forum channel in the chapter's Discord server, where people look for teammates themselves (D8). The committee does not match people.
- **P1** Discord role and private channel per team (#245).
- **P2** A teammate board on the league itself.

### 8.4 Registration and payment

Teams register and pay on the league, through Ngonlenin (`ngonlenin.id`, merchant `gdgocipb` in production and `gdgocipbstaging` on staging) (D7, D20). This replaces Program & Development's registration form and the import (#183). Registering and paying are two steps: "Daftar" locks the wave and its price, and the team pays later at that price (D22), so payment can ship after registration opens (section 11).

The step on the team home has four states: "Belum terdaftar"; "Menunggu pembayaran" (wave and price locked, with the deadline to pay); "Terdaftar" (paid); and "Batas bayar lewat", when the window passed unpaid and the lock lapsed, so the team registers again at that day's wave unless Program & Development rules otherwise (section 13).

Registering:

- **P0** "Daftar" is the captain's. It needs 2 to 4 members, every member's participant profile complete, and the captain's acceptance of the terms ("Kami sudah membaca Syarat Penggunaan"), stored with the time. The guidebook joins the line, linked ("Kami sudah membaca guidebook dan Syarat Penggunaan"), once the guidebook of the team's category is set, so no one confirms reading a guidebook they cannot open; the lock keeps whether it was part of what the captain accepted. Teammates see what is missing and "Kapten timmu yang mendaftarkan tim."
- **P0** One mutation locks the registration on the server's clock: the wave of that moment, its price from `src/lib/tech-league.ts`, and the deadline to pay from the payment window, which is Web Tech's working value until Program & Development set one (section 13). The prices are Rp69.000 (early) and Rp79.000 (regular) per team, from the guidebooks; a team that locked its wave before they were set pays that wave's price. Pressing again changes nothing. Teams that register before payment opens get their window from the moment it opens.
- **P0** The step shows the wave, the amount and the deadline ("Gelombang awal · Rp69.000 · bayar sebelum Sabtu, 12 Desember, 23.59 WIB").
- **P0** Each member's documents (8.2), uploaded by the captain on the team home and verified by staff. The guidebooks make a team an official participant, "diterima" under Status Tim, once it is verified. Changed 11 Dec 2026 (#857): the order is payment, then documents, then works. The captain uploads documents only once the team is registered (paid, imported as paid or marked paid by staff), and works wait for the documents (D24). "Daftar" and payment still never wait for documents, so a team keeps its wave. Changed 6 Dec 2026: built with the maintainer's working answers (D23, D24) until Program & Development confirm them (section 13).

Paying:

- **P0** The captain presses "Bayar pendaftaran" and picks QRIS (the default) or a virtual account. A Convex mutation first claims the team's one active payment: a pending payment that has not expired is shown again, QR and all, and a new one is created only after it expires. Ngonlenin's create has no idempotency key, so this claim is what stops a double tap or a second device from making two payments. Ngonlenin cannot cancel a code, so before a new one is made the team's earlier tries are read, and one paid settles the team instead. A team is settled once, by its earliest paid try; a second paid try is kept with a reason for staff to return it. A team starts at most eight payments an hour (#675).
- **P0** A Convex action then calls Ngonlenin's create, `POST https://v0.ngonlenin.id/api/v1/payments` on the old API, or `POST https://api.ngonlenin.id/merchants/:id/external/payments` on the merchant API, which is idempotent by our reference and is read by it (#755), with the Bearer API key and `amount` (the total in rupiah: the locked price plus the payment service fee, below), `method` (`qris` or `va`), `customerName` and `customerEmail` (the captain's, both required), `externalId` and `returnUrl` (the team home). `externalId` is a short reference of ours per attempt, never the team code (#192), at most 30 characters once dashes are removed, since Ngonlenin turns it into the gateway's `RefNo`. The action stores `paymentTransactionId`, the `qrCode`, `paymentUrl` or `vaNumber`, and `expiresAt`. Neither API sends one for QRIS, whose code AsteriPay keeps payable for 150 seconds, so a QRIS code counts down 150 seconds and a virtual account without one 60 minutes (#675). A claim whose call fails is released, so the captain can try again.
- **P0** Ngonlenin sends `payment.paid` to a Convex HTTP action. It checks `x-ngonlenin-signature`, `sha256=<hex>` of HMAC-SHA256 with the webhook secret over `timestamp + "." + rawBody`, in constant time, and refuses an `x-ngonlenin-timestamp` older than 5 minutes. It processes each `paymentTransactionId` once, re-reads `GET /api/v1/payments/:id`, and marks the team "Terdaftar" only when that read says paid for the total asked. The payload (`paymentTransactionId`, `status`, `amount`, `merchantId`, `orderId`, `paidAt`) has no `externalId` or metadata, so the team is found by its stored `paymentTransactionId`.
- **P0** The old API sends the webhook once, with a 10-second timeout and no retry; the merchant API retries it. A scheduled job reads every pending payment each minute, until ten minutes after it expires, so a lost webhook only delays "Terdaftar" and a payment confirmed late still counts. The webhook only makes it faster.
- **P0** The API key has only the "create payment" and "read payment" permissions, never "create transfer". The key and the webhook secret live only in Convex env. Staging uses its own key and its own live merchant, `gdgocipbstaging`, since Ngonlenin has no sandbox: a test there is a real payment, always at the Rp1.000 test price plus the payment service fee while `LEAGUE_PAYMENT_TEST` is on, whatever the wave's price (#509, #611). Without a key, the step says payment is not open yet.
- **P0** Ngonlenin gets as little personal data as possible: the amount, the method, the captain's name and email, our reference and the return URL. No teammates, campus or phone number. `/privasi` and `/ketentuan` name Ngonlenin and this data before payment opens.
- **P0** Participants pay the payment service fee (#611, D26). Ngonlenin takes its platform fee and the gateway's fee out of every payment, and has no setting that charges the payer more, so the league asks for the total that leaves exactly the registration fee after Ngonlenin's own rounding: per method, the smallest total whose net is the price, near `(price + fixed fee) / (1 − platform rate − percentage rate)`. The rates sit in `techLeagueFees.service`. Each attempt stores the registration fee, the service fee and the total; the total is what Ngonlenin is asked for and what the paid read must say. At the working rates the totals are Rp71.281 by QRIS and Rp74.359 by virtual account for Rp69.000, and Rp81.611 and Rp84.615 for Rp79.000.
- **P0** Before choosing a method, the captain sees each method's total and its "Biaya layanan pembayaran", so QRIS reads as the cheaper choice. The QR or virtual account step shows the total to pay. Every price shown to pay says it is before the service fee, and the site says the service fee is the payment provider's and isn't refunded.
- **P0** Once paid, every member sees "Terdaftar" with the total paid, the registration fee and the service fee in it, the time paid and the reference.
- **P0** Staff get a payments table (team, wave, registration fee and service fee, method, status, created and paid times, `paymentTransactionId`), "Tandai lunas" for a backup bank transfer with a required reason, and a CSV export for the treasurer. Each goes to the access log.

Costs and risks:

- Fees as read on 1 December: QRIS 0.7% and VA Rp3,500 flat, from the gateway underneath, AsteriPay (the rebranded iPay88 Indonesia, which is licensed), plus Ngonlenin's platform fee per merchant (2.5% or 5%, to confirm). Since 7 December the team pays them on top of the registration fee (#611); the site works with 2.5% until the rate is confirmed. Settlement is T+3 to the chapter's bank account.
- Ngonlenin's merchant API lives in its current app; a newer stack being built has no merchant API yet. The chapter asks Ngonlenin to keep the v1 API live until at least 30 January 2027.
- The webhook has no retry, which the polling covers, and create has no idempotency, which the one active payment per team covers.
- If Ngonlenin is down, staff record backup bank transfers with "Tandai lunas".

Changed 5 Dec 2026: per P&D's guidebook draft. The fee is per team, paid once through the payment gateway on the team home, and it is not refunded, including when a team withdraws or is disqualified. No guidebook sets the payment window, so it stays Web Tech's working value: to the end of the third WIB day counting the day of "Daftar". Changed 7 Dec 2026 by Aldio (Web Tech): payment opens on 7 December instead of 10 December; teams that registered on 7 December before that change keep the deadline they were shown, 12 December, 23.59 WIB (section 13).

Changed 7 Dec 2026: participants pay the payment service fee, decided by Aldio (#611, D26, [ADR 0021](decisions/0021-participants-pay-the-payment-service-fee.md)). The registration fee stays the wave's price, and the chapter nets exactly that. A backup bank transfer that staff mark paid has no service fee.

### 8.5 Team home

The signed-in `/daftar` becomes the team's home for the whole season.

- **P0** A step list: Profil, Tim, Pendaftaran, Karya, Seleksi, Final, Sertifikat. Each step shows its state and deadline; the first unfinished one is open, with its action. Finished steps collapse to one line. M1a ships Profil, Tim and Pendaftaran; each later step comes with its milestone.
- **P0** Profil shows each member's own profile; Tim also shows which teammates still have to finish theirs.
- **P0** A "Langkah berikutnya" card at the top: the one action, its deadline and the countdown.
- **P0** Every member sees everything. The captain submits the team's works and the pitch deck, as the guidebooks say (D10); teammates see what was handed in and its receipt.
- **P0** Every state reads from the server; nothing is cached in the browser past a reload.

### 8.6 Submission

Builds #180. What each track submits comes from its guidebook (D11). Changed 5 Dec 2026: per P&D's guidebook draft; this draft had proposed one deck for every track plus a few per-track links. Every item is due on Wednesday 6 January 2027, 23.59 WIB, on the team home.

| Item | Software Development | UI/UX Design | Business Plan |
| --- | --- | --- | --- |
| Proposal, PDF | Proposal Teknis on the official cover: at most 10 pages of content, plus 1 page of references and 5 of appendices; 10 MB | On Program & Development's proposal template | At most 20 pages, A4 portrait, without cover, contents, references and appendices; 10 MB |
| The track's own work | A public GitHub or GitLab repository link; a live deployment link (a web URL, or a release with the APK, IPA or installer); a demo video link, 90 seconds to 3 minutes, at least 720p, on YouTube (unlisted) or Google Drive. All three stay open until 19 January, 23.59 WIB | A Figma link the committee can open, with a screenshot or other proof of the latest work history, and a design system | A Business Model Canvas on one page, PDF, 5 MB; a financial model on the official template, XLSX, three years, 5 MB |
| Poster for the vote | 4:5 portrait, at least 1080 × 1350 px, JPG or PNG, 5 MB, with a QR to a preview that opens without a login until 19 January | The same, with the QR | The same size and format |
| Originality statement | PDF on the official template, signed, 2 MB | On the official template | PDF, 2 MB |
| File names | `SoftDev_[NamaTim]_[NamaKetuaTim]_Proposal.pdf`, and so on | `UI-UX_Nama Tim_Nama Ketua_Proposal`, and so on | `BPC_Nama Tim_Nama Ketua Tim_Proposal`, and so on |

At the final, each track submits only a pitch deck, by Saturday 16 January, 23.59 WIB (8.8). For Software Development and Business Plan it is a PDF of at most 20 MB and 15 slides, without the cover and appendices. UI/UX Design's guidebook asks for a "PPT" and gives no format or size (section 13).

- **P0** The list of what to submit shows on the team home from 7 December; uploads open on 21 December.
- **P0** Checks on upload, per track, before anything is saved as final. They cover:
  - file type by content, and size;
  - the page count, as a warning only, since the limits count content pages;
  - the poster's ratio and minimum size;
  - the shape of each link: a `figma.com` link for UI/UX Design, a GitHub or GitLab repository for Software Development.

  A failed check says what to fix ("Poster berukuran 800 × 1000 piksel. Minimal 1080 × 1350.").
- **P1** The platform names each stored file as the guidebook asks, so no team loses the 5 points a wrong file name costs.
- **P0** The form holds the team's edits until the captain saves them; nothing is stored as a draft, and leaving the page with pending edits asks first. Files upload straight from the browser to storage with progress, and can be replaced. Changed 6 Dec 2026: QA found the draft, the version numbers and "Kumpulkan ulang" confusing, so saving is one step.
- **P0** "Pratinjau seperti juri" shows exactly what a judge receives: the files and the links.
- **P0** "Kumpulkan karya" is the captain's (D10). It opens a summary with one checkbox, "Kami sudah membaca dan mengikuti guidebook", stored with the time, then submits. The server checks the deadline on its own clock, that the form was opened on the current submission and that every required item is there, in one transaction; a retry never submits twice.
- **P0** A team can change its work until the deadline with "Ubah karya" and "Simpan perubahan", which replaces the whole submission at once or not at all; "Batal" drops the edits. What is saved when handing in closes is what counts (D12). The team sees what it handed in and, once changed, when it last changed, never a version number. Every save is kept with its own receipt for staff only, behind "Riwayat" on the staff page. Changed 6 Dec 2026, as above. A Figma file is a live link, so UI/UX Design's guidebook asks for proof of the latest work history and takes points off for changes after the deadline.
- **P0** The receipt: time in WIB, who submitted, each file's name, size and SHA-256, the links, and a receipt number, shown to every member and saved as a PDF.
- **P0** The deadline is Wednesday 6 January 2027, 23.59 WIB, with no grace (D9). The server's clock is the official time, one minute late is refused, and the page is read-only after it. Only a platform fault that the committee acknowledges reopens uploads, and the committee announces it.
- **P0** Banners on the team home at 7 days, 3 days, 1 day and 3 hours before the deadline for teams that have not submitted.
- **P0** Rate limits on upload URLs and submitting, and a load test of 300 teams submitting within 30 minutes with uploads, with no errors or lost work.
- **P0** Files go to a private Cloudflare R2 bucket through short-lived signed URLs (#33, proposal 1). If R2 cannot be enabled by 14 December, files go to the self-hosted Convex deployment's file storage, which no longer has Convex Cloud's 1 GB cap ([ADR 0010](decisions/0010-convex-production-self-hosted.md)) (D17).
- **P1** A server-side check that each link opens without a login, since a link that does not open is not judged (guidebooks).

### 8.7 Screening and judging

Builds #181. Judges never sign in.

- **P0** Screening per submission on the staff page. Automatic: on time, format and size, required items, team paid with its documents verified, 2 to 4 members. By hand: the originality statement is on the template and signed, and every link opens without a login. The result is "Layak" or "Tidak layak" with a reason the team sees on its home. Screening is done by Thursday 7 January, 12.00.
- **P0** Each final submission upserts a row in the judging sheet within a minute, keyed by team code, with links to `/berkas/<token>` (unguessable, revocable, no account needed). A scheduled retry catches failed writes; the staff page shows the sync state. A CSV or XLSX export per track is the fallback.
- **P0** "Impor nilai" reads the score tab, ranks each track, and shows the result with ties marked; staff confirm five finalists and the reserve order per track.
- **P0** The rubrics are public from the day registration opens. Each guidebook has its track's own preliminary and final rubric, with different criteria and weights. UI/UX Design's preliminary score is the average of its proposal and design scores, 50 percent each.
- **P0** Judges, from Program & Development's dashboard sheet:
  - the preliminary: two per track, from inside the chapter;
  - the final: two per room, and a judge from a finalist's own institution is swapped out.

  The guidebooks only say "dewan juri", and who judges is open (section 13).
- **P0** While judging runs, the team home says "Karya sedang dinilai. Finalis diumumkan Senin, 11 Januari."
- **P1** Early check: teams that submit by Wednesday 30 December are screened in the following days and see "Layak" or what to fix, while they can still replace their work.
- **P1** The import can even out strict and lenient judges by ranking each judge's scores, if Program & Development chooses it.
- **P1** After results, each team that passed screening can see its own average per criterion, if Program & Development switches it on. No written feedback (competition rules). None of the platforms studied shows teams their scores, so this would set Tech League apart.
- **P1** Staff record a penalty per team with its reason, as the guidebooks set them: 5 points for a minor breach such as a wrong format, 15 for a moderate one, disqualification for a major one. The import subtracts them.
- **P2** A judge portal.

The team code stays internal throughout: participants never see, type or write it (#192).

### 8.8 Finalists and the final

Builds #182, on the dates of section 6.

- **P0** On Monday 11 January at 12.00 the team home shows the result of the preliminary round, and `/finalis` lists each track's five finalists with team name, title and poster. The guidebooks give the day; the hour is this draft's.
- **P0** The captain confirms attendance by Monday 11 January, 23.59 WIB (D13), with who presents and a WhatsApp number for the day (D14). A finalist that withdraws or does not confirm is replaced by the next team in the reserve order. How long a reserve has to confirm is open (section 13).
- **P0** The Technical Meeting, on Tuesday 12 January over Zoom, sets the presentation order. Its link shows only to finalists, and its recording within two days.
- **P0** Pitch deck upload by Saturday 16 January, 23.59 WIB, reusing the submission intake; it is the only file of the final (8.6). The work submitted on 6 January cannot change: Software Development's code and deployment are frozen, and the deployment stays up until 19 January.
- **P0** Each finalist sees its room, its slot, the meeting link (from 16 January) and the technical check time. The final is on Zoom, with the three tracks in parallel rooms. Each slot has two parts:
  - 10 minutes of presentation, with a live demo for Software Development and UI/UX Design;
  - 10 minutes of questions.

  A finalist more than 15 minutes late is withdrawn (10 minutes in UI/UX Design). Mentors may help a team prepare but may not join the final's room.
- **P0** Final scores come back through the sheet and the same import. Only UI/UX Design's guidebook weights the winner: 60 percent preliminary and 40 percent final. The other two give only a final rubric, so whether their preliminary counts toward the result is open (section 13).
- **P1** A printable finalist pass in the CR80 card system, with a QR checked at the awarding through the gathering check-in ([ADR 0005](decisions/0005-member-card-for-chapter-gatherings.md)).

### 8.9 Favourite vote

Changed 5 Dec 2026: per P&D's guidebook draft. The favourite vote runs on Instagram, not on the league (D15). The committee posts the five finalists' posters per track on `@gdgoc.ipb`, from Monday 11 to Tuesday 19 January, 23.59 WIB, and announces how votes are counted with the posts. Each poster's QR opens the team's preview, which must open without a login until 19 January.

- **P0** `/finalis` and each finalist's team home link to the track's posts on Instagram while the vote is open. The league holds no vote and collects no voter data.
- **P0** Staff enter the favourite per track with the results (8.10).
- **P1** Each poster has its own page on the league, with the poster as its preview image, for teams to share on Instagram Stories and WhatsApp.

### 8.10 Results, certificates and the awarding

- **P0** On 20 January, `/hasil` and each team home show the winners per track and the favourite per track.
- **P0** Certificates for every member of every team that submitted (competition rules), in variants: Peserta, Finalis, Juara 1, 2 and 3, Juara Favorit. Drawn as PDF in the browser with the existing PDF writer, each with a QR to `/sertifikat/<id>` that confirms it.
- **P0** Prizes per track, from the guidebooks: Juara 1, 2 and 3 and Favorit each get uang pembinaan and a certificate. Winners in UI/UX Design and Business Plan also get a trophy; the Software Development draft lists none. The amounts are open (section 13).
- **P1** The awarding on 30 January: venue and time on the finalists' homes, the pass, and check-in at the door. Each winning team sends at least one member in person, or its prize is forfeited. Travel and accommodation are the team's own (guidebooks).
- **P1** Winners added to Apresiasi after the awarding.
- **P2** A season gallery of finalists' and winners' work, for teams that agree.

### 8.11 Announcements and help

The competition rules allow one announcement channel. Changed 5 Dec 2026: per P&D's guidebook draft, help has two parts:

- a "Bantuan" menu on the participant dashboard, where a team reports a problem with evidence such as a screenshot;
- a contact person per track, for registration, payment and verification.

A report made after an activity has ended is not handled. The contacts' names and numbers go in `src/lib/tech-league.ts` with the other season settings, not in this document.

- **P0** A "Bantuan" menu on the team home: Program & Development's form (`helpdeskUrl`) and the contact for the team's track. The FAQ links the same and stops pointing to Instagram messages.
- **P0** The FAQ covers each step of section 6 and is updated at most twice a week, as the rules say.
- **P1** `/pengumuman`: staff write announcements in the dashboard; the league shows them, and the bot API exposes them so Gogo posts them to the server's Tech League channel. Instagram stays a copy made by Media & Creative.
- **P1** Email for the moments a team must not miss: joining a team, payment received, submission receipt, screening result, finalist, results. Sent through Cloudflare's email service on the chapter's account, if it can be enabled.
- **P2** A helpdesk inside the league, captains only, on the Tech Support queue's pattern.

### 8.12 Staff

Exists: teams by track, status and registration, a CSV, the registration import.

- **P0** Participants by team, with their profiles, on the Tech League staff page only; never in the member roster or its counts.
- **P0** Payments (8.4): the table, "Tandai lunas" with a reason, and the treasurer's export.
- **P0** Each member's registration documents, to verify a team or say what to fix (8.2, 8.4).
- **P0** Submissions: each team's state, times, receipts, screening, the sheet sync state, and an export.
- **P0** Ranking, finalist confirmation and reserves; the favourite per track, entered from the Instagram count; issuing certificates.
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

**Placeholder until the theme is chosen:** "Level Select", an arcade cabinet frame in the chapter's colours, shipped with the slot in M1b. The redesign of 5 December (#512) replaced it: the season is named "Agentic Era" and, until it has a drawn scene, the home shows an arena stage composed from the chapter's own pixel art (`docs/DESIGN.md`, "League redesign").

**Brief to Media & Creative:** the six parts above, with sizes, by Monday 14 December to be live before the regular wave's promotion; any later date still works, since the theme swaps without other changes.

The league does not load the landing's 3D scene: its hero is a still image, so the page stays light on phones.

## 10. Quality bars

- **Accessibility:** WCAG 2.2 AA. Pixel fonts never carry body or form text. Keyboard and screen-reader paths for every flow; reduced motion respected.
- **Performance:** the landing's Largest Contentful Paint under 2.5 s on a mid-range Android phone on 4G; the submission page loads its PDF reader only when a file is chosen.
- **Time:** the server's clock decides every deadline. Pages say "Rabu, 6 Januari 2027, 23.59 WIB" and add the device's own time ("00.59 di perangkatmu") when the device is not on UTC+7.
- **Deadline days** (6 and 16 January, and the final on 17 January): no deploys from 48 hours before until the deadline passes; a backup form prepared and announced in the guidebook, opened by staff only if the league is down for more than 15 minutes; someone watching the incident channel and the backend logs for the last 4 hours.
- **Capacity:** 300 teams submitting within 30 minutes. Files go straight to R2 and never through Convex; the self-hosted backend has no plan caps, so the limit is the VM, which the load test measures. The league shares the chapter's one Convex deployment (D21).
  - Production Convex runs on `aws-dev` since 26 November ([ADR 0016](decisions/0016-production-on-mitya-and-aws.md)). The load figures of 16 November (#343) came from the old host, so the M3 load test measures again, on a replica restored from a backup, never on production.
  - The favourite vote is on Instagram (D15), so it brings no sign-ins. The likeliest sign-in spike is the last hours before registration closes on 4 January, 23.59: many first Google sign-ins at once, each writing a new account. Google sign-in and its callback skip the auth rate limiter since #326, so nothing caps that spike but the backend. The load test includes it.
- **Security:** private storage, signed URLs that expire in minutes, revocable judge links, rate limits, files checked by content not by extension, no executable formats accepted. Payment webhooks are signed and checked for age, and the payment key can only create and read payments (8.4).
- **Privacy:** `/privasi` and `/ketentuan` describe the participant profile before sign-up opens, Ngonlenin and the data sent to it before payment opens, the registration documents before they are collected, and submissions, scores and certificates before uploads open. The league holds no votes (D15). Submitted files and participant profiles are deleted on 30 June 2027, except winners' work that teams agreed to show and what a certificate check needs (D18, D19).

## 11. Delivery plan

Each milestone is a stack of pull requests under about 500 lines each, ready on staging before its release.

| Milestone | Staging | Released | Contents | Issue |
| --- | --- | --- | --- | --- |
| M1a Sign-up and registration | Fri 4 Dec | Sun 6 Dec | Participant profile and league sign-up without member onboarding, with its `/privasi` and `/ketentuan` lines; team home steps (Profil, Tim, Pendaftaran) with "Langkah berikutnya"; "Daftar" locking the wave and price; the main button following the visitor; guidebook, rubric and helpdesk links once set; participant copy | #458 profile, #459 steps and registration, #460 button and links |
| M1b Payment | Wed 9 Dec | Thu 10 Dec | Ngonlenin payment (create, webhook, polling, staff table, the `/privasi` and `/ketentuan` lines); invite sharing; the `#cari-tim` pointer; the price block, hidden until set; theme slot with the "Level Select" placeholder | #461 payment, #462 sharing and `#cari-tim`, #463 theme and prices |
| M2 Submissions | Fri 18 Dec | Mon 21 Dec | Each track's own intake from its guidebook (8.6), with checks per track: every track's proposal, poster and originality statement; Software Development's repository, deployment and video links; UI/UX Design's Figma link, work-history proof and design system; Business Plan's canvas and financial model. Then storage, draft, the judge preview, the captain's submit and replace, receipts, screening, staff table, `/privasi`. Also the registration documents (8.2) and the roster lock at the close of registration (8.3), both live before 4 January | #180, and new issues for the documents and the lock |
| M3 Deadline readiness | Wed 30 Dec | Thu 31 Dec | Load test on a replica (section 10), deadline banners, runbook, backup form; freeze from Mon 4 Jan, 23.59 | #180 |
| M4 Judging | Wed 6 Jan | Thu 7 Jan, after 23.59 on the 6th | Sheet sync per track, judge links, export, score import and ranking on each track's rubric, penalties | #181 |
| M5 Finalists | Fri 8 Jan | Sun 10 Jan | Finalist states, confirmation by 11 January, 23.59, and reserves; `/finalis` linking to the vote on Instagram; the pitch deck upload; final schedule; freeze from Thu 14 Jan, 23.59 to the end of the final | #182 |
| M6 Results | Mon 18 Jan | Tue 19 Jan | `/hasil` with the favourite per track entered by staff, certificate names, certificates and their check | #182 |
| M7 Awarding and after | Wed 27 Jan | Thu 28 Jan | Pass and check-in, Apresiasi; the gallery in February | #182 |

M1 is split in two because registration opens on Monday 7 December and payment does not have to: "Daftar" locks the price, and teams pay it once M1b is live (D22). No item moved between the halves, but two dependencies decide what each carries. The wave prices exist as data in M1a, null until Program & Development sets them, because "Daftar" locks them; M1b only shows them. The participant profile's `/privasi` and `/ketentuan` lines ship in M1a, because the profile collects personal data from its first day, while Ngonlenin's lines wait for M1b.

If time runs short, P1 items drop first. Within M1b, payment ships first. M2 and M3 never slip: the deadline is fixed. Changed 5 Dec 2026: per P&D's guidebook draft, M2 carries each track's own items, and M5 has no vote and is released before finalists are announced on 11 January.

## 12. Decisions taken in this draft

Each is a working choice so the build can start. Confirming or changing one is a one-line reply; an accepted decision that later work could undo by accident gets an ADR. A changed decision keeps its number and says what changed and when; decisions Aldio settled on 1 December 2026 say so in the last column, and new ones start at D19. Decisions that Program & Development's guidebook drafts changed say "Changed 5 Dec 2026: per P&D's guidebook draft".

| No. | Decision | Why | Confirm with |
| --- | --- | --- | --- |
| D1 | The league stays on `league.gdgocipb.com`. A themed domain, if wanted for posters, only redirects there | One login across both hosts needs both under `gdgocipb.com` (ADR 0008); another domain means a second sign-in and another OAuth origin | Aldio |
| D2 | Pixel base plus a swappable season theme; "Level Select" placeholder until the theme is chosen; fixed track colours | The look stays the chapter's while the theme is open; nothing waits on it | Aldio, Media & Creative |
| D3 | Participant pages in Indonesian only | The competition is national within Indonesia; one language halves copy work | Director P&D |
| D4 | Tech League is open to active SMA/SMK (or equivalent) students and active D3, D4 and S1 students, members of the chapter or not, and every team member has an account and a completed participant profile. Changed 8 Dec 2026: the guidebooks' "di Indonesia" is dropped from the site (#799), answering a participant who asked whether one team can have students in Indonesia and Indonesian citizens doing S1 abroad. Changed 5 Dec 2026: per P&D's guidebook draft, which sets who may enter; it was open to everyone, and non-members still enter through the participant profile. Changed 1 Dec 2026: the profile was the member profile, which made every participant a member. This reverses #33 decision 3, which ADR 0008's context cites; the ADR's decision, one app and one login, still holds | Certificates, receipts and team channels are per person; a national competition should not need chapter membership, and member recruitment closed on 30 November | Settled by Aldio, 1 Dec; who may enter: P&D's guidebook draft, 5 Dec; "di Indonesia" dropped: P&D (Badzlan), 8 Dec, confirmed by Aldio |
| D5 | Living in Bogor is not required for Tech League. Changed 1 Dec 2026: the participant profile never asks where a participant lives, so `/bergabung`'s rule does not reach the league | The competition is national | Settled by Aldio, 1 Dec |
| D6 | Teams form only from 7 December, inside `techLeague.registration`. Changed 1 Dec 2026: was teams forming before registration opens. #455 and #456 (merged 29 November) close forming and joining outside the window; `LEAGUE_TEAMS_OPEN` opens them early only on staging's development deployment | The landing, Daftar and the server give one date; finishing profiles before 7 December takes the early rush instead | Settled by Aldio, 1 Dec |
| D7 | Registration and payment happen on the league, through Ngonlenin (8.4). Changed 1 Dec 2026: was Program & Development's form with the import, and payment in the platform was a non-goal | A team sees its own state and pays at its locked price without waiting for an import; staff stop matching rows by email | Settled by Aldio, 1 Dec; the vendor is D20 |
| D8 | Teammate search happens in a Discord forum channel, not by the committee | Zero committee load; the server already exists | Director P&D, C&E |
| D9 | Deadlines at 23.59 WIB (the works on 6 January, the pitch deck on 16 January), with no grace: the server's clock is the official time, and one minute late is refused. Registration closes earlier, at the end of 4 January. Changed 5 Dec 2026: per P&D's guidebook draft; it was 20.00 with a 15-minute grace for uploads already started, and registration closing with the works | Program & Development's rule | P&D's guidebook draft, 5 Dec |
| D10 | The captain submits the team's works and pitch deck; every member sees what was handed in and its receipt. Changed 5 Dec 2026: per P&D's guidebook draft; it was any member, with the receipt naming who submitted | The captain represents the team and sends its works | P&D's guidebook draft, 5 Dec |
| D11 | What each track submits comes from its guidebook, summarised in 8.6; each track has its own preliminary and final rubric, and the final takes only a pitch deck. Changed 5 Dec 2026: per P&D's guidebook draft; it was one deck, PDF only, for every track plus a few per-track links | The tracks' works differ: code, a design, a business plan | P&D's guidebook draft, 5 Dec |
| D12 | Teams can replace their final submission until the deadline; the latest counts. Changed 6 Dec 2026: participants see no versions or draft, only what is handed in and when it last changed; each save stays recorded for staff | Teams submit early and refine instead of all at the last minute; "no changes after the deadline" still holds | Director P&D |
| D13 | Finalists confirm attendance by 11 January, 23.59 WIB, the day they are announced; a finalist that withdraws is replaced by the next reserve. Changed 5 Dec 2026: per P&D's guidebook draft; it was 14 January, 12.00, with reserves until 18.00 | The Technical Meeting is on 12 January and must know who comes | P&D's guidebook draft, 5 Dec; how long a reserve has: open |
| D14 | The captain's WhatsApp is asked only at finalist confirmation | Least personal data; it is only needed on final day | Aldio |
| D15 | The favourite vote runs on Instagram (`@gdgoc.ipb`), on the finalists' posters, from 11 to 19 January, 23.59 WIB; the league links to it and holds no vote. Changed 5 Dec 2026: per P&D's guidebook draft; it was a vote on the league, one per Google account per track, closing on 20 January, 12.00 | Program & Development's choice; the posts also promote the chapter's account | P&D's guidebook draft, 5 Dec |
| D16 | Teams are not anonymous at any stage: proposals carry the team's and members' names, and file names the team's and captain's. Changed 5 Dec 2026: per P&D's guidebook draft; anonymity was to end when finalists were announced | Program & Development's templates name the team; conflicts of interest are handled by swapping the judge | P&D's guidebook draft, 5 Dec |
| D17 | Files in Cloudflare R2, falling back to the self-hosted backend's storage | R2 downloads are free and keep judges' traffic off the VM; the fallback needs no new account | Aldio |
| D18 | Files deleted on 30 June 2027, except winners' work shown with consent | Ends with the chapter period; keeps no more than needed | Lead |
| D19 | The participant profile is its own record (`leagueParticipants`), not `memberProfiles`. A member's is prefilled from their member profile. League functions check a participant instead of `requireMember`. Participant profiles are deleted on 30 June 2027 with the season's files | Entering a competition should not add anyone to the member roster, ask for Instagram, sync Discord roles or issue a member card; a table of its own keeps its own retention | Settled by Aldio, 1 Dec; the deletion date: Lead |
| D20 | Ngonlenin (merchant `gdgocipb` in production, `gdgocipbstaging` on staging) is the payment vendor, with QRIS by default and VA as the alternative ([ADR 0020](decisions/0020-league-payments-through-ngonlenin.md)) | A licensed gateway underneath (AsteriPay, formerly iPay88 Indonesia); an API to create and read payments with a signed webhook; the merchant already exists. Fees and risks in 8.4 | Confirmed by the Lead, 5 Dec 2026 |
| D21 | The league stays on the one Convex deployment, with no separate backend or database | One login across `www` and `league` needs one Better Auth on one backend (ADR 0008); teams, the import, the staff page and the access log are already there; files go straight to R2, never through Convex; a second backend doubles deploys, backups (one export at a time), env and monitoring. Separation comes from D19 and per-table retention | Settled by Aldio, 1 Dec |
| D22 | "Daftar" locks the wave and its price on the server; the team pays within a window Program & Development sets, at that price | A team keeps the wave it registered in even when it pays later, and payment can ship after registration opens (M1b) | Settled by Aldio, 1 Dec; the window: Director P&D |
| D23 | Registration documents, as working answers of 6 Dec 2026: uploaded while registration is open (7 December to 4 January, 23.59 WIB) and, since 11 December (#857), only by a team that has paid; once every document is uploaded the status reads "Terkumpul", with "Diminta ulang" and "Diterima" taking over when they apply; JPG, PNG or PDF up to 2 MB (5 MB until QA's round of 6 December; files already stored stay), a screenshot being enough for the two Instagram proofs; verified by owners, admins and members an owner grants the role; a team is "Diterima" once it is paid and every current member's three documents are accepted. The captain can replace or delete a document the committee has not accepted, inside the same window (#827); an accepted one is locked until a reviewer asks again. Each is one value in `src/lib/league-document.ts` | The guidebooks name the documents but not when, in what form, or what "diterima" needs; registration opens on 7 December | Settled by Aldio, 6 Dec; Program & Development to confirm |
| D24 | A team hands in its works only after every member's registration documents are uploaded; uploaded is enough, accepted or not | The documents show who is taking part before their work is judged; counting an asked-again document as uploaded keeps a late review from locking a team out | Settled by Aldio, 6 Dec |
| D25 | Once a team is registered ("Daftar" pressed and not lapsed, or paid), a member leaves and a team withdraws only by a signed statement (PDF, 2 MB, from Program & Development's templates) that staff confirm or refuse with a reason. A confirmed member leaves the team with their documents; a confirmed team is marked "Mengundurkan diri" and can no longer hand in works. The fee is not returned | A registered team should not lose a member, or drop out, without a statement and the committee knowing | Settled by Aldio, 6 Dec |
| D26 | Participants pay the payment service fee on top of the registration fee: the league asks Ngonlenin for the total that nets the price, per method ([ADR 0021](decisions/0021-participants-pay-the-payment-service-fee.md)) | The chapter should net the registration fee, and Ngonlenin can't charge the payer more by itself | Settled by Aldio, 7 Dec 2026 |
| D27 | Nobody signs in or saves a participant profile on the league before registration opens at 14.00 WIB on 7 December: the main button and the header offer no "Daftar", Daftar shows the opening and its countdown, and `league.saveProfile` refuses with `PROFILE_CLOSED`. Staging's `LEAGUE_TEAMS_OPEN` opens them early; members on the main host are not affected; the twibbon maker and the content pages stay open. Changed 7 Dec 2026: profiles could be saved before 7 December | A button beside a countdown to the opening must not invite a sign-in | Settled by Aldio, 7 Dec |
| D28 | Once a team is registered, the captain may ask to remove a member: a reason and a signed statement (PDF, 2 MB) that staff confirm or refuse with a reason, like a withdrawal. Confirmed, the member leaves as with the captain's removal before "Daftar" (documents, Discord roles, a new invite code, a note on their Status Tim); refused, nothing changes. Staff see a team with a waiting request pinned on the Tech League staff page. Program & Development still owe the statement's template | A registered team may need to drop a member who will not withdraw, and the committee should know why | Settled by Aldio (Web Tech), 7 Dec 2026 (option B of question 23, #672) |

## 13. Open questions for Program & Development and the Lead

The platform reads these from config, so none blocks the build; each blocks the copy or a launch. On 5 December 2026 Program & Development's guidebook drafts answered several of them. Each item says whether it is answered, partly answered or still open, and new questions from the drafts follow.

1. **Answered.** The price of each wave, and whether it is per team or per person (B2): Rp69.000 per team in the early wave and Rp79.000 in the regular wave.
2. **Answered.** Who may enter: active SMA/SMK (or equivalent) students and active D3, D4 and S1 students, not only in Indonesia since 8 December (D4). Teams may mix schools, campuses and levels.
3. **Open.** The payment window after "Daftar", whether it may run past the close of registration, and what happens when it passes unpaid. No guidebook sets it, so Web Tech's working value stands (8.4).
4. **Answered.** There are no refunds, including when a team withdraws or is disqualified, and the payment service fee isn't refunded either. Ngonlenin's fees sit on top of the price: participants pay them (Aldio, 7 December 2026, D26).
5. **Open, for the Lead.** Ngonlenin's platform fee for `gdgocipb` (2.5% or 5%), which sets the totals teams pay: the site works with 2.5% (`techLeagueFees.service.platformPercent`) until it is confirmed, and Ngonlenin's commitment to keep its v1 merchant API live until at least 30 January 2027 (D20).
6. **Answered.** Team size: 2 to 4 (K4).
7. **Partly answered.** The prizes: uang pembinaan and a certificate for Juara 1, 2, 3 and Favorit, plus a trophy in UI/UX Design and Business Plan. Still open: the amounts, which differ between the scenarios in Program & Development's budget, and whether Software Development's winners get a trophy.
8. **Partly answered.** The rubrics per track are in the guidebooks (B1). Still open: the judges. The dashboard sheet plans two from inside the chapter per track for the preliminary, and two per room at the final, but names none.
9. **Partly answered.** The poster: Software Development's preliminary rubric scores it, and UI/UX Design and Business Plan use it for the vote.
10. **Answered.** Links next to the files: each track's own links are part of its submission (8.6).
11. **Partly answered.** The preliminary runs from 7 to 10 January (T2). Who judges it is open (item 8).
12. **Answered.** Final day: 10 minutes of presentation, then 10 of questions, on Zoom, with the three tracks in parallel rooms and two judges per room.
13. **Partly answered.** The awarding is offline on 30 January. Each winning team sends at least one member, or forfeits the prize, and travels at its own cost (T3). Still open: the venue.
14. **Open.** Who signs the certificates.
15. **Open.** The season theme.

New questions from the drafts:

16. The reserve extension on 5–6 January: what would open it, and at what price. Program & Development's budget lists Rp89.000 for it, and a "special case" price of Rp50.000 that the drafts do not explain.
17. The final preparation: 12–16 January in the guidebooks, 11–16 January in the dashboard sheet.
18. Business Plan's FAQ says to upload by 4 January, 23.59 WIB, while its own timeline and the other guidebooks say 6 January.
19. Late at the final: a finalist is withdrawn after 15 minutes in Software Development and Business Plan, and after 10 minutes in UI/UX Design.
20. UI/UX Design's pitch deck is a "PPT" with no format or size; the other two ask for a PDF of at most 20 MB and 15 slides.
21. Whether the preliminary counts toward the winner in Software Development and Business Plan, as it does in UI/UX Design (60/40).
22. **Working answer (D23, D24).** The registration documents: uploaded before registration closes, by a team that has paid (#857: before 11 December 2026 payment and documents did not wait for each other), and "Diterima" needs both. Still open: what happens to a paid team whose document is never accepted, since there are no refunds; and how a team that misses the documents' close on 4 January hands in its works by 6 January, since "Kumpulkan" waits for the documents.
23. **Working answer (D25, D28).** Withdrawals. Settled 7 Dec 2026: the captain of a registered team may ask the committee to remove a member, with a reason and a signed statement (D28). Still open: whether a team that falls below two members after a withdrawal or a removal may compete, and whether a withdrawn team may be reinstated.
24. How long a reserve finalist has to confirm once a finalist withdraws.
25. The drafts still hold placeholders: the templates, the twibbon, the official channel and the guidebook's own link.

## 14. Platforms studied

Read on 24 November 2026 from public pages and help centres. Devpost's event pages and Kaggle's docs could not be fetched directly, so those come from their help centre and rules pages.

| Platform | What this document takes | Where |
| --- | --- | --- |
| [Devpost](https://help.devpost.com) | A main button that changes with the participant's state; submissions editable until the deadline with a history; a review notice for teams that submit early; one vote per account per project, counts never shown, likes not counted | 5, 8.1, 8.6, 8.7, 8.9 |
| [ETHGlobal](https://ethglobal.com/showcase) | Published judging criteria; a dashboard that shows each finalist its pitch slot; deadlines stated with their time zone; videos checked for length at upload | 8.6, 8.7, 8.8 |
| [Kaggle](https://www.kaggle.com/docs/competitions) | Rules accepted by every member; a dated team lock; the leader as the main contact | 8.3, 8.6 |
| [MLH organiser guide](https://guide.mlh.com) | Minimal personal data at registration; at least three judges per entry and ranking to even out strict and lenient judges; a check of winners before announcing | 8.2, 8.7 |
| Taikai, DoraHacks | No voting for your own team; an audit of votes before results. Not taken since 5 December: the vote is on Instagram (D15) | 8.9 |
| [COMPFEST](https://compfest.id), [Hology](https://hology.ub.ac.id), [Arkavidia](https://arkavidia.com), Gemastik | A countdown to the next deadline in WIB, early bird and extended waves, create-or-join on one page, a showcase with login to vote; and what to avoid, below | 6, 8.1, 8.3 |

What Indonesian student competitions often do, and what this document does instead:

- **Personal WhatsApp numbers as the helpdesk.** The Bantuan menu and the FAQ first; Program & Development also name a contact per track (8.11).
- **No receipt**, so teams keep screenshots as proof of upload. A receipt per submission with each file's hash (8.6).
- **Rules only in a Drive PDF, FAQ answers missing, dates "TBA".** Rules, rubric and FAQ on the page, with dated changes (8.1, 8.11).
- **Finalists named only in a PDF letter or an Instagram post.** The team home changes, with a confirm button and its deadline (8.8).
- **Votes by social media likes, or free entry for sharing posts.** This draft proposed a vote on the league with sign-in and audit; Program & Development keep the vote on Instagram, and the league links to it (D15, 8.9).
