# GDGoC IPB — Hello, Campus!

GDGoC IPB — Komunitas Mahasiswa Bogor. Community profile with a geometric Three.js campus environment, Next.js App Router, and Lenis.

## Tech stack

Versions are the ones in `package.json`.

| Part | Tool | Version |
| --- | --- | --- |
| Framework | Next.js App Router | 16.3.5 |
| UI | React | 19.2.8 |
| Backend and database | Convex | ^1.46.0 |
| Sign-in | Better Auth with Google, through `@convex-dev/better-auth` | ~1.6.33, ^0.12.5 |
| 3D campus | Three.js | 0.186.0 |
| Smooth scrolling | Lenis | 1.3.26 |
| Rich text | Tiptap | 3.31.3 |
| Accessible components | react-aria-components | 1.21.1 |
| Tests | Vitest, with `convex-test` and Testing Library | ^4.1.11 |
| Lint | ESLint with `eslint-config-next` | 9.39.5 |
| Language and runtime | TypeScript on Node.js | ^5, 24.x |
| Package manager | pnpm | 11.22.0 |
| Hosting | Self-hosted behind Cloudflare tunnels, deployed from the `release` branch: the frontend with `next start` on Mitya, and Convex production on an AWS VM (see Deployment) | |

`docs/ARCHITECTURE.md` shows how these connect.

## Run locally

```sh
pnpm install
pnpm exec convex dev # configure the development backend first
pnpm dev
```

