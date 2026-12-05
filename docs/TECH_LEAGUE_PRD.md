# Tech League platform: product requirements

- Status: Draft for review
- Season: 2026/27, on Program & Development's timeline of 11 November 2026 (#222)
- Date: 2026-11-24, updated 2026-12-01 with the decisions Aldio settled that day, and 2026-12-05 when the Lead confirmed D20
- Owners: Web Tech (Aldio) for the platform; the Director of Program & Development for the competition and its rules
- Links: epic #33; #179, #183, #192 and #455 (shipped); #180, #181, #182, #245 and #458 to #463 (open); [ADR 0008](decisions/0008-league-subdomain-one-app-shared-login.md), [ADR 0016](decisions/0016-production-on-mitya-and-aws.md), [ADR 0020](decisions/0020-league-payments-through-ngonlenin.md)

This document says what `league.gdgocipb.com` must do for participants, voters, judges and the committee from now until the season closes, and in what order it ships. Where the competition's rules are not settled yet, it takes a working decision so the platform can be built, and lists it in [Decisions taken in this draft](#12-decisions-taken-in-this-draft) for Program & Development and the Lead to confirm or change. Competition rules stay theirs: this document only says how the platform carries them. On 1 December 2026 Aldio (Web Tech) settled several of them: the league is open to non-members, teams form only from 7 December, teams register and pay on the league, and the league stays on the one Convex backend. Section 12 marks each change.

Priorities: **P0** ships this season by its milestone, **P1** ships this season if time allows, **P2** waits for a later season.

## 1. Summary

Tech League is the chapter's flagship competition: national, paid, and team-based, in three tracks (Software Development, UI/UX Design, Business Plan). Anyone can enter, member or not: each participant makes a participant profile on the league, which does not make them a member (D4, D19). A team of 2 to 4 forms from 7 December, registers and pays on the league through Ngonlenin (D7, D20), sends one final work and a poster by 6 January 2027, external judges pick five finalists per track, the finalists pitch online on 17 January, the public picks a favourite per track, and winners are celebrated offline on 30 January.

The committee is 8 to 10 people, fully online, with no mentors and one helpdesk. The platform's job is to make the competition run itself: every participant should always know where their team stands and what to do next without messaging anyone, every submission should arrive intact and on time, and every committee task that repeats per team (screening, sheets, certificates) should be a button, not a spreadsheet session.

## 2. Where it stands today

