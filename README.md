# PR evidence

Screenshots and other evidence for pull requests in `gdgoc-ipb-university/gdgoc-web`. This branch is an orphan: it shares no history with `main`, is never merged, and holds only evidence files.

## Layout

One folder per issue, then one subfolder per piece of work or attempt:

```text
issue-<N>/<slug>/<view>-<width>x<height>[-state].png
```

- `before-…` and `after-…` prefixes when a change is compared; plain names when there is no "before".
- Keep images small: PNG screenshots at 1× unless detail needs 2×, and crop to what matters.

## Linking from a pull request

Embed with the raw URL, so the image renders in the PR body:

```text
https://raw.githubusercontent.com/gdgoc-ipb-university/gdgoc-web/docs/pr-evidence/issue-<N>/<slug>/<file>.png
```

## Adding evidence

```sh
git fetch origin docs/pr-evidence
git worktree add ../pr-evidence docs/pr-evidence
# copy files into issue-<N>/<slug>/, then
git -C ../pr-evidence add issue-<N> && git -C ../pr-evidence commit -m "docs(evidence): screenshots for #<N>"
git -C ../pr-evidence push origin docs/pr-evidence
```

Never force-push this branch, and never open a pull request from it.

## Index

| Folder | Issue | Pull request |
| --- | --- | --- |
| `issue-132/sidebar` | #132 sidebar cut off on short windows | #133 |
| `issue-135/direction-a` | #135 member card, campus credential attempt | #136 (superseded) |
| `issue-135/lanyard-pass` | #135 member card, lanyard pass | #138, #140 |
| `issue-142/cr80` | #142 member card as a two-sided CR80 badge | #143, #144 |
| `issue-146/profile-photo` | #146 members upload their own profile photo (generated placeholder portrait) | #147 and its stack |
| `issue-105/role-tasks` | #105 Catalyst role tasks and mentors (fixture data) | #151 |
| `issue-107/teams` | #107 teams in a Catalyst cohort (fixture data) | #152 (stacked on #151) |
| `issue-106/catalyst-card` | #106 Catalyst card on the participant's overview (fixture data) | #154 |
| `issue-156/member-only` | #156 members register as Member only; staff assign Core Team (fixture data) | #157 |
| `issue-159/bulk-print` | #159 bulk member card printing for staff: selection summary, PDF fronts and backs pages, duplex overlay, manifest, long names clear of the landmarks (fixtures) | #164, #160, #161, #162, #163 |
| `issue-166/tech-league-dates` | #166 Tech League schedule from P&D's new timeline: grouped schedule at 1280 and 390, the /bergabung line | #167 |
| `issue-165/landing-story` | #165 landing as a member journey: hero before and after, the road and five chapters at 1440 and 390, each mission step and the dither transition (frames and GIF), programs, timeline, the angkot, reduced motion, against direction A | #169, #170, #171, #172, #173, #174 |
| `issue-176/join-to-login` | #176 join buttons open the site's login: hero button and its /dashboard target, join footer note, /bergabung | #177 |
| `issue-179/league-subdomain` | #179 Tech League on its own host: league landing at 1280 and 390, Daftar signed out and as a member, onboarding returning to the league, the main site signed in afterwards (made-up accounts) | #184, #185 |
| `issue-183/league-teams` | #183 Tech League teams: create a team, an invite signed out and as a member, the captain page with hand-over, the staff table at 1280 and 390, and the registration import preview (made-up accounts) | #188, #189, #190 |
| `issue-192/invite-code` | #192 Tech League invite codes: the code box and its error, the captain's code and link, the confirmation by code and after onboarding, already in the team, in another team, full, a replaced code, an old team before and after the migration, the captain at 1280, and the staff page keeping team codes (made-up accounts) | #194, #195 |
| `issue-197/sekolah-kampus` | #197 onboarding for SMK students and campuses outside Bogor: "smkn 1 bogor" at 1280 and "gadjah" at 390 before and after, the Mahasiswa or Siswa SMK choice, an SMK major by its old name (made-up account) | #199 |
| `issue-198/tech-support-onboarding` | #198 Tech Support on the last onboarding screen: Jadi member before and after at 390, the offer at 1280, Ya chosen at 390 (made-up account) | #200 (stacked on #199) |
| `issue-203/twibbon` | #203 twibbon maker at /twibbon: empty and with a made-up picture at 1280, the phone preview and caption at 390, and the downloaded 1080 × 1440 file (no real person) | #204 |
| `issue-211/oprec-popup` | #211 member intake popup on the landing at 1280 and 390 | #217 |
| `issue-219/mobile-save` | #219 saving the twibbon on phones: desktop after saving with the right-click hint at 1280, and Instagram on an iPhone (emulated) at 390 with the in-app note and the twibbon and slide 2 to long-press (made-up picture, no real person) | #220 |
| `issue-222/timeline-1111` | #222 Tech League timeline of 11 November: the landing's five steps in Setahun bersama at 1440 and 390, the league page at 1440, and its schedule and FAQ at 390 | #224 |
| `issue-223/paused-run` | #223 Bogor Run paused runs: staging before (a paused 35 kept as REKOR after a reload, guest), and after, signed in with a made-up local account: the run back paused after a reload at 1280 and 390, then resumed and saved | #228 (closed, replaced by #229 and #230) |
| `issue-223/rekor` | #223 part 1, REKOR from runs that ended: staging before (a paused 35 kept as REKOR after a reload), and after at 1280 (paused at 35 with REKOR 000, the next run after a reload still at 000), as a guest | #229 |
| `issue-223/resume-paused` | #223 part 2, a paused run survives a reload: on a touch phone at 390 the run back paused with Lanjut main after a reload, then resumed and saved; the same at 1280 (made-up local accounts) | #230 (stacked on #229) |
| `issue-232/stopwatch` | #232 Bogor Run stopwatch and saved run times: a kept run restored paused after a reload, the running HUD and the game-over panel with the board's times (one older best with a dash) at 1440, 800, 390 and 360 with a 5-digit score (local backend, made-up board rows) | #233 |
| `issue-235/edit-profile` | #235 members edit their profile and admins correct it: the member form, its errors and the campus and school lists at 390 and 1440, "Instagram diubah" on the members table and member page, Koreksi profil at 390 and 1440, and the owners' access log (made-up accounts) | #236, #237, #238 |
| `issue-240/flag-tasks` | #240 flag tasks: the Kelola tugas form with the live preview and its errors, the staff list, a member before and after solving (first blood), a wrong flag, out of tries (button locked, then the server refusing a forced try), the task list and overview, the Challenge board with a tie at 390 and 1440, the Bogor Run tab under the new switch, and the staff solve list (local backend, made-up accounts) | #247, #248, #249 (stacked on #246) |
| `issue-251/contact-fields` | #251 Tech Support contact: the form refusing a landline, sent, and prefilled after a reload at 390, and the queue's WhatsApp link, Discord username and a dash for an older request at 1440, with the Kelola dialog (local backend, made-up accounts) | #252 |
| `issue-242/discord-link` | #242 Discord on Profil, onboarding and for staff: Profil not set up, not connected, linked and in the server, joining while Discord is busy, a failed join, a Discord account another member holds, the unlink confirmation, at 390 and 1440; onboarding's Komunitas screen not connected, linked and not set up; the members list and member page; the /privasi section (local backend, link states seeded, made-up accounts) | #257, #258 (stacked on #254, #255, #256) |
| `issue-261/discord-banner` | #261 the Discord message after linking follows the join status: before and after on Profil at 390 and 1440 (back from Discord already in the server; being added, then in with the page open; a failed join, then Coba lagi) and onboarding screen 4 with a failed join (local backend, link states seeded, made-up accounts) | #262 |
| `issue-264/discord-invite` | #264 the Discord server's permanent invite: the Server Discord card on /bergabung at 1440, 900 and 390, and Discord beside Instagram in the site footer and the Tech League footer at 1440 and 390 | #265 |
| `issue-269/auth-calls` | #269 Convex function calls per auth request, before and after each change (local backend, made-up account), and onboarding still signed in at 390 | #270, #271, #272, #273, #274 |
| `issue-276/no-deadline` | #276 tasks without a deadline: the "Tanpa tenggat" box for a graded and a flag task on create and edit at 1440 and 390, the member list, overview, task and flag task, and the staff list and flag task (made-up accounts, local backend) | #277 |
| `issue-260/privasi-gogo` | #260 the Bot Discord Gogo section on /privasi, after the Discord section, at 1440 and 390: first draft, aligned with gdgoc-bot ADR 0007 (`-adr0007`), and without the opt-out offer (`-no-optout`) | #285 |
| `issue-288/instructions` | #288 rich-text task instructions: composing in the editor, the member's task page, an older plain-text task on the page and in the editor, at 1440 and 390, with the browser set to dark (`-dark`) too (local backend, made-up accounts) | #289 |
| `issue-288/feedback` | #288 rich-text review feedback and revision notes: the review form and the member's result card at 1440 and 390, an older plain review in both, and a revision note, with the browser set to dark (`-dark`) too (local backend, made-up accounts) | #290 |
| `issue-288/apresiasi` | #288 rich-text Apresiasi story and reviewer note: the story editor, the preview, the note editor, the member's card and draft banner, the reviewer's card, older plain records in each, at 1440 and 390, with the browser set to dark (`-dark`) too (local backend, made-up accounts) | #291 |
| `issue-288/tech-support` | #288 rich-text Tech Support progress: the request form's editor and the handler's dialog, and an older plain request, at 1440 and 390, with the browser set to dark (`-dark`) too (local backend, made-up accounts) | #292 |
| `issue-300/privasi-openrouter` | #300 the Bot Discord Gogo section on /privasi with the chat on OpenRouter (ERNIE 5.5 Flash, then Gemma 4), at 1440 and 390 | #301 |
| `issue-310/animatic` | #310 landing motion: the approved animatic (video and contact sheets) | epic |
| `issue-311/slab-titles` | #311 VCR OSD Mono slab titles: the hero, chapters 01 and 03 and the join section at 1440 and 390, with motion on and off (`next start`) | #319 |
| `issue-310/bogor-run-audit` | #310 Bogor Run play audit: the game as it is on `main` at 390 × 844, 360 × 640, 844 × 390, 1280 × 640 and 1440 × 900 (emulated phones, made-up board rows) | epic, step 8 |
| `issue-321/short-screens` | #321 Bogor Run on short screens: the score top right at 844 × 390 and 1280 × 640, running and at game over, before and after; the back link hidden mid-run (emulated phone, made-up board rows) | #327 |
| `issue-312/motion-switch` | #312 the motion switch: the header at 1440 and 1100, the phone menu, the league header, chapter 02 with motion on and off at 1440 and 390, and the hero with the system asking for reduced motion but the choice on (`next start`) | #328 |
| `issue-322/tap-anywhere` | #322 Bogor Run touch controls: jump anywhere and the Menunduk pad at 390 × 844 and 844 × 390, the wider "Main lagi" on a phone, and the unchanged desktop view, before and after (emulated phone, made-up board rows) | #331 (stacked on #327) |
| `issue-323/forgiving-timing` | #323 Bogor Run resume count: the 3-2-1 over the scene at 390 × 844, 844 × 390 and 1440 × 900 (emulated phone) | #334 (stacked on #331) |
| `issue-313/loading-screen` | #313 the loading screen: frame strips of the intro and the block dissolve at 1440 and 390 with motion on, and the still screen with motion off (`next start`, `?webgl=off` with the fallback image held back) | #333 |
| `issue-324/keyboard` | #324 Bogor Run keyboard: the first-run key hint and the larger controls line at 1440 × 900, before and after, and the hint at 1280 × 640 | #335 (stacked on #334) |
| `issue-314/title-motion` | #314 hero and chapter titles: frame strips of the hero stamping in and chapter 02 scrolling in at 1440 and 390 with motion on, and the still versions with motion off (`next start`) | #336 |
| `issue-315/chapter-art` | #315 chapter art: frame strips of the dino panel mosaic, the level cards, the skyline and the tracking wobble at 1440, the mission scene and cards at 390, and chapters 02 and 03 at rest with motion on and off (`next start`) | #338 |
| `issue-316/osd-bar` | #316 the on-screen display: the hero, chapter 03 and the end of the page at 1440 and 390 with motion on and off, and hidden while Bogor Run is played (`next start`) | #339 |
| `issue-317/finale` | #317 the finale: the join section with letter tiles and corner clusters at 1440, 390 and 320 with motion on and off, frame strips of its entrance, and the same section on Tentang (`next start`) | #340 |
| `issue-356/evergarden-deploy` | #356 production deploys on Evergarden: the migration deploy, no-op timer runs, a forced redeploy, rollback and forward on production, and the failure paths in a trial, as a text log | #357, #358 |
| `issue-360/hosting` | #360 /privasi "Penyimpanan dan layanan" with the new hosting wording, at 1440 and 390 (`next dev`) | #361 |
| `issue-365/background-save` | #365 a run's save finishes after a quick restart: the earlier run's late-failure notice on pause and its retry, at 1280 and 390, with a text log of the submits and stored runs (`next start`, local Convex) | #369 |
| `issue-366/skyline-wheel` | #366 scroll jump at chapter 05: scrollY per frame while wheeling down at 1600, before (staging and production) and after the fix (`next start`, then staging), motion on and off, trackpad-sized steps, and at 390 with touch, as charts and CSV traces | #367 |
| `issue-368/route-progress` | #368 route progress bar on the dashboard: the bar while navigating at 1440, the top edge trickling, filling and with reduced motion at 2×, and a log of start events and phases for push, link, back, hash and reduced motion (`next start`, signed out, throttled) | #370 |
| `issue-405/memory` | #405 Gogo staff page, Ingatan: the list at 1280 and as cards at 390, search, adding a rule with triggers, and the delete confirmation (`next dev` with made-up facts and people in place of Convex) | #414 |
| `issue-405/settings` | #405 Gogo staff page, Pengajar and Channel: teachers at 1280 and 390 with the owner's allow form and the remove confirmation; channels at 1280 and 390, before staff decide (the env), and the pause menu (`next dev` with made-up data in place of Convex) | #415 |
| `issue-405/activity` | #405 Gogo staff page, Aktivitas and Riwayat: seven days of counts with limit use and per channel at 1280 and 390, and the audit trail at 1280 and 390 (`next dev` with made-up data in place of Convex) | #416 |
| `issue-406/dashboard` | #406 /privasi: staff see Gogo's facts, teachers and counts on the dashboard, the new paragraph at 1440 and 390 (`next dev`) | #417 |
| `issue-426/ketentuan` | #426 Syarat Penggunaan at /ketentuan, at 1440 and 390, and the signed-out dashboard with Syarat in its sign-in note and footer at 1280 (`next dev`) | #427 |
| `issue-435/google-data` | #435 the Google data section on /privasi (Indonesian and English) and the footer's sign-in line, at 1280 and 375 | #436 |
| `issue-243/staff-view` | #243 Discord roles on the member page (roles, last sync, error, Sinkronkan ulang and its status line) and the members list notice, at 1280 and 390, with fixture data (`next dev`) | #454 |
| `issue-455/daftar-closed` | #455 Tech League team registration open before the window | #456 |
| `issue-464/pages-closed` | #464 member oprec closed: /bergabung, /twibbon, the landing hero and footer, and onboarding (with and without the Tech League window), at 1440 and 390 (`next dev` with a stand-in query endpoint) | #467 |
| `issue-464/anggota-switch` | #464 the owners' member oprec switch on Anggota (closed with the via Tech League badge, and confirming Tutup oprec), at 1440 and 390, with fixture data (`next dev`) | #470 |
| `issue-464/league-note` | #464 onboarding for a visitor from Tech League before its team registration opens, at 1440 and 390 (`next dev`) | #473 |
| `issue-460/main-button` | #460 the league landing's main button for a guest, a fresh sign-up (Lengkapi profil) and a completed profile before 7 December (Tim dibentuk mulai 7 Desember), at 1440 and 360 (`next start` with a local anonymous Convex backend) | #479 |
| `issue-458/participant-profile` | #458 Tech League participant profile on Daftar: signed out, a newcomer's profile, and a member already in a team confirming the profile prefilled from the member profile, at 360 (`next dev` with a local anonymous Convex backend, made-up accounts) | #477 |
| `issue-459/team-home` | #459 the team home: before teams open, a captain alone, a ready team with Daftar, a teammate waiting for a profile, registered (captain and teammate) at 360, registered at 1280 on a UTC device, and the staff page's lock line at 1280 (`next dev` with a local anonymous Convex backend, made-up accounts) | #480, #481 |
| `issue-460/later-states` | #460 the league main button once #458 and #459 merged: a fresh sign-up (Lengkapi profil) and a team registered before payment opens (Buka halaman tim with its locked note), and that team's home, at 360 and 1440 (`next start` with a local anonymous Convex backend, made-up accounts) | #482 |
| `issue-462/invite-share` | #462 "Bagikan undangan" for a captain with a share sheet (stubbed: headless Chrome on Linux has none), without one (WhatsApp beside Salin tautan) and when the share sheet fails, and "Belum punya tim?" on the Tim step of a participant without a team, with a test `cariTimUrl`, at 360, 2× (`next dev` with a local anonymous Convex backend, made-up accounts) | #485 |
| `issue-463/level-select` | #463 the league landing's "Level Select" hero cabinet and theme dividers, with motion on and with reduced motion, at 360 (2×) and 1440, plus the whole page at 1440 (`next start`, placeholder Convex URL, signed out) | #487 |
| `issue-463/prices` | #463 the league landing's price block with made-up test prices (not Program & Development's, never committed): before registration opens, in the early wave and after it (browser clock set), at 360 (2×) and 1440, plus the whole page at 1440 (`next start`) | #488 |
| `issue-489/privasi` | #489 Gogo memory search: the Voyage AI paragraph in /privasi's Gogo section | #492 |
| `issue-461/team-home` | #461 the Pendaftaran step once payment opens: the captain's pay form (QRIS by default), a live QRIS code (the screenshot decodes to the stored QRIS string), a code that expired with Buat ulang, a BCA virtual account, Terdaftar for the captain and a teammate, and the teammate's "Kapten timmu yang membayar pendaftaran", at 360, 2× (`next dev` with a local anonymous Convex backend and a local mock of Ngonlenin's API and signed webhook, made-up accounts; the Rp150.000 price and payment opening on 4 December are local test values, never committed) | #498 |
| `issue-461/staff-payments` | #461 staff payments on the Tech League dashboard: Tandai lunas with a reason, the payments table (paid by webhook, paid by staff, expired, pending QRIS and VA) with one unmatched paid payment under Perlu dicek, the whole page, and the downloaded payments CSV, at 1440 (same local setup) | #499 |
| `issue-461/payment-test` | #461 review fixes: with `LEAGUE_PAYMENT_TEST=true` on 4 December and every wave price null, the captain's Pendaftaran step and next step at the test amount, "Rp10.000 (harga uji)", and its live QRIS at 360, 2×; Tandai lunas refused while that QR is live, and a team paid twice (an expired QR paid after Tandai lunas) flagged for a manual refund, at 1440 (`next dev` with a local anonymous Convex backend and a local mock of Ngonlenin's API and signed webhook, made-up accounts; no source changes apart from a temporary sign-up patch) | Tech League payments stack, review fixes |
| `issue-459/guidebook-checkbox` | #459 and #458 fixes before release: the Pendaftaran step with the guidebook not linked ("Kami sudah membaca Syarat Penggunaan.") and linked (a temporary `https://example.com/guidebook`, never committed), the participant profile form before and after the spacing fix under "Saat ini kamu", at 360, 2×; and the staff lock line of a team registered before the guidebook, at 1280 (`next dev` with a local anonymous Convex backend, made-up accounts) | #507 |
| `issue-509/landing` | #509 the league landing with Program & Development's guidebook figures: the price block (Rp69.000 early, Rp79.000 regular) on 5 December, during the early wave on 8 December and during the regular wave on 10 December; the hero with "ditutup Senin, 4 Januari 2027, 23.59 WIB"; and the full Jadwal with no extension, at 360, 2× (`next dev` with a local anonymous Convex backend; the 8 and 10 December shots fix the browser's clock only; the skip link is hidden in the tall element shots) | #510 |
| `issue-509/team-home` | #509 the Pendaftaran step at 360, 2×: a captain before Daftar ("Biaya per tim: Rp69.000"), the captain and a teammate after Daftar (Gelombang awal, Rp69.000, pay by 12 December), and the same captain with `LEAGUE_PAYMENT_TEST` on, charged "Rp1.000 (harga uji)" against a Rp69.000 lock (same local setup, made-up accounts, teams opened early with `LEAGUE_TEAMS_OPEN` on the local backend; a placeholder Ngonlenin key pointed at an unused local port, nothing paid) | #510 |
| `issue-512/league-redesign` | #512 Tech League redesign: one scene per screen, the portal footer (whole stack, motion off; frames with motion on) | #514, #515, #516, #517, #518, #519 |
| `issue-512/league-redesign-review` | #512 Tech League redesign after review: the real lettermark in the hero and its assembly, the tunnel of blocks in the portal at four steps of the scroll and with motion off, the league header closed, open and signed in, the home, Jadwal and Tanya jawab at 360 and 1440 (whole stack, motion off unless named), and the home, portal and no-JavaScript menu in Firefox 146 and WebKit 26 | #534, #535, #536, #537 |
| `issue-512/dashboard-peserta` | #512 Dashboard Peserta at `/peserta`: Status Tim, Pendaftaran, Dokumen, Karya and Bantuan at 360, each with no team, a team forming, a team registered and waiting to pay, and a paid team (one sheet per section, and each page on its own); the first screen at 360 × 800; four pages at 1440; an invite and a wrong code on Daftar at 360, 2× (whole stack, motion off, `next start` with a local anonymous Convex backend, made-up accounts, teams opened early with `LEAGUE_TEAMS_OPEN` and the pay step with `LEAGUE_PAYMENT_TEST`, so prices read "Rp1.000 (harga uji)"; the paid team's payment row was imported) | #523, #524, #525, #526 |
| `issue-530/bergabung` | #530 the community WhatsApp group is full: /bergabung's card says so and points to Discord (`next dev`, 1024 wide) | #531 |
| `issue-532/league-art` | #532 Tech League home: the arena hero as one background with Gogo and the trophy, at 1440, 1920 and 390, and the redrawn category scenes at 1440 | #533 |
| `issue-541/header-textmark` | #541 Tech League text mark beside the logo in the league header at 1440, 1100, 390 and 360, and the main site unchanged at 1440 | #542 |
| `issue-543/hero-mockup` | #543 Tech League hero from the Lead's mockup: the mockup, then the hero at 1440, 1920 and 390 | #544 |
| `issue-545/header-mark` | #545 the league header with the lettermark before the wordmark at 1440, 390 and 360 | #546 |
| `issue-180/karya` | #180 Tech League submissions: Dashboard Peserta's Karya at 360 and 1440 for each category in each state (not registered, registered before the window, open without a bucket, open and empty, draft saved, handed in), a teammate's view, a refused poster, and the staff view at 360 and 1440 (`next dev`, local backend and a local S3 stand-in) | #555, #556 |
| `issue-548/one-portal-faq` | #548 Tech League home: the questions screen at 1440 and 390, and the Tanya jawab page by topic at 1440 and 390 (`next dev`, motion off) | #560 |
| `issue-549/category-pages` | #549 a page per category: UI/UX at 1440 (top, what it hands in, the end), Software Development at 390, and the home's scenes as links (`next dev`, motion off) | #561 |
| `issue-550/partner-page` | #550 Partner & Sponsor: the hero at 1440 and 390, the figures, Instagram and community, and the light contact card at 1440 (`next dev`, motion off) | #562 |
| `issue-550/partner-packages` | #550 the sponsorship tiers, the comparison table at 1440 and 390, and the media partner packages (`next dev`, motion off) | #563 |
| `issue-559/guidebook-facts` | #559 the guidebooks' facts on the category pages: AI-agent rules, judging weights, contact and templates, what each category hands in at 1440 and 390, and the UI/UX guidebook's "Tautan Penting" in Figma with its links filled | #564 |
| `issue-520/dokumen` | #520 Tech League registration documents: Dokumen for the captain and a teammate at 360 and 1440 (not open, empty, partly uploaded, waiting, asked again, accepted, closed), Status Tim with "Diterima", Karya waiting for documents, the staff queue and its "Minta ulang" form, the reviewer grant, and the staff team table (local backend, made-up accounts and files) | #580, #581, #582 |
| `issue-180/karya-setelah-kumpulkan` | #180 Karya after "Kumpulkan": the submitted state for the captain and a teammate, changes not handed in yet, the same file in two items, and after the deadline at 360 and 1440 (local backend, made-up accounts and files) | #574, #575, #576 |
| `issue-512/league-jadwal` | #512 the Jadwal page's opening with the countdown calendar and its roomier timeline at 320, 360, 768 and 1440, motion on and off, and in Firefox 146 and WebKit 26 | #585 |
| `issue-512/dashboard-peserta-v2` | #512 Dashboard Peserta as a participant's pass (direction C): each section for the captain and a teammate at 360 and 1440 (first screen and full page), the menu open at 360, loading, the swing frame by frame, and Firefox 146 and WebKit 26 at 360 and 1440 (`next dev`, local backend, made-up accounts) | #587, #588 |
| `issue-520/ceklis` | #520 Status Tim's checklist at 360 and 1440: documents missing, all uploaded and waiting (Karya before its window and once open), one document asked again, every document accepted, and the Karya step as a draft, handed in, and changed after handing in (local backend, made-up accounts and files) | #592 |
| `issue-180/karya-batal` | #180 Karya reopened with "Batal", the panel "Batal" shows when the draft differs from the version handed in, the closed form with "Kembalikan ke versi 1", and after restoring, at 360 and 1440 (local backend, made-up accounts and files) | #591 |
| `issue-589/pengunduran-diri` | #589 withdrawals at 360 and 1440: the member's and the captain's buttons and forms on Status Tim, waiting, refused, a teammate's view, a withdrawn team on Status Tim and Karya, and the staff list with its confirm panels and refusal form (local backend, made-up accounts and files) | #596, #597 |
| `issue-512/header-ponsel` | #512 the league header signed out ("Daftar") and signed in ("Dashboard") at 320, 360, 400 and 1440 | #593 |
| `issue-180/karya-tanpa-versi` | #180 Karya without versions at 360 and 1440: not yet handed in, handed in for the captain and a teammate, "Ubah karya" with a pending file, a refused save naming the missing item, after "Batal", saved with "Terakhir diubah", a form another device saved under, Status Tim, after the deadline, and the staff view with "Riwayat" closed and open (local backend, made-up accounts and files) | #604, #605 |
| `issue-512/twibbon-guidebook` | #512 the Tech League twibbon maker at 360 and 1440 (empty, a sample illustration placed, after saving, the saved 1080 × 1350 JPEG) and the member maker unchanged; the guidebooks unset and with sample links (Drive and PDF, not in the committed config) on Tanya jawab and a category page | #610, #616 |
| `issue-471/read-counts` | #471 documents read per run by `dashboard.stats` and `dashboard.members`, before and after, on a production-sized local copy (local backend, made-up members), with the script | stacked PRs for #471 |
| `issue-611/biaya-layanan` | #611 the payment service fee at 360 and 1440: the pay form with each method's total and service fee, the QRIS and BCA virtual account steps with the breakdown, Terdaftar with the total and what it is made of, Jadwal's price block and the landing's price screen, and staging's test mode at 360 (local backend, a local stand-in for Ngonlenin, made-up accounts) | #617 |
| `issue-512/signin-closed` | #512 before registration opens at 14.00 WIB on 7 December, signed out, at 360 and 1440: the landing and a category page with "Dibuka 14.00 WIB" as text and no header button, and Daftar with the opening and its countdown and no sign-in | #628 |
| `issue-630/peserta-discord` | #630 Hubungkan Discord on Dashboard Peserta at 390 and 1440: unlinked with the nudge, linked with the category channel line and Buka server, a failed join with Coba lagi, and the Putuskan confirmation (fixed data on a temporary page, made-up account) | stack for #630 |
| `issue-654/twibbon-caption` | #654 the Tech League twibbon caption at 390 (and 1280 signed out): before, the same caption for everyone; after, signed out with the line asking to sign in, and signed-in participants from an SMK, an SMA and a campus with their category, an MA student without a team, and a campus participant whose team withdrew (fixed data on a temporary page, made-up participant) | PR for #654 |
| `issue-656/guidebook` | #656 the Software Development category page at 1440 before and after the new guidebook (Final and the Preliminary judging note), and pages of the new PDF rendered with pdf.js: page 16 of P&D's 75.6 MB file beside the 13.1 MB one, and page 21 | PR for #656 item 1 |
| `issue-656/templates` | #656 Narahubung dan template on the Software Development and UI/UX Design category pages at 390 and 1440, before and after the cover and proposal templates | PR for #656 item 2 |
| `issue-656/withdrawal` | #656 the withdrawal area on Dashboard Peserta at 390 and 1440: a paid team's member and captain before and after the resignation letter template, a registered team that has not paid, a team that is not registered (no template), and the member's opened form (fixed data on a temporary page, made-up team) | PR for #656 item 3 |
| `issue-672/captain-kick` | #672 a captain removes a member on Dashboard Peserta at 390 and 1440: the confirmation naming the member, the line after removal with the new invite code, a registered team's captain with no Keluarkan and the line why, and the removed member's Status Tim and pass (fixed data on a temporary page, made-up team) | PR for #672 |