Open [the landing](http://127.0.0.1:3104) or [the full scene](http://127.0.0.1:3104/environment). `/environment` stays in production (`noindex`) because the still-capture scripts in `design/` use it.

The four visual directions and the four CTA + footer concepts (Taman kampus, Meja kolaborasi, Gerbang komunitas, Mosaik karya) are generated design records, not pages: their PNGs and WebPs are in `design/environments/` and `design/footer-directions/`, with prompts in `design/prompts.json` and `design/footer-directions/prompts.json`. The `/directions` and `/footer-directions` galleries were removed (#29) and redirect to the landing.

```sh
pnpm test # backend permissions, onboarding, dashboard, accessibility, autosave, forms, and the Bogor Run engine and score replay
pnpm check # ESLint + Next route types + TypeScript
pnpm build
pnpm start
```

Node 24 and pnpm 11.22.0 are used; `.node-version` pins the major for fnm, nvm, mise and similar tools, matching production. GitHub Actions runs `pnpm check` and `pnpm test` as two parallel jobs on every pull request and on pushes to `main` (`.github/workflows/ci.yml`), and skips both when a change only touches Markdown files and `docs/`; the check "Lint, typecheck and test" reports either way. It runs on the self-hosted runner on Evergarden while the repository variable `CI_RUNNER` is `evergarden`, otherwise on GitHub's runners (`deploy/ci-runner/README.md`). It needs no Convex secrets because the suite runs against `convex-test`. The landing renders without a backend; only the Bogor Run leaderboard, loaded once the game scrolls into view, talks to Convex. The Apresiasi workspace uses Convex and Google OAuth; configure the variables in `.env.example` and follow `docs/APRESIASI.md`. The leaderboard adds no environment variables: its run tokens are signed with a key derived from `BETTER_AUTH_SECRET`, and without that secret the game plays unranked.

Before you change anything, read `docs/CONTRIBUTING.md`: how work starts on an issue, commits, pull requests, and what never gets committed.

## Environment variables

`.env.example` lists them. The first group goes in `.env.local`; the second is set on each Convex deployment with `pnpm exec convex env set`, never in a `NEXT_PUBLIC_*` variable.

| Name | Where it is set | Purpose | Required |
| --- | --- | --- | --- |
| `CONVEX_DEPLOYMENT` | `.env.local`, written by `pnpm exec convex dev` | The development deployment the Convex CLI pushes to | Locally |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local`, written by `pnpm exec convex dev`; in production, `web.env` on the VM | Convex client URL for queries and mutations | Yes |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | As above | Convex HTTP URL that the Better Auth handler forwards to | Yes |
| `NEXT_PUBLIC_SITE_URL` | `.env.local`; `web.env` in production | Origin for canonical URLs, the sitemap and Open Graph | Optional, falls back to `https://www.gdgocipb.com` |
| `NEXT_PUBLIC_LEAGUE_URL` | `.env.local`; `web.env` in production | Tech League's own origin. Its host is served from `src/app/league` and `/program/tech-league` redirects there; unset, the league is previewed at `/league` | Optional |
| `DEV_ALLOWED_ORIGINS` | `.env.local` | Comma-separated hostnames (for example a Cloudflare tunnel) allowed to reach `next dev` | Optional |
| `BETTER_AUTH_SECRET` | Convex deployment | Signs sessions and Bogor Run tokens; unique per deployment | Yes for sign-in; without it the game plays unranked |
| `JWKS` | Convex deployment, from `pnpm exec convex run auth:getLatestJwks \| pnpm exec convex env set JWKS`. For the self-hosted production deployment, run both with `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` set and `CONVEX_DEPLOYMENT` and `CONVEX_DEPLOY_KEY` empty | The key that signs Convex tokens, so Convex checks tokens without fetching it and minting reads no table; applies without a deploy (#269) | Optional; saves Convex function calls. Unset, the key is read from the database |
| `SITE_URL` | Convex deployment | The origin Better Auth runs on; Google returns there | Yes for sign-in |
| `LEAGUE_URL` | Convex deployment | Tech League's origin, trusted as an origin and as a sign-in `callbackURL` | With `NEXT_PUBLIC_LEAGUE_URL` |
| `AUTH_COOKIE_DOMAIN` | Convex deployment | Parent domain of both hosts (`gdgocipb.com`); auth cookies go there so one session covers both | With `NEXT_PUBLIC_LEAGUE_URL` |
| `GOOGLE_CLIENT_ID` | Convex deployment | Google OAuth web client | Yes for sign-in; until set, the sign-in button is disabled |
| `GOOGLE_CLIENT_SECRET` | Convex deployment | Its secret | Yes for sign-in |
| `APPRECIATION_ADMIN_EMAILS` | Convex deployment | Comma-separated verified emails of the owners | Optional; the Apresiasi review queue stays locked until set |
| `DISCORD_CLIENT_ID` | Convex deployment | The chapter's Discord application, for linking Discord to an account (never for sign-in); setup in `docs/DISCORD.md` | Optional; until all four Discord values are set, Profil and onboarding say Discord isn't set up yet |
| `DISCORD_CLIENT_SECRET` | Convex deployment | Its OAuth2 client secret | With the other Discord values |
| `DISCORD_BOT_TOKEN` | Convex deployment | The application's bot, which adds linked members to the server and keeps their roles | With the other Discord values |
| `DISCORD_GUILD_ID` | Convex deployment | The chapter server's ID | With the other Discord values |
| `DISCORD_ROLE_IDS` | Convex deployment | The server roles the site gives linked members, as `key=ID` pairs (`member=…,core=…,bod=…` and the divisions); the site touches no other role (`docs/DISCORD.md#roles`) | Optional; until set, the site manages no roles |
| `BOT_READ_KEY` | Convex deployment, and the bot's host | Bearer key of the chapter bot's read-only API (`docs/BOT_API.md`) | Optional; until set, every `/bot/v1/` route answers 503 |
| `BOT_SYNC_KEY` | Convex deployment, and the bot's host as `SITE_SYNC_KEY` | Bearer key of Gogo's sync API, which can write (`docs/GOGO.md`): at least 32 characters, never the same value as `BOT_READ_KEY` | Optional; until a usable key is set, every `/bot/v1/gogo/` route answers 503 and the Gogo page shows nothing from the bot |
| `VOYAGE_API_KEY` | Convex deployment | Voyage AI key that embeds Gogo's facts and the bot's memory searches with `voyage-4` (`docs/GOGO.md`); set the account's training opt-out | Optional; until set, nothing is embedded and `/bot/v1/memory/search` matches by words only |
| `INCIDENT_WEBHOOK_URL` | Convex deployment, and `web.env` in production (server-only, never `NEXT_PUBLIC_`) | Discord webhook of the Core Team's private `#incident-report` channel; sign-in failures post there (`docs/ARCHITECTURE.md`) | Optional; until set, nothing is posted |
| `NGONLENIN_API_KEY` | Convex deployment | Ngonlenin API key (`ngk_…`) for Tech League registration payments, made with only the "create payment" and "read payment" permissions ([Tech League payments](docs/ARCHITECTURE.md#tech-league-payments), #461) | Optional; until set, the league never offers "Bayar pendaftaran" and the payment cron reads nothing |
| `NGONLENIN_WEBHOOK_SECRET` | Convex deployment | The secret Ngonlenin shows for the webhook registered at `<Convex site URL>/league/payments/ngonlenin`; checks each `payment.paid` call | With `NGONLENIN_API_KEY`; until set, the webhook answers 503 and payments are confirmed by the minute check alone |
| `NGONLENIN_API_URL` | Convex deployment | Ngonlenin's API base | Optional, defaults to `https://ngonlenin.id/api/v1` |
| `LEAGUE_TEAMS_OPEN` | The Convex development deployment behind staging only; never production | `true` lets members form and join Tech League teams outside the registration window in `techLeague.registration`, to test team forming on staging (#455). Any other value, or unset, follows the window | Optional; leave unset everywhere but staging |
| `LEAGUE_PAYMENT_TEST` | The Convex development deployment behind staging only; never production | `true` opens Tech League payment before 10 December (`techLeagueFees.payment.opensAt`) and charges every team a test amount of Rp1.000 (`testAmount`), whatever its wave's price, marked "harga uji" on the team home, to try payment on staging (#461). Ngonlenin has no sandbox, so these are real payments to staging's own merchant. Any other value, or unset, follows the date and the prices | Optional; leave unset everywhere but staging, with the staging merchant's Ngonlenin keys there |

Production's deploy also needs `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` on the VM to push functions (see Deployment).

## Apresiasi

`/dashboard/apresiasi` provides private autosaved drafts, a review-before-submit form, documentation links (no uploads), and submission status. `/dashboard/apresiasi/tinjau` is the review queue for owners (the `APPRECIATION_ADMIN_EMAILS` allowlist), for dashboard admins, and for members an owner has made reviewers from the members page; it is locked until `APPRECIATION_ADMIN_EMAILS` is explicitly configured. The old `/apresiasi` and `/apresiasi/admin` URLs redirect there. Publication is a manual Media & Creative workflow, with the Instagram post URL recorded after publishing.

The first authenticated visit opens a four-screen `/onboarding`: name, campus and study program, an optional community screen (Discord, and the WhatsApp group once `whatsappGroupOpen` in `src/lib/community.ts` is true again; the group is full since 5 December 2026, #530), and optional GDG Community invitation. Everyone registers as Member; owners and admins assign Core Team (with a division) and BoD from the members page. Finishing the kenalan needs the **member oprec** open: owners open and close it on `/dashboard/anggota`, and it is closed until they first open it. While closed, onboarding, `/bergabung`, `/twibbon` and the landing's member buttons say so, with the owners' message and the Instagram and Discord links, and only Tech League's path (`/onboarding?next=league`, during its team registration) gets through ([ADR 0018](docs/decisions/0018-member-oprec-owners-switch.md)), though Tech League's Daftar no longer sends anyone there: it asks for a participant profile instead (#458). Progress is saved per account after each forward action, and completed users do not repeat the flow. Searchable education comboboxes accept unlisted values and support keyboard navigation, mobile input hints, and accessible labels/errors. The resulting profile prefills new appreciation drafts. See `docs/ONBOARDING.md` for persistence, accessibility, and suggestion-source details.

## Tech League

`/tentang` answers what GDGoC IPB is: the 2026/27 vision, the three missions (Structured Learning, Applied Growth, Connected Ecosystem), who it is for, and its history as GDSC IPB. The copy is in `src/lib/about.ts`. It carries `AboutPage` JSON-LD pointing at the landing's `Organization` and `WebSite` (the `Organization` stays on the landing) and a Beranda › Tentang breadcrumb. The header's "Tentang kami" and the footer's "Tentang komunitas" open it.

`/tim` shows who runs the chapter in 2026/27 (#94): the Lead and Co-Lead by name and role, and the five divisions (Program & Development, Community & External, Media & Creative, Technical, Secretary-Treasurer) by purpose, without staff names (#86, decision 1). The content is in `src/lib/team.ts`. Photos and profile links are null until the Lead and Co-Lead approve them, so each card shows a pixel initial. It carries `Person` JSON-LD for both, working for the landing's `Organization`, and a Beranda › Tim breadcrumb. A line under the history on `/tentang` and the footer's "Tim 2026/27" link to it; the header does not.

`/bergabung` tells visitors how to take part: become a member by signing in with Google on this site and join the Discord server, join GDGoC Catalyst, or compete in Tech League, with who can join and a FAQ (`FAQPage` JSON-LD and a Beranda › Bergabung breadcrumb). The Catalyst and Tech League lines read the same WIB windows as their own pages, so the page is revalidated hourly; while the Catalyst schedule is on hold (#210), the Catalyst line reads "Jadwal 2026/27 menyusul. Pantau Instagram @gdgoc.ipb." instead. It gives no member-intake batch dates while intake versus the Catalyst pivot is open (#86, decision 2). The header's "Bergabung", the join footer's note under "Gabung member", the footer's "Cara bergabung", and `/tentang` link to it. While `whatsappGroupOpen` is false, its WhatsApp card says the community group is full (a WhatsApp Community holds 2,000 members) and points to the Discord server, with no invite link (#530).

The member intake guidebook (2026/27) is a static PDF, `public/guidebook/member-2026-27.pdf`: five A4 pages exported from Figma (Documents › GUIDEBOOK OPREC MEMBER) as 200 dpi JPEG, about 3.4 MB. `/gb-member` redirects there (307, #201). The intake posts print that link as a QR, so a new edition replaces the file and updates the redirect, never the link.

`/twibbon` is the member intake twibbon maker (#203). It runs in the browser and uploads nothing: an applicant chooses or drops a photo, drags it (or uses the arrow keys) and zooms it in or out under the 2026/27 frame (white where the photo does not reach, #215), and downloads a 1080 × 1440 JPEG. On a phone both images go to the share sheet instead, whose "Simpan gambar" saves to the gallery, and a download is the fallback; whatever was saved is then shown as an image to long-press, and in-app browsers (Instagram, Facebook, TikTok, LINE, Android WebViews), which can drop a download without a word, get a note to open the page in Chrome or Safari (#219). It also offers the carousel's second slide and builds a caption from their name, school or campus and three friends to tag, with the required #OprecMemberGDGOCIPB2627 (#205). The frame (`public/twibbon/member-2026-27.png`, with a transparent window) and the second slide are exported from Figma (Feeds › Twibbon, "Member 1" and "Member 2"); `src/lib/twibbon.ts` names both files, the caption and the posting rules' source. The guidebook's twibbon QR points here, and the header's "Twibbon", `/bergabung` and the landing's member intake popup link to it.

While member intake 2026/27 is open, 10–30 November 2026 from 00:00 WIB on the first day to the end of the last (#211), the landing opens a popup once its loading screen is gone: who can join (students of any campus and SMA/SMK students, any major, no selection), the dates, the three steps (follow @gdgoc.ipb on Instagram, post the twibbon on the feed with #OprecMemberGDGOCIPB2627 until 30 November ends, register on this site with Google, the Instagram username and the introduction), and that Core Team checks the follow and the twibbon. It links "Daftar member" (`/dashboard`), "Buat twibbon" (`/twibbon`) and "Baca guidebook" (`/gb-member`, in a new tab). It is a react-aria modal dialog: focus moves in and goes back, the page behind is inert, and Escape, Tutup or a click outside close it. However it is closed, `localStorage` remembers it (`gdgoc:member-intake:2026-27:popup`), so a browser sees it once; where storage is blocked it shows once per page load. The browser decides after hydration from its own clock, so the landing stays prerendered, and the dialog's code and CSS download only when it opens. The window, dates and links are in `src/lib/member-intake.ts`, checked with the same `windowState` as the program pages.

`/program` is the public hub for GDGoC IPB's programs: the three flagships (Catalyst, Tech League, Tech Support) and the regular ones (Study Jam, Google programs such as Build with AI and JuaraGCP, Friday Tech Bulletin), each with who it is for and when it runs. A program with its own page (Catalyst, Tech League, Tech Support) links to it; the rest point to Instagram for updates. The header's "Program", the footer's "Program kami", and a link under the landing's program cards open it. `/program` and every program page carry `BreadcrumbList` JSON-LD (Beranda › Program › {program}) from `src/lib/breadcrumb.ts`, matching the path. Tech League 2026/27 has its own host, `league.gdgocipb.com` ([ADR 0008](docs/decisions/0008-league-subdomain-one-app-shared-login.md), #179). Its landing (`src/app/league/page.tsx`) opens with the season theme's hero, an arcade cabinet that reads `src/lib/league-theme.ts` ("Level Select" until Media & Creative deliver the 2026/27 theme, #463; see [DESIGN.md](docs/DESIGN.md#league-season-theme--december-2026)), and shows the registration state for the current date (WIB, revalidated hourly), the three categories, the prices per wave once Program & Development sets them (#463; `src/lib/league-prices.ts`, with the browser re-reading the current wave), the schedule grouped by phase, and a short FAQ, from one component (`src/components/league/content.tsx`) that `/program/tech-league` also renders. Its main button follows the visitor (#460; `leagueAction` in `src/lib/league-status.ts`): Daftar when signed out, then Lengkapi profil, "Tim dibentuk mulai 7 Desember" or Bentuk tim, Selesaikan pendaftaran, and Bayar pendaftaran once payment opens and the deployment has Ngonlenin's key, each opening `/daftar`. The page renders a guest's button and stays cached; only when the header's session check finds someone signed in does the browser load the Convex client and read `league.mine`, through `visitorFromMine`, the one place that maps it. The schedule is Program & Development's timeline of 11 November 2026 (#222), which moved everything before Ramadan: registration 7 December 2026 – 6 January 2027 (early wave 7–9 December, regular 10 December – 4 January, extension 5–6 January), works and posters due 6 January, preliminary selection 7–12 January, five finalists per category announced 13 January with a favourite vote until 20 January, the finalists' technical meeting on 14 January, pitch decks due 16 January, the online final on Sunday 17 January (all three categories at once), results on 20 January, and the offline awarding on Saturday 30 January 2027, venue to be announced. The league page lists all of it (`techLeague.timeline`); the landing's "Setahun bersama" shows five steps (`techLeague.milestones`): registration until 4 January, submission, selection, the final and the awarding. "Daftar" opens `/daftar` on the league: a visitor signs in with Google and comes back there, fills in a participant profile (name, level, campus or school, and study program or major; a member confirms their member profile's answers), which makes no one a member (#458), then creates a team or joins one with an invite code or link (#183, #192; see [Tech League teams](docs/DASHBOARD.md#tech-league-teams)). Once the team has at least two members, each with a profile, its captain registers it with "Daftar" on the team home, which locks the wave, its price and the deadline to pay (`techLeagueFees` in `src/lib/tech-league.ts`, #459). From 10 December the captain pays on the team home by QRIS or a virtual account through Ngonlenin, and every member then sees Terdaftar with the amount, the time and our reference; staff see every payment on the dashboard (#461, [Tech League payments](docs/ARCHITECTURE.md#tech-league-payments)). Submissions follow in #180. The league header links its schedule, its FAQ, the main site and the member dashboard; its footer links back to the main site. Where `NEXT_PUBLIC_LEAGUE_URL` is set, `/program/tech-league` answers 301 to the league root; where it is not (local development), that page stays and the league is previewed at `/league`, `noindex`. Links to the competition use `techLeague.href`, the league root or the old page; `techLeague.path` is the old page. The guidebook, rubric and helpdesk links are `guidebookUrl`, `rubricUrl` and `helpdeskUrl` in `src/lib/tech-league.ts`: each shows on the landing, the team home and the FAQ once set, and the helpdesk then answers the FAQ's "Saya punya pertanyaan lain." in place of Instagram (#460). The landing's Tech League card and timeline track, the `/program` and `/bergabung` cards and the footer open the league. It carries `Event` JSON-LD for the competition (online, 7 December 2026 – 30 January 2027; it becomes a mixed event with a `Place` once the awarding venue is known) with the league root as its `url`, `FAQPage` JSON-LD built from the same FAQ items the page renders, and a Beranda › Program › Tech League breadcrumb ending on the league URL. Program pages live under `/program/<slug>`, without a year; the page moved from `/tech-league` on 13 October with no redirect, since nothing printed or posted used the old URL.

`/program/catalyst` is the public page for GDGoC Catalyst 2026/27, a free Software Development bootcamp with three roles (Hacker, Hipster, Hustler) for SMK and university students from any campus: oprec, the announcement of participants, nine online Sunday sessions, and a closing showcase. The 2026/27 dates are tentative and on hold (#210). They stay in `src/lib/catalyst.ts`, but while `scheduleOnHold` there is true no Catalyst date appears on the site: the page's status says the schedule is still being set and will be announced on Instagram @gdgoc.ipb and on the page, the Jadwal section is hidden, the FAQ answers without dates, `/bergabung` and `/program` say the schedule follows on Instagram, and the landing's "Setahun bersama" timeline shows only Tech League. Set `scheduleOnHold` to false and all of them show the dates again. Oprec runs on Program & Development's Google Form (#32). Once the schedule is set, the page shows the oprec state for the current date (WIB: upcoming, open, closed, then announced) and is revalidated hourly; set `oprecUrl` in `src/lib/catalyst.ts` and it shows "Daftar" while oprec is open (#90). It carries `Course` JSON-LD (free and online; the sessions become its `CourseInstance` once the schedule is set), an `Event` for the sessions only once the schedule is set (the showcase is left out until its venue is confirmed), `FAQPage`, and a breadcrumb. The landing's Catalyst card and the `/program` hub open it. Date labels and the WIB window check both program pages use are in `src/lib/schedule.ts`.

`/program/tech-support` is the public page for Tech Support, the Competition Support Hub: mentor facilitation for members preparing for competitions outside the chapter, all year round (#91). It walks through the five steps (request, share the competition and progress, GDGoC finds a mentor, first consultation, mentor and team agree the scope), says a request is answered within 3 working days, lists the eight kinds of help (finding teammates, ideation, technical consultation, UI/UX review, proposal feedback, pitch-deck review, mock judging, presentation practice), names the three confirmed mentors with a role line each, and ends with a FAQ. Its button opens the request form at `/dashboard/tech-support` (#92), set by `requestPath` in `src/lib/tech-support.ts`, while visitors are sent to `/bergabung`. It carries `Service` JSON-LD (provided by the landing's `Organization`, with the kinds of help as its offer catalog), `FAQPage`, and a breadcrumb. The landing's Tech Support card and the `/program` hub open it.

## Dashboard

`/dashboard` is the signed-in workspace, with a sidebar (a drawer on phones) using Pixelarticons. The overview shows a member their open and pending tasks and nearest deadlines; a Catalyst participant also sees a card with their cohort, role, team and teammates, and the open tasks for their role. Members work on assignments, write a rich-text answer (Tiptap, with a pixel-icon toolbar), drag and drop up to five files (10 MB each) with upload progress, and resubmit until an assignment is closed; work after the deadline is accepted and marked late. Apresiasi and the profile page (the community tag, read-only, and the member's own photo, cropped to a square in the browser and printed on the member card) live here too. Every member has a two-sided CR80 member card (54 × 85.6 mm) at `/dashboard/kartu`, with a QR for checking in at gatherings and a print-ready PNG to save. Staff print cards for many members at once from **Cetak kartu** on the members page (`/dashboard/anggota/cetak`): everyone matching the table's filters or a hand-picked set, a summary of who has no number or no uploaded photo, issuing missing numbers, then one A4 PDF drawn in the browser, nine cards per sheet with bleed and crop marks, each fronts page followed by its backs mirrored for long-edge duplex, and a CSV manifest of page and slot per card. Owners, the verified emails in `APPRECIATION_ADMIN_EMAILS`, promote members to admin and review Apresiasi. Owners and admins review Apresiasi, create assignments with editable slugs (`/dashboard/tugas/<slug>`, old slugs keep redirecting), review every submission, and manage members. `/dashboard/papan-skor` shows the Bogor Run top 100 for the week and all time. Staff can hide a player from every board and restore them from a separate hidden list. Hiding follows the member-management hierarchy: admins act only on members, and only an owner can undo an owner's hide. Deactivated members are hidden automatically until they are reactivated, and per-run records are deleted after 30 days. Members request a competition mentor at `/dashboard/tech-support` and follow its status; owners, admins, Technical Core Team and BoD whose tag staff confirmed, and members an owner makes Tech Support handlers match a mentor and close requests from `/dashboard/tech-support/antrean`, which shows the response time against the 3 working day target and the counts of requests facilitated and teams supported. Staff see every Tech League team at `/dashboard/tech-league`, with a CSV, and import Program & Development's registration results there. See `docs/DASHBOARD.md`.

## Selected direction

**Hello, Campus!** was selected after reviewing four generated directions. The original AHN illustration was corrected using the user's front and aerial photographs, then rendered in a cel-shaded style. All five original PNGs and optimized WebPs are in `design/environments/`. The current reference is `01-hello-campus-ahn-cel-v2.png`. `public/environments/01-hello-campus-3d.webp` is not concept art: it is a still of the finished Three.js scene, shown when the scene cannot render.

The landing uses actual 3D geometry, without projecting the concept image onto it. The model includes AHN's stepped massing, long white canopies, window bands, large red pyramidal roof, dormers, faceted entrance core, narrow vertical window and stylized circular emblems. It also contains voxel trees, palms, planters and flowers, a pond, paving, lights, Google-color seats, clouds, and an extruded Chrome Dino. It is an illustrated reconstruction from photographs, not a surveyed architectural model.

The landing's loading screen releases after the renderer completes its first frame, including the foreground blur pass. It never displays a simulated loading percentage. With motion on, pixel clusters in its corners converge into the `< >` mark and the name decodes in while the scene loads, then the screen clears in blocks; a scene that is ready within 600 ms of hydration skips that intro (#313). A failed WebGL initialization releases to a still of the same scene (`node design/campus-fallback.mjs` captures it from `/environment?motion=off` in headless Chrome; rerun it after changing the scene); a 12-second watchdog also releases a stalled import/GPU to the static layout. The initial frame is eager even when an anchor puts the hero offscreen. Desktop mouse movement across the hero, including its CTA, gives a gently damped camera parallax inspired by Deliverologi. The camera eases home on pointer exit, leaves the HTML copy fixed, and stays centered on mobile, touch devices, and reduced motion. Softly blurred 3D plants frame the lower corners while the campus stays sharp. Five voxel birds glide above AHN with staggered wingbeats and gentle banking. Their bodies and wings use three instanced draw calls. The hero Dino and smaller community Dino blink naturally, with occasional double blinks. Both the hero and the smaller community scene release GPU resources on unmount and pause when hidden or offscreen. Motion follows the visitor's motion switch, or the operating system's reduced-motion setting when they have not chosen (see [Typography and content](#typography-and-content)).

The garden uses distinct round, columnar, and umbrella canopies, yellow/coral flowering trees, palms, broad tropical leaves, and a small Google-color direction post on the left. Fresher greens, turquoise water, and a more neutral warm key light keep the cel-shaded scene vibrant without changing the hero composition.

## Footer mini game

The membership CTA and footer share one full-width pixel landscape: misty Salak, Tugu Kujang, tropical trees, a road, and a light garden floor. A chunky cream Dino with navy outlines replaces the old CTA illustration; the directory stays below the same landscape instead of containing a separate game card.

Dino **plays autonomously** while the arena is visible. A separate, silent background run jumps over angkot, taro baskets, and rain puddles, and dodges Javan hawk-eagles, without recording a player score. Choose **Ikut main** to take over the full-width arena; **Kembali ke komunitas** restores the membership copy and returns keyboard focus to its CTA. Use Space or Up to jump and hold Down to duck (Down in mid-air drops fast); on touch screens, tap the upper half of the arena to jump and hold the lower half to duck. P / Escape or the pause button pauses and resumes. A local control can also pause the autonomous scene. While playing, the arena fits the screen under the header; landscape phones and low windows get a compact layout instead of a rotate prompt.

Speed rises for the whole run but stays below a bound, and obstacle spacing is timed to the speed. After five minutes the course keeps tightening, with shorter margins and clusters of two or three obstacles to clear in one jump, so most runs end well before the hour; a run that lasts the full hour ends at a finish line ("Selesai! 1 jam penuh") and is saved like any other. A search solver in the tests clears the generated patterns for 150 seeds at the start, near top speed, and just before the finish line. From 300 points the Elang Jawa flies in at three heights: jump the low one, duck the middle one, and stay on the ground under the high one. Web Audio synthesizes the jump, crash, and a chime every 500 points, when the score blinks; there are no audio files, the mute button is remembered, and the demo is always silent.

The Canvas 2D runtime loads on intersection. Offscreen/hidden-tab states stop animation, personal games pause when focus leaves or the viewport changes width, and personal games resume only through a player action. Reduced motion disables autoplay and decorative movement, while explicit play remains available. The personal best stays in browser storage. Guests can play without signing in; a signed-in player's crashed or finished run is sent to Convex, which replays its recorded inputs on a server-signed seed before saving the score. A guest can choose **Masuk untuk simpan skor** at game over; after Google sign-in returns to the landing, that run is submitted automatically if it ended less than 30 minutes earlier. The pause and game-over panel shows the weekly (reset Monday 00:00 WIB) and all-time top 10. The original Bogor SVG scenery, obstacles, and the cream/navy Dino and Elang sprite sheets live in `public/games/bogor-run/`; their README covers the Codex provenance, controls, and scoring.

## Repository layout

A single Next.js App Router frontend (`src/`) on a Convex backend (`convex/`), managed with pnpm. There is no monorepo split.

```text
.
├── src/
│   ├── app/            Next.js routes and layouts (pages stay thin)
│   ├── components/     React components, grouped by feature
│   └── lib/            Framework-free logic, shared by pages and tests
├── convex/             Backend: schema, queries and mutations, auth, crons
├── public/             Static assets served as-is
├── design/             Design records and still-capture scripts (not shipped)
├── docs/               Written documentation (not shipped)
├── .github/            CI, project-board workflow, issue and PR templates
└── *.config.*, package.json, .env.example, .node-version
```

### `src/app/`: routes

| Path | Purpose |
| --- | --- |
| `page.tsx`, `layout.tsx` | The landing and the root layout |
| `dashboard/` | Signed-in workspace: `tugas` (assignments), `anggota` (members, the access log, and bulk card printing at `anggota/cetak`), `apresiasi`, `papan-skor` (Bogor Run leaderboard), `program` (cohorts with their rosters, teams and role mentors), `kartu` (the member card), `kehadiran` (gatherings and check-in), `tech-support` (mentor requests and the handlers' queue), `profil` (profile and photo) |
| `onboarding/` | Four-screen first-visit flow |
| `tentang/`, `tim/`, `bergabung/`, `program/` (the hub, `catalyst/`, `tech-league/`, `tech-support/`), `privasi/`, `ketentuan/` | Public pages, each listed in `indexablePaths`; `ketentuan/` holds the terms of use, linked beside Privasi in every footer and sign-in note and named on the Google sign-in app's branding page |
| `league/` (the home, `jadwal/`, `faq/`, `kategori/[slug]/`, `daftar/` and `peserta/`) | Tech League, served at its own host by the rewrite in `next.config.ts`; `src/proxy.ts` keeps it off the main host. `daftar/` is the entry (sign-in, participant profile, invites); `peserta/` is Dashboard Peserta, one page per section of its menu |
| `environment/` | Full Three.js scene; `noindex`, used by the still-capture scripts |
| `rai/` | Unlinked easter egg that unlocks the blue dino skin |
| `k/[token]/` | The page a member card's QR opens: whether the card is valid, and the whole card for staff and its holder; `noindex`, rendered per request |
| `api/auth/[...all]/` | Better Auth route handler |
| `robots.ts`, `sitemap.ts`, `icon.svg`, `globals.css` | Search, icon and global styles |

Each of `dashboard/` and `onboarding/` keeps its own `layout.tsx`, `error.tsx` and CSS next to its pages. Page tests (`*.test.tsx`) run in jsdom like the component tests.

### `src/components/`: UI

- Top level: landing sections (`landing.tsx`, `hero.tsx`, `header.tsx`, `join-footer.tsx`), the member intake popup (`member-intake-popup.tsx`, which loads `member-intake-dialog.tsx`), the 3D scene and loading screen (`campus-environment.tsx`, `scene-preloader.tsx`, `dino-playground.tsx`), the landing's titling and motion (`slab-title.tsx`, `decode-text.tsx`, `pixel-clusters.tsx`, `entrances.tsx`, `osd-bar.tsx`, `motion-switch.tsx`), the Bogor Run game (`bogor-run.tsx`), providers (`experience-provider.tsx`, `member-provider.tsx`), the FAQ and JSON-LD blocks, a shared `select.tsx`, the member card face shared by the dashboard and the scan page (`member-card-face.tsx`), the member avatar (`member-avatar.tsx`: the uploaded photo, the Google one, or the pixel initial), and icon sets.
- `dashboard/`, `appreciation/`, `onboarding/`, `rai/`: one folder per feature area.
- Tests sit beside the component as `*.test.tsx` and run in jsdom.

### `src/lib/`: logic

- `campus/`: the Three.js campus model and runtime.
- `bogor-run/`: the game engine, shared with the server replay.
- Domain modules (`assignment.ts`, `appreciation.ts`, `access-log.ts`, `onboarding.ts`, `cohort.ts`, `enrolment-import.ts`, `bevy-export.ts`, `league-team.ts` and `league-import.ts` (Tech League teams and the registration import), `member-card.ts`, `card-print.ts` and `card-sheet.ts` (bulk card printing), `gathering.ts`, `tech-support-request.ts`, `member-table.ts`, `rich-text.ts`), the public pages' content and structured data (`programs.ts`, the `/program` list, `tech-league.ts`, `catalyst.ts`, `member-intake.ts`, `about.ts`, `faq.ts`, `breadcrumb.ts`, with program dates in `schedule.ts`), `bot-api.ts` (the bot API's key check, rate limit and program events), and shared helpers (`chapter.ts` for the chapter year, `site.ts`, `community.ts`, `auth-client.ts`, `auth-server.ts`, `qr.ts`, which draws QR codes on the page, `png.ts`, which marks a PNG as 300 dpi, and `pdf.ts`, a small PDF writer for the card print file).
- Tests sit beside the module as `*.test.ts` and run in the edge runtime.

### `convex/`: backend

- `schema.ts` defines every table: member profiles, appreciations and reviews, assignments with slugs, submissions, reviews and files, Bogor Run runs, bests, players and stats, cohorts with their enrolments, teams and mentors, member cards and their per-year counters, gatherings and check-ins, Tech Support requests, the member oprec setting, the bot API's request bucket, the access log, and account deletions.
- One file per domain: `members`, `memberOprec` (the owners' switch that gates a first kenalan, see `docs/decisions/0018-member-oprec-owners-switch.md`), `access` and `accessLog`, `assignments`, `appreciations`, `dashboard`, `cohorts`, `cards`, `gatherings`, `techSupport`, `bogorRun` and `bogorRunToken`, `discord` with `discordAuth`, `discordLinks` and `discordApi`, the one module that calls Discord (see `docs/DISCORD.md`), and `botApi`, the chapter bot's read-only HTTP API (see `docs/BOT_API.md`).
- `auth.ts`, `auth.config.ts`, `http.ts` and `convex.config.ts` wire up Better Auth; `http.ts` also routes `/bot/v1/` to `botApi`. `crons.ts` schedules upload cleanup (hourly) and run-record pruning (daily).
- `_generated/` is produced by Convex; do not edit it.
- Tests (`*.test.ts`) run against `convex-test`, with no deployment.

### Other folders

- `public/`: `brand/` (logo SVG, Open Graph image), `environments/` (fallback still of the 3D scene) and `games/bogor-run/` (SVG sprites and scenery, with their own README).
- `design/`: generated direction images (`environments/`, `footer-directions/`), reference material, prompts, and the `.mjs` scripts that capture the scene still and the Open Graph image.
- `docs/`: `DASHBOARD.md` (roles and assignments), `APRESIASI.md` (backend, auth, release), `ONBOARDING.md`, `DISCORD.md` (linking Discord and its setup), `BOT_API.md` (the chapter bot's read-only API), `DESIGN.md` (art direction), `VERIFICATION.md` (checks and evidence), `PROJECT_BOARD.md` (roadmap workflow), `CONTRIBUTING.md` (issues, commits and pull requests), `ARCHITECTURE.md` (how the services connect), `TECH_LEAGUE_PRD.md` (what the Tech League platform does this season, by journey and milestone, and the decisions it takes), and `decisions/` (one record per settled decision).
- `deploy/evergarden/`: the deploy script for production and staging, their systemd units, and staging's settings in `staging/` (see Deployment). The directory keeps the name of the frontend's first host.
- `deploy/ci-runner/`: the self-hosted GitHub Actions runner on the production VM that CI can run on, capped below production, with its setup, fallback and removal.
- `.github/`: `ci.yml` (lint, typecheck and test), `project-board.yml`, issue forms (bug, feature, task) and the pull request template.
- Root config: `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.mts` (two projects: `backend` and `interface`), `pnpm-workspace.yaml`, `.env.example`.

## Key modules

- `src/lib/campus/builder.ts`: batched toon geometry, exterior-only voxel unions, and antialiased ink contours.
- `src/lib/campus/model.ts`: complete campus model; deterministic geometry and foliage.
- `src/lib/campus/hills.ts`: a stepped Gunung Salak silhouette on the left and two low foothill layers with valley fog.
- `src/lib/campus/foreground.ts`: near garden geometry and an isolated, half-resolution blur pass.
- `src/lib/campus/runtime.ts`: renderer, directional shadow pass, responsive camera, motion, visibility and cleanup.
- `src/components/landing.tsx`: the landing page.
- `src/lib/member-intake.ts` and `src/components/member-intake-popup.tsx`: the member intake window, dates and links, and the popup that shows them on the landing while intake is open.
- `src/components/campus-environment.tsx`: progressive enhancement and accessible image fallback. The scene's code starts downloading while the page hydrates, because the preloader waits for it.
- `src/components/scene-preloader.tsx`: first-frame loading gate with native modal focus handling, the converging-mark intro and the block dissolve, and a still screen when motion is off.
- `src/lib/motion.ts` and `src/components/experience-provider.tsx`: the site's motion state (`?motion=off`, then the visitor's stored choice, then the system setting), the inline script that applies it before the first paint, and desktop Lenis scrolling. `src/components/motion-switch.tsx` is the visitor's control.
- `src/components/slab-title.tsx`, `src/lib/decode.ts`, `src/lib/entrance.ts` and `src/lib/pixel-clusters.ts`: the VCR OSD Mono slab titles, the decode effect that draws over real text, entrances that play once when an element scrolls in (`data-enter`), and the cells of the corner clusters and the `< >` mark.
- `src/components/osd-bar.tsx` and `src/lib/osd.ts`: the landing's on-screen display (PLAY, FF or STOP, the chapter, five squares and a tape counter), read from the chapters on the page.
- `src/components/join-footer.tsx`: one continuous light section for the membership invitation, shared Bogor landscape, community identity, navigation, and contact.
- `src/components/bogor-run.tsx`: full-width scene composition, autonomous/manual controls, tap zones, the leaderboard panel, focus restoration, and accessible status announcements.
- `src/lib/bogor-run/`: the fixed-tick engine shared with the server replay, the autopilot, responsive projection, Canvas drawing, synthesized sound, sprite frames, leaderboard helpers, and the lazily loaded Convex/auth client (`online.ts`).
- `src/app/rai/` and `src/components/rai/`: an unlinked, noindex easter egg with the Tier Gemini Rising Star badge redrawn as SVG. It unlocks the blue dino skin for Bogor Run (`src/lib/bogor-run/skin.ts`); the landing page's browser console hints at it.
- `convex/bogorRun.ts`: signed run tokens, replay-verified score submission, the public and dashboard leaderboards, moderation, and the 30-day pruning of run records.
- `src/lib/community.ts`: verified official membership and Instagram destinations.
- `src/app/program/page.tsx` and `src/lib/breadcrumb.ts`: the public program hub, and the `BreadcrumbList` JSON-LD helper every program page uses.
- `src/app/bergabung/page.tsx`: the ways to join, their current windows, and the join FAQ.
- `src/lib/about.ts` and `src/app/tentang/page.tsx`: the vision, missions, `AboutPage` JSON-LD, and the about page.
- `src/lib/team.ts` and `src/app/tim/page.tsx`: the Lead, Co-Lead and divisions, `Person` JSON-LD, and the team page.
- `src/lib/catalyst.ts` and `src/app/program/catalyst/page.tsx`: Catalyst roles, schedule and the switch that holds it (`scheduleOnHold`), oprec state, Course and Event JSON-LD, and the public page.
- `src/lib/schedule.ts`: Indonesian date and range labels, and the WIB sign-up window the program pages and member intake use.
- `src/lib/tech-league.ts`, `src/lib/league.ts`, `src/components/league/` and `src/app/league/`: Tech League categories, schedule, registration state, Event JSON-LD, the league host's URLs (`leagueHref`, `mainHref`), its home, which reads as one page down to its questions and ends in the one portal to Daftar, with the Jadwal and FAQ pages (`src/lib/league-pages.ts`, the questions in `src/lib/league-faq.ts`; `docs/DESIGN.md`, "League redesign"), its pixel art (`node design/league-art.mjs <Figma exports>` writes `public/league/art/`, listed in `src/lib/league-art.ts`), Daftar as the entry (sign-in, participant profile, invites) and Dashboard Peserta at `/peserta` (`src/lib/league-peserta.ts` lists its sections, `src/components/league/peserta.tsx` is its shell; the team's steps are `home.tsx` and `team.tsx`), which forms and joins teams only while registration is open (`teamRegistrationState`, #455); `convex/league.ts` holds the teams; `src/app/program/tech-league/page.tsx` is the old page.
- `src/lib/tech-support.ts` and `src/app/program/tech-support/page.tsx`: the Tech Support steps, kinds of help, mentors, FAQ, request link, Service JSON-LD, and the public page.
- `src/lib/faq.ts`, `src/components/faq.tsx`, and `src/components/json-ld.tsx`: FAQ items rendered on a page and as `FAQPage` JSON-LD from one source, and the escaped JSON-LD script tag.
- `src/lib/site.ts`: the canonical origin, shared Open Graph fields, and the per-page canonical helper.
- `docs/DESIGN.md`: Figma evidence, direction choices and implementation rationale.
- `docs/VERIFICATION.md`: checks and evidence boundaries.
- `docs/DASHBOARD.md`: dashboard roles, assignments, submissions, and member management.

`?motion=off` is a deterministic still mode, whatever the visitor has chosen; the `design/` scripts rely on it. `?webgl=off` exercises the image fallback. The landing reads no query string on the server, so it is prerendered.

## Typography and content

Fonts were checked directly in the supplied Figma design-system page. VCR OSD Mono sets the titling: the landing's slab titles (the hero, the five chapters, the join section's tiles), the loading screen's name, mission and level names, the on-screen display, and the member card's name, number and stamp (#135, #142, #311). Pixelify Sans stays for smaller pixel display type (the keyword strip, the dino's speech bubble, the footer wordmark, avatars) and as VCR OSD Mono's fallback. Space Grotesk is used for supporting headings, Poppins for body, and JetBrains Mono for small labels. Those four are self-hosted through Fontsource packages; their licenses ship with those packages. VCR OSD Mono is by Riciery Leal ("MrManet"), from https://www.dafont.com/vcr-osd-mono.font, where dafont lists it as "100% Free"; the download has no license file. It is converted to WOFF2 in `src/fonts/vcr-osd-mono.woff2` and defined once with `next/font/local` in `src/app/fonts.ts`, as `--font-vcr` on `<html>`, so it is preloaded on every page. It lacks Latin Extended letters and the middle dot, so every rule that uses it names Pixelify Sans next.

**Slab titles** follow the chapter's feed posts: capitals, white on a tilted Google-colour slab with a white border and a hard ink shadow, one accent line per title and the other line in ink. The text in the markup keeps its written case; the capitals are CSS.

**Motion** (#310). The landing plays like a tape: the loading screen's clusters converge into the mark, the hero's slabs stamp in, each chapter's badge pops while its title decodes and its art appears as a pixel mosaic, a short tracking wobble marks the change of chapter, an on-screen display along the bottom names the chapter, and letter tiles close the page over the join section. Every effect is decoration over content that is already there: titles are real text at all times, and with motion off, with no JavaScript, or before hydration, everything is visible and still.

**The motion switch** ("Animasi", in the header and the phone menu, in the Tech League header's menu, and in the onboarding footer) turns the site's motion off or on and remembers the choice in `localStorage` (`gdgoc:motion`). Without a choice the system's reduced-motion setting decides; an explicit choice wins either way. The choice is applied before the first paint, as `data-motion` on `<html>`, which all motion CSS follows. The GDGoC IPB lockup is a transparent SVG (`public/brand/gdgoc-ipb.svg`, rendered by `src/components/brand-logo.tsx`) exported from the GDGOC 26/27 Figma file (node `297:9358`); its white box and trace fringes were removed, and the untouched export is kept in `design/references/gdgoc-ipb-logo-figma.svg`.

Copy introduces a community for students across Bogor, its learning areas, and the 2026/2027 programs. Catalyst explicitly describes Hustler, Hipster, and Hacker, following the user's correction. The main “Gabung member” CTAs open the site's own sign-in at `/dashboard`, which leads new members into onboarding; while the member oprec is closed (#464) the hero's button reads “Cara bergabung” and opens `/bergabung`, and the footer's opens the Discord server, with the owners' message beside it. The landing, `/bergabung`, `/twibbon` and the pages with the join footer read that state on the server (`src/lib/member-oprec-status.ts`) and revalidate every minute; program updates and contact links use `gdgoc.ipb` on Instagram. The sticky header and desktop hero keep the existing composition while the text aligns left. The header links Tentang kami (`/tentang`), Program (`/program`), Bogor Run, Bergabung (`/bergabung`) and Twibbon (`/twibbon`, #211); the Tech League host keeps its own links. On the landing it follows the reader: the section in view is underlined in the colour of the quarter of the page it is in, even for the two section links that open their own pages. Elsewhere Bogor Run leads back to the landing's game, and the current page's link is marked. Its gaps tighten as the window narrows, the motion switch shows its icon alone under 1400 px, and the menu replaces the links from 1023 px down, so no label wraps at 1024 px. Its CTA adapts to the session, which it reads from the same-origin `/api/auth/get-session` after hydration, so no auth client ships with the landing. It reads Dashboard before the check, Masuk for guests (via the dashboard's Google sign-in), and a pixel initial with "Hai, <first name>" and Dashboard for members, who also get a one-tap avatar next to the menu on phones. Apresiasi lives inside the dashboard, and "Gabung member" stays in the hero and footer. No event dates, program-registration availability, or unverified metrics are invented.

## Search and sharing

The landing, `/tentang`, `/tim`, `/bergabung`, `/program`, `/program/catalyst`, `/program/tech-league`, `/program/tech-support`, `/privasi` and `/ketentuan` are indexable, listed once in `indexablePaths` in `src/lib/site.ts`. Each sets a canonical URL, so `?motion=` and `?webgl=` previews count as the landing. The dashboard, onboarding, `/rai`, `/environment`, the two design galleries, and the world previews are `noindex`. `/robots.txt` blocks only `/api/`, so crawlers can still read those `noindex` tags, and `/sitemap.xml` lists every path in `indexablePaths`. A new public page adds its path there and sets `canonical()` with the same path. All absolute URLs come from `NEXT_PUBLIC_SITE_URL`, falling back to `https://www.gdgocipb.com`. Tech League's root on its own host replaces `/program/tech-league` in that sitemap when `NEXT_PUBLIC_LEAGUE_URL` is set: `robots.txt` is the same file on both hosts and names the main sitemap, which lets it list the league's URL, so there is no second sitemap.

Every page shares one Open Graph and Twitter card image, `public/brand/og-image.jpg` (1200 × 630). Its background is a still of the landing's Three.js campus, not the concept illustration: `node design/og-image.mjs` opens `/environment?motion=off` on a running local site in headless Chrome (through `design/campus-still.mjs`), captures the rendered scene, and adds the lockup and the hero headline. Rerun it after changing the scene, the lockup, or the headline. The landing also carries `Organization` and `WebSite` JSON-LD with the chapter's names, logo, and Instagram page. The landing's title leads with "GDGoC IPB University" and keeps the Komunitas Mahasiswa Bogor positioning; its description opens with the full "Google Developer Group on Campus IPB University". The JSON-LD also lists "GDG on Campus IPB University", the name on the official chapter page, and the earlier "GDSC IPB" recorded there. A page that sets its own `openGraph` must build it with `canonical()` from `src/lib/site.ts`, because Next.js replaces nested metadata instead of merging it.

Google Search shows only part of the site's JSON-LD. It uses the `BreadcrumbList` on every public page, on desktop results only since January 2025, and the landing's `WebSite` and its publisher `Organization` for the site name and logo. Course results ended in September 2025 and FAQ results on 7 May 2026, so `Course` on `/program/catalyst` and `FAQPage` on the Catalyst, Tech League, Tech Support and join pages are not shown. Since June 2025 Google's event results take only events at a physical location that the general public can book: the online Catalyst and Tech League `Event`s are not eligible, and Catalyst, which admits participants through oprec, would not qualify even in person. A Tech League final at a public venue could get its own `Event` with a `Place` and an address. The rest of the markup stays, because it is valid schema.org and Google's notes on retired types say such markup can be left for search engines and other systems to read. Check changes in the [Schema Markup Validator](https://validator.schema.org), which reads every type; Google's [Rich Results Test](https://search.google.com/test/rich-results) reports only the types Google still shows. The dates come from Google's [Search Central documentation updates](https://developers.google.com/search/updates).

## Deployment

Live site: [www.gdgocipb.com](https://www.gdgocipb.com/). `gdgocipb.com` redirects to it, preserving the path, so sign-in always runs on the one origin Better Auth trusts.

The source repository is `gdgoc-ipb-university/gdgoc-web`. `release` is the production branch: every push to it deploys production. `main` is the integration branch. Pull requests merge there, and staging at [www.gdgocipb.space](https://www.gdgocipb.space), with the league at [league.gdgocipb.space](https://league.gdgocipb.space), follows it on its own, a few minutes after each merge, as the preview of the next release; a merge to `main` never reaches production on its own ([ADR 0006](docs/decisions/0006-production-deploys-from-release.md)). Staging runs on another VM against the Convex development deployment and signs in through its own Google OAuth project ([Staging](docs/ARCHITECTURE.md#staging-vm-and-cloudflare-tunnel), [ADR 0015](docs/decisions/0015-separate-google-oauth-project-for-development.md)).

Production runs on two hosts since 26 November 2026, when it left Evergarden, the maintainer's VM, to free it for development work ([ADR 0016](docs/decisions/0016-production-on-mitya-and-aws.md)):

- **Mitya**, a small VM, runs the frontend as the `arisu` user: `next start` on its loopback, which the Cloudflare tunnel "Fatir Mitya" publishes as `www.gdgocipb.com`, `league.gdgocipb.com` and the apex. The deploy timer below runs there, and so does the chapter's Discord bot, from its own repository.
- **`aws-dev`**, an AWS EC2 VM in `ap-southeast-2`, runs the Convex backend: Convex's open-source image, pinned by digest, under Docker Compose in `/srv/convex-prod`, with its data in SQLite on the VM's disk. The Cloudflare tunnel "AWS Dev" publishes its client API at `https://convex.gdgocipb.com` and its HTTP actions, which serve Better Auth and the bot API, at `https://convex-site.gdgocipb.com`.

The frontend has been self-hosted since 18 November 2026, when Vercel's Hobby limit blocked the old project ([ADR 0011](docs/decisions/0011-frontend-self-hosted-on-evergarden.md)), apart from a few hours on 22 November back on Vercel that ended when Vercel blocked the team over an unpaid invoice ([ADR 0012](docs/decisions/0012-frontend-on-vercel-again-evergarden-standby.md), [ADR 0013](docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)), and the Convex backend since 13 November 2026 (#278). Both ran on Evergarden until 26 November. Until 13 November production's backend was the Convex Cloud deployment `adamant-lobster-969`; staging still runs on a Convex Cloud development deployment.

A user timer on Mitya checks `release` every minute and deploys a new tip with [`deploy/evergarden/deploy.sh`](deploy/evergarden/README.md):

1. Unpack the commit into its own build directory, beside the live one, and run `pnpm install --frozen-lockfile` and `next build` there.
2. Push the Convex functions with `convex deploy`, only when something they are built from changed since the last push: `convex/`, the shared code it imports from `src/lib/`, or `pnpm-lock.yaml` (`FUNCTION_PATHS` in the script, kept honest by `convex/function-sources.test.ts`, #445). A push makes every open tab rerun its queries, so a release without backend changes skips it.
3. Switch the `current` link to the new build, restart the server (about a second), and check `www.gdgocipb.com`, its `/api/auth/get-session` and `league.gdgocipb.com`. If a check fails, switch back to the previous build.

The backend therefore ships before the frontend that depends on it, as it did on Vercel. A failed install, build or push stops before anything goes live. Any failure posts one line to the Core Team's `#incident-report` channel, and the timer leaves that commit alone until `release` moves. Deploys show in `journalctl --user -u gdgoc-web-deploy` as `arisu` on Mitya.

Staging deploys itself from `main` the same way, with the same script and timer on Tsukuru as `durin`, set for staging by `deploy/evergarden/staging/deploy.env` (#465). A merge to `main` is live on [www.gdgocipb.space](https://www.gdgocipb.space) a few minutes later. Its functions go to the Convex development deployment with a development deploy key, and its failures post to the same channel, opening with "Staging".

The frontend's build-time environment is `~/credentials/gdgoc-web/web.env` on Mitya, linked into each build as `.env.production.local`: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_LEAGUE_URL`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` and `INCIDENT_WEBHOOK_URL`. A change takes effect with the next build (`gdgoc-web-deploy deploy`). The admin key the deploy pushes functions with stays in a separate file only `arisu` can read, `~/credentials/convex/gdgoc-web-prod.env`, with `CONVEX_SELF_HOSTED_URL=https://convex.gdgocipb.com`: the backend is on another host, so the push goes through its public URL. Auth secrets live only in Convex.

To deploy by hand, as `arisu` on Mitya:

```sh
gdgoc-web-deploy status          # what is live, release's tip, kept builds
gdgoc-web-deploy deploy          # rebuild and deploy release's tip, even if it is live
gdgoc-web-deploy deploy <commit> # deploy an older commit on release
```

[`deploy/evergarden/README.md`](deploy/evergarden/README.md) covers each host's settings, installing the script and units on Mitya and Tsukuru, and recording deploys as GitHub deployments. See `docs/APRESIASI.md` for the backend environments and release checks.

### Convex production

- **CLI.** `convex env`, `convex run` and `convex deploy` reach production when `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` are set and `CONVEX_DEPLOYMENT` and `CONVEX_DEPLOY_KEY` are empty. A checkout's `.env.local` sets `CONVEX_DEPLOYMENT`, and the CLI refuses it alongside the self-hosted pair. No `--prod` flag is needed, because the pair already names the backend. Load the admin key from a file only you can read, never from the command line, for example:

  ```sh
  (set -a; . ./prod.env; set +a; CONVEX_DEPLOYMENT= CONVEX_DEPLOY_KEY= pnpm exec convex env set GOOGLE_CLIENT_SECRET) # prompts for the value
  ```

  Environment variables apply at once, without a deploy. Never run `convex env list` to see which ones are set: it prints every value, and multi-line values such as `JWKS` slip past filters like `cut -d= -f1`. Check a variable by its effect instead.
- **Backups.** `aws-dev` exports production with its file storage every 6 hours until 30 November 2026, then nightly at 02:30 WIB, from the database's own host: a system timer, `convex-backup.timer`, runs the export as `aliceevr`. Each export's zip is checked, the newest 14 stay on that VM, and each one is copied to Cloudflare R2. R2 deletes each copy 30 days after upload, by a lifecycle rule on the `gdgoc-convex-backup` bucket (#435), so data deleted from production leaves every backup within 30 days, as `/privasi` says.
- **Upgrades.** The backend image changes only on purpose, with a backup taken first (#278 lists the steps). Upgrade production's backend before a `convex` npm upgrade on `main`: staging runs Convex Cloud's latest backend, so it can't catch what an older self-hosted backend rejects.

### Rolling back

Mitya keeps the newest three builds. As `arisu`, `gdgoc-web-deploy rollback` switches to the build before the live one and restarts, in a few seconds; `gdgoc-web-deploy forward` switches back. Neither builds anything or pushes Convex functions, so the functions stay at the newest push. After a rollback the timer holds until `release` moves, so the fix ships with the next release. Prefer `rollback` to `deploy <older commit>`: a deploy pushes that commit's functions over production's when `convex/` differs.

### Vercel

Vercel is not used ([ADR 0013](docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). The project `gdgoc-ipb-web`, in the `evergarden-project` team, keeps its settings, but its Ignored Build Step is `exit 0`, so it builds nothing. `vercel.json` (functions in `sin1`) and `.vercelignore` stay in the repository, unused, so a return would need no code change. Vercel's build would push Convex functions on every release, as the timer does, and only one of them may deploy: changing the Ignored Build Step is a switch of deployer. Returning to Vercel takes a new decision; [`deploy/evergarden/README.md`](deploy/evergarden/README.md) keeps the steps.

### Releasing

1. Run **Actions → Release → Run workflow**. It opens a pull request from `main` into `release`, titled `chore(release): YYYY-MM-DD WIB`, that lists every commit, pull request and closed issue it ships. It stops with a notice when `main` has nothing new, and refuses when a release pull request is already open.
2. Check those changes on staging, and note any Convex schema change, deleted or renamed function, or new environment variable in the pull request: the deploy pushes Convex production before the frontend goes live, and a new frontend variable goes in `web.env` on the VM first.
3. Merge the pull request with a **merge commit**, not squash. The "Protect release" ruleset allows only merge commits, requires resolved threads and the "Lint, typecheck and test" check (already on `main`'s tip), and blocks force pushes and deletion.
4. Within a few minutes the VM deploys it (`gdgoc-web-deploy status` shows the live commit); then check the shipped changes on [www.gdgocipb.com](https://www.gdgocipb.com/).

A hotfix takes the same path: fix it on `main` by pull request, then release. Org admins can bypass the ruleset only during an incident.

Since 18 November 2026 the repository is private on GitHub's Free plan, which does not enforce rulesets on private repositories: "Protect main" and "Protect release" stay configured but stop nothing, so anyone with write access could push to `release` directly, and the VM would deploy it within a minute. The maintainer accepted that risk on 18 November. Release only through the Release workflow's pull request, merged as above.