Shipped on the league host (README, "Tech League"; [DASHBOARD.md](DASHBOARD.md#tech-league-teams)):

- `league.gdgocipb.com` (staging `league.gdgocipb.space`), served by this app with one login shared with the chapter site (ADR 0008).
- A landing with the three tracks, the registration state for the current date, the full timeline by phase, and a FAQ.
- `/daftar`: Google sign-in, member onboarding on the main site, then create a team or join one with an invite code or link, confirmed before joining. Captains share, replace, hand over, remove, rename and change track.
- Since #456 (29 November), forming and joining a team open only inside `techLeague.registration`, from 7 December; before that Daftar says when. `LEAGUE_TEAMS_OPEN=true` opens them early, and is only for staging's development deployment.
- Every league function checks `requireMember` (`convex/access.ts`): signed in, member onboarding finished, account active. Finishing member onboarding makes the account a Member of the chapter (`/privasi`), so today only members can enter. Member open recruitment closed on 30 November 2026.
- Staff: every team at `/dashboard/tech-league` with a CSV, and the import of Program & Development's registration form results, matched by the captain's email.

Not built yet: the participant profile (8.2), payment (8.4), submissions (#180), the judging sheet (#181), finals, passes and certificates (#182), Discord team channels (#245), the favourite vote, announcements, and any theme. Issues #180 to #182 still carry the dates of 4 November and are updated to section 6 once this document is accepted.

## 3. Goals, non-goals and measures

**Goals**

1. A team can go from "I saw a poster" to "registered, paid and working" in one sitting on a phone, whether or not its members are GDGoC IPB members.
2. No submission is lost, late by the platform's fault, or disputed for lack of evidence.
3. Participants answer their own questions from their team page and the FAQ; the helpdesk gets the rest.
4. Judges get anonymous, complete, openable work without logging in anywhere.
5. Every repeated committee task per team is automated: screening checks, the judging sheet, ranking, certificates.
6. The league looks like GDGoC IPB (pixel, Google colours) and carries a season theme that can change without a redesign.

**Non-goals this season**

- Membership through the league. Entering Tech League does not make anyone a GDGoC IPB member: no member roster or count, no Instagram step, no Discord role sync, no member card (D19).
- A second backend or database for the league (D21).
- Payouts or transfers from the platform. The payment key can create and read payments, nothing else (8.4).
- A judge portal; judges score on a Google Sheet (#33, decision 4).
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
| Helpdesk questions per registered team | Under 0.5 | Helpdesk form count |
| Rows in the judging sheet after the deadline | All final submissions within 1 minute each | Sheet sync status |
| Certificates issued after results | Within 24 hours, for every eligible member | Staff page |

## 4. People and what they come to do

| Who | Comes to | Signs in |
| --- | --- | --- |
| Visitor | Learn what Tech League is, the tracks, prices, prizes, dates and rules; decide to join | No |
| Captain | Form the team, invite teammates, register and pay, submit, confirm as finalist; the committee's one contact | Yes, with a participant profile (D19) |
| Teammate | Join with an invite, see the team's status, upload drafts, submit if needed | Yes, with a participant profile (D19) |
| Voter | Vote for a favourite finalist per track, share a finalist's poster | Yes, Google only, no profile (D15) |
| Judge | Open anonymous work from the sheet, score it there | No |
| Committee staff | Check payments and mark backup transfers paid, screen submissions, run the sheet, confirm finalists, run the final, issue certificates | Yes, staff |
| Treasurer | Reconcile the payments export with Ngonlenin's settlements | Staff, the export only |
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
| Now to Sun 6 Dec 2026 | Landing, rules and rubric; from 6 December, sign-in and the participant profile (M1a). Teams cannot form yet (D6, #456) | Daftar / Lengkapi profil, then "Tim dibentuk mulai 7 Desember" |
| Mon 7 to Wed 9 Dec | Teams form; registration opens at the early wave, and "Daftar" locks the wave and its price (D22) | Daftar / Bentuk tim, then Selesaikan pendaftaran |
| Thu 10 Dec to Mon 4 Jan 2027 | Regular wave; payment opens on the league (M1b), and teams registered earlier pay at their locked price | Same, then Bayar pendaftaran |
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

The season's dates, hours and wave prices live in `src/lib/tech-league.ts`, so a change from Program & Development is one pull request, and every page reads the state from them.

## 7. Pages on the league host

| Path | For | Priority |
| --- | --- | --- |
| `/` | Landing: status button, tracks, prices, timeline, prizes and judges once set, FAQ, latest announcements | P0 (exists, extended) |
| `/kategori/<track>` | Per track: the challenge, what to submit, the rubric summary, judges | P1 |
| `/daftar` | Sign-in, the participant profile, invite confirmation; signed in, the team home (8.5) with registration and payment | P0 (exists, extended) |
| `/daftar/karya` | The team's submission: draft, checks, preview, submit, receipts | P0 |
| `/daftar/final` | Finalist confirmation, pitch deck, final schedule, pass | P0 |
| `/finalis` | Finalists by track, posters, and the favourite vote while it is open | P0 |
| `/pengumuman` | Announcements, newest first | P1 |
| `/hasil` | Winners and favourites; later the season gallery | P0 for results, P2 for the gallery |
| `/sertifikat/<id>` | Public check that a certificate is genuine | P0 |
| `/berkas/<token>` | Judges' file links from the sheet (#181) | P0 |

Member pages (`/dashboard`, `/onboarding`) stay on the main host, as ADR 0008 set. The participant profile is a league page, not member onboarding, so signing up never leaves the league.

## 8. Requirements by journey

### 8.1 Discover

- **P0** The main button follows the visitor: signed out "Daftar"; no participant profile "Lengkapi profil"; no team "Bentuk tim" (before 7 December it reads "Tim dibentuk mulai 7 Desember" and opens the team home); team not registered "Selesaikan pendaftaran"; registered and not paid "Bayar pendaftaran"; paid "Kumpulkan karya"; submitted "Lihat karya tim"; then the selection, finalist and result states of section 6.
- **P0** Prices per wave, with the current wave and when it ends ("Harga gelombang awal berlaku sampai Rabu, 9 Desember"). Hidden until Program & Development sets the amounts.
- **P0** A countdown to the next deadline, in WIB, with the local-time hint.
- **P0** Links to the guidebook, the rubric and the helpdesk (`guidebookUrl`, a new `rubricUrl` and `helpdeskUrl` in `src/lib/tech-league.ts`). Each appears once it is set, like `guidebookUrl` today.
- **P0** Per track: the one-paragraph challenge and what to submit (8.6), so a visitor sees the work before paying.
- **P1** Prizes and judges sections, hidden until set.
- **P1** How many teams have formed per track, shown only from 20 teams, so an early page never looks empty.
- **P1** Track pages (`/kategori/<track>`) with the rubric written out on the page, not only in a PDF, and the latest three announcements on the landing.
- **P1** A dated list of guidebook changes, posted as announcements, so a rule change is never silent.

### 8.2 Account and profile

Tech League is open to everyone, members or not (D4). Member open recruitment closed on 30 November 2026, and entering the league must not make anyone a member.

- **P0** Every team member has their own account and a completed participant profile, not only the captain (D4). This answers #33 open decision 2 and is what certificates, receipts and the Discord channel need.
- **P0** The participant profile is its own record, not a member profile (D19): a `leagueParticipants` row per account and season with name, level (Mahasiswa or Siswa SMA/SMK), campus or school, and study program or major. It never creates a `memberProfiles` row, so a participant is not in the member roster or its counts and gets no Instagram step, no Discord role sync, no member card and no dashboard.
- **P0** Sign-up stays on the league: Google sign-in, then "Lengkapi profil peserta" on `/daftar`, without member onboarding. It asks nothing about where the participant lives (D5).
- **P0** A member who joins reuses their member profile: the participant form is prefilled from it, and they confirm it. The two records stay separate afterwards, so each keeps its own retention.
- **P0** League functions check a participant instead of `requireMember`: a new check in `convex/access.ts` that the caller is signed in with a verified email and has a complete participant profile this season. A member account that staff deactivated is still refused, as today. Staff functions keep `requireStaff`.
- **P0** `/privasi` and `/ketentuan` describe the participant profile, who sees it and how long it is kept, before it opens. Today `/privasi` says Google sign-in is only for member accounts and that Tech League uses the member account, so both lines change with it. The first sits in "Data dari akun Google", which was to stay unchanged while Google's brand verification runs (#449), so Aldio times that edit.
- **P0** Before certificates are issued, each member sees "Nama di sertifikat" with their profile name and can fix it until results day.
- **P0** The captain gives a WhatsApp number only when confirming as a finalist, for final-day emergencies (D14). No phone numbers are collected before that.

### 8.3 Team

Exists: create, join by invite code or link with confirmation, hand over, remove, leave, rename, change track until the first submission, 2 to 4 members (`leagueTeamSize`), and forming and joining only while registration is open (#456).

- **P0** Teams form and join only from Monday 7 December, 00.00 WIB, to the close of registration (D6). Before that the team home says when, and participants can finish their profiles, so day one is about forming and registering, not signing up.
- **P0** Joining a team needs a complete participant profile. Members already in a team keep their place and see the Profil step with their prefilled profile to confirm; the team cannot register until they do.
- **P0** The roster locks at the submission deadline: no joining, leaving, removal or renaming after it. If Program & Development sets a fee per person, it also locks when the team pays.
- **P0** "Bagikan undangan" opens the phone's share sheet, with a WhatsApp option carrying the invite link and a ready line of text.
- **P0** "Belum punya tim?" points to a `#cari-tim` forum channel in the chapter's Discord server, where people look for teammates themselves (D8). The committee does not match people.
- **P1** Discord role and private channel per team (#245).
- **P2** A teammate board on the league itself.

### 8.4 Registration and payment

Teams register and pay on the league, through Ngonlenin (`ngonlenin.id`, merchant `gdgocipb` in production and `gdgocipbstaging` on staging) (D7, D20). This replaces Program & Development's registration form and the import (#183). Registering and paying are two steps: "Daftar" locks the wave and its price, and the team pays later at that price (D22), so payment can ship after registration opens (section 11).

The step on the team home has four states: "Belum terdaftar"; "Menunggu pembayaran" (wave and price locked, with the deadline to pay); "Terdaftar" (paid); and "Batas bayar lewat", when the window passed unpaid and the lock lapsed, so the team registers again at that day's wave unless Program & Development rules otherwise (section 13).

Registering:

- **P0** "Daftar" is the captain's. It needs 2 to 4 members, every member's participant profile complete, and the captain's acceptance of the terms ("Kami sudah membaca Syarat Penggunaan"), stored with the time. The guidebook joins the line, linked ("Kami sudah membaca guidebook dan Syarat Penggunaan"), once `guidebookUrl` is set, so no one confirms reading a guidebook they cannot open; the lock keeps whether it was part of what the captain accepted. Teammates see what is missing and "Kapten timmu yang mendaftarkan tim."
- **P0** One mutation locks the registration on the server's clock: the wave of that moment, its price from `src/lib/tech-league.ts`, and the deadline to pay from Program & Development's window. If the prices are not set yet, the wave is locked and the team pays that wave's price once set. Pressing again changes nothing. Teams that register before payment opens get their window from the moment it opens.
- **P0** The step shows the wave, the amount and the deadline ("Gelombang awal · Rp… · bayar sebelum Sabtu, 12 Desember, 23.59 WIB").

Paying:

- **P0** The captain presses "Bayar pendaftaran" and picks QRIS (the default) or a virtual account. A Convex mutation first claims the team's one active payment: a pending payment that has not expired is shown again, QR and all, and a new one is created only after it expires. Ngonlenin's create has no idempotency key, so this claim is what stops a double tap or a second device from making two payments.
- **P0** A Convex action then calls `POST https://ngonlenin.id/api/v1/payments` with the Bearer API key and `amount` (the locked price, in rupiah), `method` (`qris` or `va`), `customerName` and `customerEmail` (the captain's, both required), `externalId` and `returnUrl` (the team home). `externalId` is a short reference of ours per attempt, never the team code (#192), at most 30 characters once dashes are removed, since Ngonlenin turns it into the gateway's `RefNo`. The action stores `paymentTransactionId`, the `qrCode`, `paymentUrl` or `vaNumber`, and `expiresAt` (60 minutes by default). A claim whose call fails is released, so the captain can try again.
- **P0** Ngonlenin sends `payment.paid` to a Convex HTTP action. It checks `x-ngonlenin-signature`, `sha256=<hex>` of HMAC-SHA256 with the webhook secret over `timestamp + "." + rawBody`, in constant time, and refuses an `x-ngonlenin-timestamp` older than 5 minutes. It processes each `paymentTransactionId` once, re-reads `GET /api/v1/payments/:id`, and marks the team "Terdaftar" only when that read says paid for the locked amount. The payload (`paymentTransactionId`, `status`, `amount`, `merchantId`, `orderId`, `paidAt`) has no `externalId` or metadata, so the team is found by its stored `paymentTransactionId`.
- **P0** The webhook is sent once, with a 10-second timeout and no retry. A scheduled job polls `GET /api/v1/payments/:id` for every pending payment, every minute until it expires and once after, so a lost webhook only delays "Terdaftar". The webhook only makes it faster.
- **P0** The API key has only the "create payment" and "read payment" permissions, never "create transfer". The key and the webhook secret live only in Convex env. Staging uses its own key and its own live merchant, `gdgocipbstaging`, since Ngonlenin has no sandbox: a test there is a real payment, at the Rp1.000 test price (`LEAGUE_PAYMENT_TEST`) while a wave has no price. Without a key, the step says payment is not open yet.
- **P0** Ngonlenin gets as little personal data as possible: the amount, the method, the captain's name and email, our reference and the return URL. No teammates, campus or phone number. `/privasi` and `/ketentuan` name Ngonlenin and this data before payment opens.
- **P0** Once paid, every member sees "Terdaftar" with the amount, the time paid and the reference.
- **P0** Staff get a payments table (team, wave, amount, method, status, created and paid times, `paymentTransactionId`), "Tandai lunas" for a backup bank transfer with a required reason, and a CSV export for the treasurer. Each goes to the access log.

Costs and risks:

- Fees as read on 1 December: QRIS 0.7% and VA Rp3,500 flat, from the gateway underneath, AsteriPay (the rebranded iPay88 Indonesia, which is licensed), plus Ngonlenin's platform fee per merchant (2.5% or 5%, to confirm). Settlement is T+3 to the chapter's bank account.
- Ngonlenin's merchant API lives in its current app; a newer stack being built has no merchant API yet. The chapter asks Ngonlenin to keep the v1 API live until at least 30 January 2027.
- The webhook has no retry, which the polling covers, and create has no idempotency, which the one active payment per team covers.
- If Ngonlenin is down, staff record backup bank transfers with "Tandai lunas".

Whether the fee is per team or per person, the payment window and the refund rule are Program & Development's (section 13). This draft recommends per team: one payment by the captain at one price, so the roster and the amount never depend on each other.

### 8.5 Team home

The signed-in `/daftar` becomes the team's home for the whole season.

- **P0** A step list: Profil, Tim, Pendaftaran, Karya, Seleksi, Final, Sertifikat. Each step shows its state and deadline; the first unfinished one is open, with its action. Finished steps collapse to one line. M1a ships Profil, Tim and Pendaftaran; each later step comes with its milestone.
- **P0** Profil shows each member's own profile; Tim also shows which teammates still have to finish theirs.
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
- **P0** Voting needs a Google sign-in, not a participant profile or onboarding, as Bogor Run scores do. One vote per account per track; a voter can move their vote until the close. Members of a finalist team cannot vote in their own track.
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
- **P1** Email for the moments a team must not miss: joining a team, payment received, submission receipt, screening result, finalist, results. Sent through Cloudflare's email service on the chapter's account, if it can be enabled.
- **P2** A helpdesk inside the league, captains only, on the Tech Support queue's pattern.

### 8.12 Staff

Exists: teams by track, status and registration, a CSV, the registration import.

- **P0** Participants by team, with their profiles, on the Tech League staff page only; never in the member roster or its counts.
- **P0** Payments (8.4): the table, "Tandai lunas" with a reason, and the treasurer's export.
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

**Placeholder until the theme is chosen:** "Level Select", an arcade cabinet frame in the chapter's colours, shipped with the slot in M1b. The redesign of 5 December (#512) replaced it: the season is named "Agentic Era" and, until it has a drawn scene, the home shows an arena stage composed from the chapter's own pixel art (`docs/DESIGN.md`, "League redesign").

**Brief to Media & Creative:** the six parts above, with sizes, by Monday 14 December to be live before the regular wave's promotion; any later date still works, since the theme swaps without other changes.

The league does not load the landing's 3D scene: its hero is a still image, so the page stays light on phones.

## 10. Quality bars

- **Accessibility:** WCAG 2.2 AA. Pixel fonts never carry body or form text. Keyboard and screen-reader paths for every flow; reduced motion respected.
- **Performance:** the landing's Largest Contentful Paint under 2.5 s on a mid-range Android phone on 4G; the submission page loads its PDF reader only when a file is chosen.
- **Time:** the server's clock decides every deadline. Pages say "Rabu, 6 Januari 2027, 20.00 WIB" and add "21.00 di perangkatmu" when the device is not on UTC+7.
- **Deadline days** (6 and 16 January, and the final on 17 January): no deploys from 48 hours before until the deadline passes; a backup form prepared and announced in the guidebook, opened by staff only if the league is down for more than 15 minutes; someone watching the incident channel and the backend logs for the last 4 hours.
- **Capacity:** 300 teams submitting within 30 minutes. Files go straight to R2 and never through Convex; the self-hosted backend has no plan caps, so the limit is the VM, which the load test measures. The league shares the chapter's one Convex deployment (D21).
  - Production Convex runs on `aws-dev` since 26 November ([ADR 0016](decisions/0016-production-on-mitya-and-aws.md)). The load figures of 16 November (#343) came from the old host, so the M3 load test measures again, on a replica restored from a backup, never on production.
  - The likeliest sign-in spike is the favourite vote opening on 13 January, 12.00: many first Google sign-ins at once, each writing a new account. Google sign-in and its callback skip the auth rate limiter since #326, so nothing caps that spike but the backend. The load test includes it.
- **Security:** private storage, signed URLs that expire in minutes, revocable judge links, rate limits, files checked by content not by extension, no executable formats accepted. Payment webhooks are signed and checked for age, and the payment key can only create and read payments (8.4).
- **Privacy:** `/privasi` and `/ketentuan` describe the participant profile before sign-up opens, Ngonlenin and the data sent to it before payment opens, and submissions, scores, votes and certificates before uploads open. Votes are deleted after results, keeping only counts. Submitted files and participant profiles are deleted on 30 June 2027, except winners' work that teams agreed to show and what a certificate check needs (D18, D19).

## 11. Delivery plan

Each milestone is a stack of pull requests under about 500 lines each, ready on staging before its release.

| Milestone | Staging | Released | Contents | Issue |
| --- | --- | --- | --- | --- |
| M1a Sign-up and registration | Fri 4 Dec | Sun 6 Dec | Participant profile and league sign-up without member onboarding, with its `/privasi` and `/ketentuan` lines; team home steps (Profil, Tim, Pendaftaran) with "Langkah berikutnya"; "Daftar" locking the wave and price; the main button following the visitor; guidebook, rubric and helpdesk links once set; participant copy | #458 profile, #459 steps and registration, #460 button and links |
| M1b Payment | Wed 9 Dec | Thu 10 Dec | Ngonlenin payment (create, webhook, polling, staff table, the `/privasi` and `/ketentuan` lines); invite sharing; the `#cari-tim` pointer; the price block, hidden until set; theme slot with the "Level Select" placeholder | #461 payment, #462 sharing and `#cari-tim`, #463 theme and prices |
| M2 Submissions | Fri 18 Dec | Mon 21 Dec | Storage, draft, checks, judge preview, submit and replace, receipts, screening, staff table, `/privasi` | #180 |
| M3 Deadline readiness | Wed 30 Dec | Thu 31 Dec | Load test on a replica (section 10), deadline banners, runbook, backup form; freeze from Mon 4 Jan, 20.00 | #180 |
| M4 Judging | Wed 6 Jan | Thu 7 Jan, after 20.15 on the 6th | Sheet sync, judge links, export, score import and ranking | #181 |
| M5 Finalists and vote | Mon 11 Jan | Tue 12 Jan | Finalist states, confirmation and reserves, `/finalis`, the vote, pitch deck, final schedule; freeze from Thu 14 Jan, 20.00 to the end of the final | #182, new for the vote |
| M6 Results | Mon 18 Jan | Tue 19 Jan | `/hasil`, certificate names, certificates and their check | #182 |
| M7 Awarding and after | Wed 27 Jan | Thu 28 Jan | Pass and check-in, Apresiasi; the gallery in February | #182 |

M1 is split in two because registration opens on Monday 7 December and payment does not have to: "Daftar" locks the price, and teams pay it once M1b is live (D22). No item moved between the halves, but two dependencies decide what each carries. The wave prices exist as data in M1a, null until Program & Development sets them, because "Daftar" locks them; M1b only shows them. The participant profile's `/privasi` and `/ketentuan` lines ship in M1a, because the profile collects personal data from its first day, while Ngonlenin's lines wait for M1b.

If time runs short, P1 items drop first, then the vote falls back to Instagram (D15). Within M1b, payment ships first. M2 and M3 never slip: the deadline is fixed.

## 12. Decisions taken in this draft

Each is a working choice so the build can start. Confirming or changing one is a one-line reply; an accepted decision that later work could undo by accident gets an ADR. A changed decision keeps its number and says what changed and when; decisions Aldio settled on 1 December 2026 say so in the last column, and new ones start at D19.

| No. | Decision | Why | Confirm with |
| --- | --- | --- | --- |
| D1 | The league stays on `league.gdgocipb.com`. A themed domain, if wanted for posters, only redirects there | One login across both hosts needs both under `gdgocipb.com` (ADR 0008); another domain means a second sign-in and another OAuth origin | Aldio |
| D2 | Pixel base plus a swappable season theme; "Level Select" placeholder until the theme is chosen; fixed track colours | The look stays the chapter's while the theme is open; nothing waits on it | Aldio, Media & Creative |
| D3 | Participant pages in Indonesian only | The competition is national within Indonesia; one language halves copy work | Director P&D |
| D4 | Tech League is open to everyone, members or not, and every team member has an account and a completed participant profile. Changed 1 Dec 2026: the profile was the member profile, which made every participant a member. This reverses #33 decision 3, which ADR 0008's context cites; the ADR's decision, one app and one login, still holds | Certificates, receipts and team channels are per person; a national competition should not need chapter membership, and member recruitment closed on 30 November | Settled by Aldio, 1 Dec |
| D5 | Living in Bogor is not required for Tech League. Changed 1 Dec 2026: the participant profile never asks where a participant lives, so `/bergabung`'s rule does not reach the league | The competition is national | Settled by Aldio, 1 Dec |
| D6 | Teams form only from 7 December, inside `techLeague.registration`. Changed 1 Dec 2026: was teams forming before registration opens. #455 and #456 (merged 29 November) close forming and joining outside the window; `LEAGUE_TEAMS_OPEN` opens them early only on staging's development deployment | The landing, Daftar and the server give one date; finishing profiles before 7 December takes the early rush instead | Settled by Aldio, 1 Dec |
| D7 | Registration and payment happen on the league, through Ngonlenin (8.4). Changed 1 Dec 2026: was Program & Development's form with the import, and payment in the platform was a non-goal | A team sees its own state and pays at its locked price without waiting for an import; staff stop matching rows by email | Settled by Aldio, 1 Dec; the vendor is D20 |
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
| D19 | The participant profile is its own record (`leagueParticipants`), not `memberProfiles`. A member's is prefilled from their member profile. League functions check a participant instead of `requireMember`. Participant profiles are deleted on 30 June 2027 with the season's files | Entering a competition should not add anyone to the member roster, ask for Instagram, sync Discord roles or issue a member card; a table of its own keeps its own retention | Settled by Aldio, 1 Dec; the deletion date: Lead |
| D20 | Ngonlenin (merchant `gdgocipb` in production, `gdgocipbstaging` on staging) is the payment vendor, with QRIS by default and VA as the alternative ([ADR 0020](decisions/0020-league-payments-through-ngonlenin.md)) | A licensed gateway underneath (AsteriPay, formerly iPay88 Indonesia); an API to create and read payments with a signed webhook; the merchant already exists. Fees and risks in 8.4 | Confirmed by the Lead, 5 Dec 2026 |
| D21 | The league stays on the one Convex deployment, with no separate backend or database | One login across `www` and `league` needs one Better Auth on one backend (ADR 0008); teams, the import, the staff page and the access log are already there; files go straight to R2, never through Convex; a second backend doubles deploys, backups (one export at a time), env and monitoring. Separation comes from D19 and per-table retention | Settled by Aldio, 1 Dec |
| D22 | "Daftar" locks the wave and its price on the server; the team pays within a window Program & Development sets, at that price | A team keeps the wave it registered in even when it pays later, and payment can ship after registration opens (M1b) | Settled by Aldio, 1 Dec; the window: Director P&D |

## 13. Open questions for Program & Development and the Lead

The platform reads these from config, so none blocks the build; each blocks the copy or a launch.

1. The price of each wave, and whether it is per team or per person (B2). This draft recommends per team (8.4).
2. Who may enter: membership is no longer required (D4); still open are active students of any campus, which levels, and whether vocational school students can.
3. The payment window after "Daftar", whether it may run past the submission deadline (screening checks payment), and what happens when it passes unpaid; this draft lets the lock lapse and the team register again at that day's wave.
4. The refund rule, if any, and whether Ngonlenin's fees sit inside the price or on top of it.
5. For the Lead: Ngonlenin's platform fee for `gdgocipb` (2.5% or 5%), and Ngonlenin's commitment to keep its v1 merchant API live until at least 30 January 2027 (D20).
6. Team size: 2 to 4 is in the code; the old document said 3 to 5 (K4).
7. The prizes, including the favourite's.
8. The rubric per track and the judges, including Business Plan's (B1).
9. Whether the poster is judged or only used for the vote.
10. Whether links are allowed next to the deck, given the guidebook's "no attachments".
11. The preliminary window of six days, and who judges it (T2).
12. Final day: slot length, question time, and how three rooms run at once.
13. The awarding venue and how winners from outside Bogor take part (T3).
14. Who signs the certificates.
15. The season theme.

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
