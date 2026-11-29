# Verification — 28 September 2026

## Initial and perspective revision checks

The interaction checks in this section document earlier revisions. The latest revision below removes greeting and manual pause controls while preserving automatic reduced motion.

- `pnpm install`: completed with an explicit allowlist for the normal `unrs-resolver` native dependency build. ESLint 9 is pinned because the installed Next ESLint plugins declare compatibility through v9.
- `pnpm check`: ESLint, generated Next route types, and TypeScript passed.
- `pnpm build`: production build passed for `/`, `/directions`, `/environment`, and `/icon.svg`.
- Production app served locally on `127.0.0.1:3105`; the development server runs on `127.0.0.1:3104`.
- The revised production browser loaded the geometric campus: Three.js r186, 12,313 campus/foliage solids plus three terrain ridges and 18 idle draw calls. No broken images or horizontal overflow were observed in that check. The production-origin console had no warnings or errors.
- All four direction cards and their artwork loaded. Each PNG download corresponds to a real local asset. The four originals plus the selected AHN revision are 1672 × 941 PNGs, with WebP counterparts.
- Responsive viewport reviews: desktop 1440 × 900, mobile 390 × 844, and narrow mobile 320 × 740. Mobile uses separate copy and environment regions; the full scene composition remains visible.
- Hero Dino greeting changes the live status text. A finite jump accompanies it while motion is enabled. A separate keyboard-operable control exposes the same action.
- Pause stops the render loop: the observed frame counter remained at 379 across successive reads while paused.
- Mobile menu opens, Escape closes it and restores focus to its trigger, and the main CTA navigates to the exploration section.
- Pausing mid-reveal leaves all content visible. A specific repair cancels the reveal animation and guarantees full opacity in the paused and reduced-motion modes.
- System reduced motion was emulated in the browser and reset afterward. The main scene rendered a still frame, `data-motion` became `off`, and every reveal remained visible.
- `?webgl=off&motion=off` produced zero hero canvases, a successfully loaded reference image, readable content, and working native links.

## Perspective / lighting / foliage / horizon revision

- Compared the revised low three-quarter camera, AHN silhouette, Dino scale, directional lighting, and horizon against the selected `01-hello-campus-ahn-cel-v2.png` illustration.
- Reviewed the production scene at a confirmed 1440 × 810 viewport and the mobile landing at 390 × 844. The heading clears the roof; mobile keeps the complete scene visible below the copy.
- Exercised camera parallax with pointer movement across the scene. A 65 × 65 canopy sample was byte-identical at frames 1,720 and 3,195 while the scene continued animating, after the camera settled. The previous triangular self-shadow artifacts were absent in the inspected foliage.
- Ran topology assertions for a single voxel, adjacent voxels, duplicate cells, an elbow arrangement, and a solid 2 × 2 × 2 block. Exterior face counts and flat normals all passed; shared and duplicate faces are removed.
- The user's cropped screenshot identified a white gap between the left edge of the courtyard and the distant meadow. Added a continuous terrain foundation beneath both. A camera/ground intersection sweep covered 119,313 visible sample points across four desktop/mobile aspect ratios and nine parallax positions; all lie within the corrected foundation bounds.
- Dino greeting still updates the live status; motion pause held the frame counter at 4,201 across successive reads, and resume restarted rendering.
- Re-ran `pnpm check`, `pnpm build`, and `git diff --check` after the final source changes. The local production server was restarted with the updated build.

## Scene cleanup and foreground revision

- Removed the scene greeting buttons/status, manual motion toggles, location/curiosity caption, and community Dino's click hint. The ordinary Instagram community CTA remains.
- Replaced the dark courtyard line grid with narrow warm tile joints. Added western canopy/understory and aligned the upper pointed window with the central-core emblem in the selected camera view.
- Added near garden geometry with an isolated two-pass blur. Production canvas reports `foreground=blurred-3d-garden`, 16,179 campus/foliage solids, 24 draw calls and 463,387 submitted triangles during idle. Only the foreground plants are blurred.
- Reviewed the updated production scene at 1440 × 810, landing at 1440 × 900, and both routes at 390 × 844. The requested hero UI is absent, corner vegetation is visible, the architecture remains sharp, and no horizontal overflow was observed. The mobile full-scene back link remains at the top.
- Emulated system reduced motion: the production scene reported `motion=paused` and held frame 465 across successive reads. Reset emulation and confirmed animation resumed on the landing. There is no hidden saved manual preference.
- The final production-origin console returned no warnings or errors; the landing had no broken images.
- `pnpm check`, `pnpm build`, and `git diff --check` passed. Restarted the production preview on `127.0.0.1:3105` with the new build.

## Community profile / Salak / light footer — 23 September

- Replaced the generic high horizon ridges with the authored double-summit Salak profile on the left and two low misty foothill layers. Reviewed the silhouette, copy clearance, repositioned clouds, and retained sharp AHN against the reference photograph and local scene.
- Desktop copy retains its original 11% left margin and maximum 740px block. The final headline stays on two lines with no horizontal overflow; body text is 16px on desktop and 14px on mobile. Reviewed desktop at 1440px and 1024px, the 761px desktop breakpoint, mobile at 390px, and narrow mobile at 320px. The final production preview also passed at the user's 504px viewport.
- Header, hero, and closing CTA all use “Gabung member” and the same official GDG chapter URL. Inspected the destination live and confirmed its “Join us” button. No membership action or external form was submitted.
- The invitation and footer are one warm-paper surface (`rgb(250, 249, 242)`). Reviewed the full composition at 1440 × 1000 and the complete mobile footer at 390px. Navigation, contact, and the small pixel garden share that surface; the rejected dark variation is absent.
- Sticky navigation remains at `top: 0`. In the final production app, a menu-to-Program click closed the menu and placed the target at 99.5px below the viewport top while motion and the fine-pointer Lenis path were enabled. The native still-mode path placed it at approximately 100px.
- Re-ran `pnpm check`, `pnpm build`, and `git diff --check` after the final source change. Restarted local production on `127.0.0.1:3105`.
- Final production inspection: `data-backdrop=gunung-salak`, scene ready, 23 idle draw calls, 463,731 submitted triangles, no broken images or heading/page overflow, and no console warnings or errors.

## Catalyst / preloader / vibrant garden / footer concepts — 23 September

- Catalyst explicitly names Hustler (project management), Hipster (UI/UX), and Hacker (software development). The descriptions were cross-checked against the local Catalyst role table and the user's correction.
- Throttled browser networking to 350ms latency / 220KB per second and CPU to 4× slowdown. Observed the loading screen while `data-ready=false` and no scene frame existed; after frame 1 the scene became ready, the preloader exited, and body scrolling unlocked. Reset both emulations afterward.
- Forced `?webgl=off` and separately blocked the actual campus JavaScript chunks through browser network emulation. Both cases produced zero main-scene canvases, a fully loaded static image, no remaining loader, and restored scrolling. The 12-second stalled-initialization watchdog is implemented; its timeout was not separately fault-injected.
- Opened the page directly at `#explore` with the hero offscreen. The scene still painted and released the loader; the Program target was at 100.3px below the viewport top. The page remained scrollable.
- Emulated system reduced motion at 320 × 740. The scene rendered, the loader exited, `data-motion=off`, and the main scene remained at frame 2 across two reads. Reset emulation afterward.
- Reviewed the scene at 1440 × 900 and 390 × 844, including the varied green crowns, yellow/coral flowering trees, broad tropical leaves, left signpost, turquoise pond, Salak mist, and blurred foreground. Checked 320px page width with no horizontal overflow. The camera, AHN silhouette, and left-aligned desktop copy remain in place.
- All four generated CTA/footer PNGs are 1586 × 992, with WebP review versions. Visually inspected all four original outputs for readable membership copy, distinct compositions, and a continuous light palette. The gallery rendered two columns at desktop and one at 320px; all four images loaded and cards/headline had no horizontal overflow. Each full-size/download link points to its matching local PNG.
- `pnpm check` passed ESLint and TypeScript; the final `pnpm build` and `git diff --check` passed. The build includes `/footer-directions`. Restarted local production at `127.0.0.1:3105`.
- Final production scene: ready with no loader, 23 draw calls, 438,413 submitted triangles, 15,660 main-scene solids, `garden=mixed-canopies-flowering-tropical-wayfinding`, and no page overflow. Footer background remains `rgb(250, 249, 242)`. The production-origin console reported no warnings or errors.

## Private repository and first public deployment — 23 September

- Updated the hero, About copy, footer invitation, page title, and description to **Komunitas Mahasiswa Bogor**, following the user's instruction before deployment.
- `pnpm check`, `pnpm build`, and `git diff --check` passed. Added the Vercel Next.js configuration, pinned Node.js 24.x, and ignored local Vercel linking files in Git.
- Created `https://github.com/dikaprilio/gdgoc-web` as a private repository. GitHub reported `isPrivate=true`; remote `main` matched application commit `4b457157a008b390851e8ddb83d6702a88ef8f05` after push.
- Deployed with Vercel CLI 59.23.2 to `bibobaggins-projects/gdgoc-web`. Deployment `dpl_BNMd7JQu2j1YxAN5U7r2oo1e8mok` reached `READY` with the production alias `https://gdgoc-web.vercel.app/`. The hosted build installed pnpm 11.22.0 dependencies and compiled Next.js 16.3.5 successfully.
- Opened the public production alias in a browser. Confirmed the Bogor title/description and visible copy, successful removal of the preloader after initialization, a live 3D canvas with Salak and the varied garden, zero broken images, no horizontal overflow, and no console warnings or errors. The main scene reported 23 draw calls and 438,413 submitted triangles.
- CLI-created `.env.local` and `.vercel/project.json` are ignored by Git. No account tokens or local environment files were committed.
- This release was deployed through CLI. Git-triggered automatic deployments have not been configured.

## Convex, Google OAuth and Apresiasi — 24 September

- Created a dedicated `dika/gdgoc-web` Convex project with separate development and production deployments. Deployed the Better Auth component, schema, indexes, and owner/reviewer-protected functions to both.
- Created the dedicated Google Cloud project `gdgoc-web-509612` and `GDGoC Web` OAuth client with user approval. Google reported **In production**. Only `openid`, `profile`, and `email` are requested; client secrets are stored only in Convex.
- `pnpm check`, `pnpm test` (20 tests across 3 files), `pnpm build`, and `git diff --check` passed. Tests exercise actual Better Auth component sessions, expired/unverified users, owner isolation, reviewer allowlists, revision conflicts, retries, validation, review transitions, draft limits, autosave races/recovery and form interactions.
- In Chrome, completed a real Google sign-in through the local Next.js callback and authenticated Convex queries. Created an explicitly labeled development draft, changed its content, waited for **Tersimpan di akun**, reloaded the entire page, reopened the saved draft, and verified its fields were restored. This is a development record, not a public submission.
- Reviewed the authenticated editor at 390px and 320px, including conditional team fields. Document width matched viewport width. Text inputs, selects and textareas were 16px. Emulation was reset afterward; these were browser checks, not physical-device tests.
- Verified that the signed-in non-reviewer receives **Akses khusus tim peninjau**. The reviewer allowlist remains empty until the owner specifies the Google emails to authorize.
- Exercised complete form preview and submit interactions using a temporary local UI fixture, then removed the fixture before the final build. The fixture did not submit to the real backend; backend submission and review transitions are covered by `convex-test`.
- The landing retained both 3D canvases, no overflow, and a sticky header at top 0. Its thin horizontal progress bar advanced from 0 to approximately 0.69 while scrolling and reached full width at the document bottom. The new Apresiasi item caused wrapping at 820px, so the compact menu now starts at 960px; checked opening it, closing with Escape, and focus restoration. Desktop checks returned no console warnings or errors.

- The first production release (`a5b6857`, Vercel deployment `dpl_912tpBWW52ZsmwkeioatezsoUsNr`) reached **Ready** and the production alias was assigned even though the CLI output stream ended with a network fetch error. An independent `vercel inspect` confirmed its final state. `/apresiasi`, `/privasi`, and `/api/auth/get-session` all returned HTTP 200.
- Completed Google login directly on `https://gdgoc-web.vercel.app/apresiasi`, returned through its production callback, and observed the authenticated account and empty production workspace from Convex. No warning/error logs were returned. The development QA draft is isolated from production; no appreciation was submitted or published from the production account.

## Birds and Dino blinking — 25 September

- Added five solid voxel birds above AHN, using a bounded looping flight path, banking, individually phased wingbeats, and gliding intervals. Bodies and two hinged wings use three instanced draw calls, do not enter the static shadow map, and release instance buffers on disposal.
- The main campus Dino and the smaller community Dino share a 14-second blink rhythm with short eyelid closure and an occasional double blink. Eye scaling is centered on the eye instead of the character origin.
- Inspected the desktop environment and landing at 1440px and the landing at 390px. Birds remain above the roof and outside the text area; mobile document width matched the viewport. The main campus rendered 25 idle draw calls and 439,061 triangles.
- Observed the main Dino's closed-eye state and captured a close-up showing the thin horizontal eyelid. Independently observed the smaller community Dino entering its closed-eye state.
- Emulated reduced motion: the campus reported paused motion, open Dino eyes, and five stationary birds. Its frame counter stayed at 3,854 across successive reads. Reset motion emulation afterward. No console warnings or errors were observed during the desktop checks.
- `pnpm check`, `pnpm build`, and `git diff --check` passed. The change is scene-only; the appreciation backend and authentication were not modified.

## Mouse camera parallax — 25 September

- Inspected Deliverologi's local Three.js scenes and reused their time-based damping approach. Mouse movement now drives a bounded camera dolly across the entire hero, including the membership link, while the HTML copy stays fixed. Leaving the hero or losing focus returns the target to the resting composition.
- Reviewed opposite desktop camera positions with the near blurred plants, Dino, AHN, Salak and clouds in view. The camera offset changed from `0.775,0.693` to `-0.961,-0.841`; the hero copy retained exactly the same bounding rectangle. Hovering the CTA produced `-0.637,0.080` and pointer exit settled to `0.000,0.000`.
- Emulated reduced motion, moved the mouse, and confirmed a centered camera and paused render loop. Frame 3,532 stayed unchanged across reads. Narrow mobile layout remained centered, rendered the full campus, and scrolled without horizontal overflow. These were browser viewport and input-capability checks; synthetic touch dispatch is unsupported by the in-app browser, so a physical touch gesture was not tested.
- No console warnings or errors were reported. Normal rendering remains at 25 draw calls and 439,061 triangles. `pnpm check`, `pnpm build`, and `git diff --check` passed.

## First-time member onboarding — 26 September

- Implemented four screens for name, campus/program, WhatsApp invitation, and GDG Community invitation. Inspected the Ngonlenin combobox primitive and followed its searchable, labeled, keyboard-operated pattern using React Aria Components.
- `pnpm test`: 34 tests across 5 files passed. Coverage includes active verified sessions, owner isolation, required fields and ordering, custom education values, revision conflicts/retries, completion, new-draft prefill without modifying older drafts, focus/error handling, selection without premature submit, mobile Next behavior, pointer submission with input focus retained, Back navigation, and optional invitations.
- Axe-core found no applicable A/AA semantic violations across all four screen fixtures. Rendered contrast was checked separately because JSDOM has no pixel layout. Normal body/hint/placeholder text ratios exceed 4.5:1, the input border exceeds 3:1, and the primary button is 5.17:1. This is scoped verification, not a full WCAG certification.
- Completed real Google sign-in against the development backend, observed automatic onboarding, saved an explicitly labeled development name and education values, and reloaded to confirm the saved invitation screen resumed. Completed the flow without joining either external service, reached the authenticated appreciation workspace, then opened `/onboarding` again and was returned to the workspace without repeating the introduction.
- Reviewed the desktop form and mobile layout at 390 × 844. Text inputs were 16px and exposed the expected `next`/`done` hints. In a 390 × 480 viewport representing reduced keyboard space, the focused program input and dropdown remained visible and the page had no horizontal overflow. This was a viewport/keyboard interaction check, not a physical phone test.
- The WhatsApp destination displayed the expected **Members GDGOC 26/27** invitation. Both invitation links use a new tab, and no membership was submitted or claimed. The development browser reported no warnings or errors after completion.
- The 320px first screen had no horizontal overflow and retained 16px input text. After the authenticated checks, the single clearly labeled onboarding QA profile was removed from development; the temporary internal cleanup function was also removed. No production profile or older appreciation draft was changed by this cleanup.
- The official GDG chapter loaded with its **Join us** button. Production Convex deployment completed with the additive `memberProfiles.by_owner` index and no index deletions, before releasing the new frontend.
- Application commit `69e195b` was pushed to the verified private `dikaprilio/gdgoc-web` repository. Vercel deployment `dpl_AFwSqEz7pj1CHMqrrbGQho62LCT7` passed its production build, reached **READY**, and was aliased to `https://gdgoc-web.vercel.app/`.
- Reloaded the existing signed-in production appreciation workspace and observed its automatic redirect to `/onboarding`, with the four-step indicator and Google-prefilled name. At the 864px browser viewport, the page had no horizontal overflow, the name input was 16px with `enterkeyhint=next`, and the viewport meta included `interactive-widget=resizes-content`. The live form and illustration rendered without console warnings or errors. No production onboarding values were submitted, and the pre-existing production draft was untouched. Temporary browser emulations were reset and QA tabs closed.

## Git-connected deployment on new projects — 27 September

- Created the Convex project `lisafronaldio123/gdgoc-ipb-web` with production deployment `adamant-lobster-969`, and set its own `BETTER_AUTH_SECRET` and `SITE_URL`. A development push created all schema indexes and installed the Better Auth component without errors.
- Created the Vercel project `aldio-lisafrons-projects/gdgoc-ipb-web` (Next.js, Node 24.x), connected it to `gdgoc-ipb-university/gdgoc-web`, set the build command to `pnpm exec convex deploy --cmd 'pnpm build'`, and restricted builds to production with an Ignored Build Step. The production deploy key was piped from Convex into a Vercel secret without being printed or written to the repository.
- Git-sourced deployment `dpl_DHc1qbpmsxx6xgWbte7yGE5AFzp9` of `main` (`8bba65c`) reached **Ready** and was aliased to `https://gdgoc-ipb-web.vercel.app`. The build log shows pnpm 11.22.0, a successful Next.js build, and Convex functions deployed to `adamant-lobster-969`.
- `/`, `/apresiasi`, `/onboarding`, `/privasi`, `/environment`, `/api/auth/get-session` (signed out: `null`), and `/api/auth/convex/jwks` returned HTTP 200. The client bundle references only the production Convex URL.
- Google credentials were not yet configured, so `auth:configuration` reported `googleEnabled: false`. Production Google sign-in was not tested.

## Production domain — 28 September

- The Vercel project `gdgoc-ipb-web` serves the custom domain `gdgocipb.com`. `https://www.gdgocipb.com` is canonical; `gdgocipb.com` already redirected there with a 308.
- Set production Convex `SITE_URL` and Vercel production `NEXT_PUBLIC_SITE_URL` to `https://www.gdgocipb.com`, replacing `https://gdgoc-ipb-web.vercel.app`. Set production `APPRECIATION_ADMIN_EMAILS` to the project owner's verified Google email.
- Configured `gdgoc-ipb-web.vercel.app` as a 308 redirect to `www.gdgocipb.com` in the project's domain settings. `https://gdgoc-ipb-web.vercel.app/dashboard?x=1` and `https://gdgocipb.com/apresiasi` returned 308 to the matching `www.gdgocipb.com` path and query.
- `https://www.gdgocipb.com/dashboard` returned 200, the only deployment its client bundle targets is `adamant-lobster-969` (the bundled Convex library also contains its example URL `happy-otter-123`), `/api/auth/get-session` returned `null` while signed out, and production Convex exposes the dashboard functions from `97968b8`.
- Production `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are not configured, so `auth:configuration` still reports `googleEnabled: false`. Production Google sign-in was not tested.

## Bogor Dino footer game — 28 September

- Found the organization repository `gdgoc-ipb-university/gdgoc-web` through GitHub CLI and fast-forwarded the local main branch to `2d507fb`, including the dashboard and canonical-domain changes. Feature work is based on that organization main, rather than the older personal remote. The existing Git integration deploys main; branch/PR previews are disabled in the documented Vercel configuration.
- The light footer now has a game column, a shifted GDGoC identity column, and community navigation. It includes Dashboard and Privacy links. The membership CTA, cream background, campus environment, and authentication/backend code are retained.
- Created five small SVG pixel assets: two-frame Dino, green angkot, taro basket, rain puddle, and a Salak/Tugu Kujang backdrop. Their combined source size is 4,335 bytes. These are original simplified illustrations, not surveyed landmarks or a transport-route map.
- `pnpm test`: **68 tests across 11 files passed**. New coverage checks collisions with every obstacle, successful jumps at initial and maximum speed, held-key handling, paused scoring, frame/spacing bounds, retries, stored-score validation, scoped keyboard controls, offscreen pause, unmount cleanup, asset-load recovery, and accessible control semantics. `pnpm check`, `pnpm build`, and `git diff --check` passed.
- Browser gameplay demonstrated keyboard jumping, a collision and game-over score of 42, restart, P-to-pause, resumption, and automatic pause after scrolling out of view. Reload preserved the best score. With system reduced motion emulated, the game stayed idle until explicitly started; a timed jump cleared the angkot and reached score 52 before pausing.
- Visually reviewed the footer at 1440 × 1000, 1024 × 900, 390 × 844, and 320 × 740. Desktop uses game/identity/navigation columns; tablet keeps the game alongside the directory; mobile stacks the game and identity above two navigation columns. The document did not overflow horizontally at any checked width. Mobile checks used viewport emulation and browser input, not a physical touch device.
- The game control fixture passed applicable axe-core A/AA checks with pixel contrast evaluated separately. Measured contrast was 5.63:1 for HUD text, 4.90:1 for secondary instructions, and 9.96:1 for the start control. Score ticks do not change the live announcement. The development browser reported no warnings/errors, and the existing campus reported `data-ready=true`. Browser viewport and reduced-motion overrides were reset after QA.
- Served the optimized Next build on `127.0.0.1:3106`. The game loaded its runtime and local SVG assets, started on command, reached a collision at score 42, and exposed the retry control. The production-build browser reported no warnings/errors. These are local build checks; publication follows the organization's main-branch deployment workflow after PR merge.

## Full-width autonomous footer — 28 September

- Fast-forwarded organization main to `4d32a24` after PRs #6 and #7 merged. This revision uses the latest dashboard/navigation routes and is proposed on a fresh branch.
- Replaced the isolated game card and decorative CTA garden with one full-width canvas over a continuous light Bogor landscape. The right-side Dino plays autonomously; taking control opens a wide arena, and returning restores the membership invitation and its keyboard focus. The responsive camera keeps jumps below the game header.
- The Dino uses an original cream/navy SVG sheet with a wider head and torso, short legs, and no accessories. Its four 44 × 47 frames retain the existing collision/animation dimensions. Scenery, obstacles, and Dino are editable SVGs; no Chromium assets are bundled.
- `pnpm test`: **87 tests across 13 files passed**. Coverage includes two minutes of autonomous obstacle cycles, separation from player scores/storage, offscreen and reduced-motion suspension, manual takeover/return, focus restoration, resize pause, cleanup, collision/jump behavior, and projection at 320–1920 px. `pnpm check`, `pnpm build`, and `git diff --check` passed.
- Browser QA covered desktop and 320/355 CSS-pixel mobile widths without horizontal overflow. The local optimized build on `127.0.0.1:3106` demonstrated autoplay, its pause control, personal takeover, game over, keyboard pause, return to the membership CTA, and reduced-motion disabling autoplay; the campus still reached `data-ready=true`. These are browser emulation checks, not physical-device tests.
- After the final Dino redraw, the optimized desktop preview visually confirmed the wider cream/navy silhouette running and jumping in the shared landscape. The full 87-test suite, check, and build passed again; the 44 × 47 frame/collision dimensions are unchanged.
- The control fixture passed axe A/AA rules available in jsdom. Separately calculated contrast: instructions 5.93:1, secondary instructions 4.75:1, action label 10.13:1, directory copy 5.01:1. Score ticks remain outside live announcements. No application warnings/errors appeared in the local production browser checks.
- This is a local production-build verification. Publication continues through the organization's main-branch CI/CD after review/merge; branch previews are disabled by its Vercel configuration.

## Segmented scroll indicator — 28 September

- Follow-up to the full-width footer PR: four equal tracks under the sticky navbar, separated by 3 px gaps. Blue fills over 0–25%, red over 25–50%, yellow over 50–75%, and green over 75–100%; earlier quarters stay filled. Reverse scrolling empties them in reverse order. The indicator remains decorative and does not announce scroll ticks.
- `pnpm test`: **89 tests across 14 files passed**. The two new component tests use real Motion values and transforms to exercise each boundary and midpoint, reverse scrolling, and overscroll clamping. `pnpm check`, `pnpm build`, and `git diff --check` passed.
- The optimized local browser showed all four colors with distinct gaps at the footer, and only a partially filled blue quarter after scrolling back to 20.46%. The measured transform matched the page's scroll fraction. At a 320 CSS-pixel viewport, each track measured 77.75 px, and the page had no horizontal overflow. The final cream Dino, shortened tail, and revised running feet were visually checked in the same local preview.
- This PR is stacked on the footer branch. These checks do not publish production; deployment follows review/merge into organization main.

## Bogor Run v2: ducking, Elang Jawa, sound, and leaderboard — 29 September

- `pnpm test` (two workers): **235 tests across 22 files passed**. The Bogor Run and leaderboard files account for 152 of them: engine 53, sound 35, `convex/bogorRun.test.ts` 13, footer controls 14, runtime 9, projection 13, leaderboard helpers 8, and the dashboard page 7. `pnpm lint` and `pnpm typecheck` passed.
- Engine: identical runs from the same seed and inputs, a clone that resumes identically, and `replayRun` matching the live crash. A source scan fails the test on any math outside the deterministic set. The replay rejects odd lengths, decreasing or out-of-range ticks, bad codes, non-integers, oversized logs, and early crashes. The speed curve starts at 174, rises strictly, and stays below 400. Collision tables cover every obstacle, the three bird heights, and running, ducking, and airborne poses.
- Fairness: a depth-first solver trying none, jump, duck, and stand every four ticks cleared 25 obstacles in a row for 150 seeds from the start and 150 at a speed of at least 390. Every solution from the start replayed cleanly through `replayRun`, and the solver found nothing for deliberately packed angkots. Birds appeared only from 300 points, in all three lanes, and no kind appeared three times in a row. The autopilot survived 90 s for 60 seeds from the start and 60 near top speed; a separate run outside the suite survived 300 seeds of ten minutes each and a full hour.
- Replay cost: a one-hour autopilot log (432,000 ticks, 2,828 inputs, score 137,403) replayed in about 82 ms in Node and about 50 ms inside a mutation on the DEV Convex deployment, well under the 1 s mutation limit.
- DEV Convex deployment: pushed the four new tables and the `bogorRun` functions. Inside a DEV mutation, `crypto.subtle` HMAC-SHA256 reproduced RFC 4231 test case 2 and `bogorRun:issueRun` returned signed tokens. An argument array of 8,193 numbers was rejected, so the client always sends packed input strings, which the tests also cover. Production Convex was not touched.
- Sprites: rendering `dino.svg` and `elang.svg` back, with sharp and in a headless-Chromium canvas as the game draws them, matched the cleaned pixel grids exactly. Frames, the lineup with the obstacles, and the hitbox overlays were reviewed at 8×.
- Sound: measured in headless Chromium, the jump, crash, and milestone sounds together peaked at 0.111, under the 0.12 cap. Tests cover the lazy AudioContext and its `webkitAudioContext` fallback, silence before unlock, while muted, and in a hidden tab, the persisted mute, and cleanup. The runtime tests confirm the demo never plays a sound.
- Browser review in headless Chromium at 1440, 1024, 768, 390, and 320 px: autoplay, running, a mid-height Elang, ducking, pause with the board open, and game over as a guest and after saving, on both tabs. The Google return URL was tidied to `/#join`, and the pending run was submitted. Convex and auth code loaded only after the game scrolled into view. Convex and auth responses were mocked for these captures, and audio was muted.
- `/dashboard/papan-skor` was reviewed at 1440 and 390 px through a temporary preview route with mocked member, staff, pending, error, empty, loading, and far-down boards; the route was deleted afterward. The real route returned 200 and showed the sign-in panel to a guest, with no console errors.

### Manual checklist before release

Not yet done with a real account against the DEV deployment:

- [ ] Guest: play until a crash, choose **Masuk untuk simpan skor**, finish Google sign-in, and confirm the landing returns to the game, shows the same crash, and reports "Tersimpan · peringkat #n minggu ini". Repeat after waiting more than 30 minutes and confirm the expiry notice.
- [ ] Signed in: crash a run and confirm it saves automatically, appears in the in-game top 10 and on `/dashboard/papan-skor`, and a lower score keeps the earlier best.
- [ ] Mute: the speaker button silences the game, stays muted after a reload, and the autoplay demo never makes a sound.
- [ ] Duck with the keyboard: holding ↓ ducks, releasing stands, ↓ in mid-air drops fast, and P while ducking pauses without leaving the Dino crouched on resume.
- [ ] Tap zones on a real phone: tapping the upper half jumps, holding the lower half ducks until release, the zone hint shows once, and a scroll swipe over a stopped game does not restart it.
- [ ] Past 300 points, Elang Jawa appears at all three heights: low must be jumped, middle ducked, and high passes over a grounded Dino.
- [ ] Safari on iOS and macOS: sound starts after the first tap or key press, and still plays after switching away from the tab and back.
- [ ] Staff: hide and restore a player on `/dashboard/papan-skor`, and confirm the landing board updates for a guest.
- [ ] After Monday 00:00 WIB, the "Minggu ini" board starts empty while "Sepanjang masa" keeps its scores.

## Bogor Run review fixes — 29 September

Five reviewers checked Bogor Run v2 for integrity, gameplay, the server, the client, and the UI, and a second pass verified each finding. The user then chose how to handle the ones that needed a decision:

- Accept the bot risk and correct the docs.
- Leave the width-based view scale as it is.
- Keep making the course harder after five minutes, and add a one-hour finish line.
- Moderate with the member-management hierarchy, hide deactivated members, and delete run records after 30 days.
- Fix everything else as the review suggested.

Evidence from this round:

- `pnpm exec vitest run --maxWorkers=2`: **289 tests across 24 files passed**. The Bogor Run, leaderboard and dashboard board files account for 206 of them: engine 61, sound 35, projection 23, footer controls 22, `convex/bogorRun.test.ts` 19, runtime 13, the dashboard page 13, the online client 9, leaderboard helpers 8, and sprite sheets 3. `pnpm typecheck` passed, and `pnpm lint` reported no errors; its 8 warnings are all in untracked `.claude/worktrees` copies. An earlier run of the whole suite, with three workers, timed out once in `convex/appreciations.test.ts` while starting cold; it passed on the rerun and has nothing to do with this change.
- **Early game unchanged.** Before the ramp was written, a fingerprint was recorded from the old engine: every obstacle spawned in the first five minutes for 60 seeds, the generator state at five minutes, and 60 five-minute autopilot runs. The new engine still matches it, and `engine.test.ts` asserts it.
- **Late game is still fair.** The search solver cleared 25 obstacles in a row for 150 seeds at each of three points: the start, 28 minutes in (speed ≈ 390, pressure ≈ 0.69), and the last 100 seconds before the finish line (pressure ≈ 0.84). The two late sets included 1,374 and 1,558 cluster followers. A brute-force search tried every takeoff tick over 12 seeds, from five minutes to the hour:
  - the tightest cluster window was 13 ticks (108 ms);
  - single obstacles and low birds left at least 58 ticks;
  - two consecutive jumps always had at least 25 ticks (208 ms) to spare, so none needed a fast-drop.

  The suite's own sample (16 seeds at each of three points, 1,086 clusters and 1,726 back-to-back pairs) found the same 13-tick floor.
- **Tuning.** These runs used the gameplay review's human-like bot: 0.30 s reaction, 0.15 s more for birds, and ±60 ms timing noise. It was made cluster-aware, so it jumps each cluster once, aimed at its middle.
  - At 1440 px, the median run lasted 21.9 and 21.3 minutes on two sets of 100 seeds (p10 about 13.5, p90 about 36.5). None of the 200 runs reached the hour.
  - At 1024 px the median was 20.9 minutes (60 seeds).
  - A sharper bot (0.25 s reaction, 0.1 s more for birds, ±50 ms) had a median of 38.7 minutes and finished 24 of 100 runs.
  - At 390 px the median was 7.6 minutes, against 11.1 on the old engine, or 10.0 if the bot reacts as soon as it first sees a cluster. That gap comes from the width-based view, which was left as is.
  - The reviewer's bot without the cluster change dies at about 5.9 minutes. It plans a separate jump for each obstacle in a cluster, and its retries jump into the next obstacle, so that number reflects the bot, not the course.
- **Finish line.** A run that reaches 432,000 ticks ends finished with no hit, and a crash on that very tick is still a crash. The demo autopilot played four whole hours to the line.
  - Replaying a finished hour (seed 424242, 3,293 inputs, score 137,403) took a median of 127 ms in Node over nine warm runs.
  - The old engine replayed its own hour in a median of 86 ms. The difference comes from the extra obstacles late in the run.
  - The new engine was not timed inside a Convex mutation; the old one took about 50 ms there.
- **Real runtime to the real `submitRun`.** The integrity review's harness drives the browser runtime on a virtual clock with jittered 60–144 Hz frames and pauses. It sends each payload to `submitRun` in convex-test at the earliest moment the pace check allows.
  - **Before the client fixes, 1,500 fuzzed runs:** all 981 ranked runs were accepted, none differed from the local replay, and all 98 sign-in restores worked. Four one-hour runs reached the finish line and were accepted, but the runtime still refused to restore a finished run after sign-in.
  - **After the client fixes, 300 more runs:** all 207 ranked runs were accepted, none differed, and all 22 restores worked. Three one-hour runs (at 60, 90 and 120 Hz) went through the real runtime to the finish line. Each replayed as finished, was restored after the simulated sign-in round trip, and was saved with 137,403 at rank 1.
  - The harness predates the client's one-second ticket wait, so the runtime tests cover that wait instead.
- **Server.** `convex/bogorRun.test.ts` checks the following:
  - Finish line: a finished hour is accepted only after the full hour's pace and only if its replay finishes, and a second finisher ties at rank 1 behind the first.
  - Hidden list: a hidden player below 100 visible ones stays listed for staff and can be restored.
  - Hierarchy: the full owner/admin/member matrix, with `canHide` and `canRestore` agreeing with `setHidden`. An owner's hide survives an admin's attempts to undo it or to hide the player again. The audit fields are kept.
  - Deactivation: deactivating a member hides them, and reactivating brings them back unless staff hid them too. A restore that cannot work returns `INACTIVE`.
  - Pruning: runs older than 30 days are deleted while newer runs, bests, and counters are kept. The pruned run's token stays `EXPIRED`, and a backlog of 1,205 rows is cleared in batches.
- **DEV deployment:** the final Convex code, including the `by_submitted` index, the new `gamePlayers` fields, and the daily cron, was pushed to the DEV deployment. There, `issueRun` returned a signed token, `pruneRuns` ran, a guest's `submitRun` returned `UNAUTHENTICATED`, and `board` refused a guest. Production Convex was not touched.
- **Screens.** Headless Chromium captured the game with Convex and auth mocked at ten sizes: 1440×900, 1280×577, 1024×768, 768×1024, 390×844, 320×568, 844×390, 740×360, 667×375 and 568×320.
  - The captures cover running, ducking, a crash while ducking, an Elang, a finished hour, pause, game over as a guest and after saving, and both return notices.
  - During play the Dino, the ground line and the game buttons were on screen at every landscape size, and at 932×430 in a separate probe.
  - The board showed all 10 rows at 390×844, 375×667 and 360×740, and 4–9 rows at 320×568 depending on the state, with the scroll shadow as a cue.
  - The reviewers' own probes were rerun and now pass: focus and keys, the ground tap area, the notice card, focus rings, forced colours, and Back from Google.
- **Dashboard page.** The real `/dashboard/papan-skor` route was loaded with mocked member, admin and owner boards at 1440, 390 and 320 px. It had no horizontal overflow, and axe found no violations. Hiding and restoring moved focus to the next row that still has a button and announced the result.
- **Sprites.** A sharp (librsvg) render of the new `dino.svg` matches the Draft A sheet chosen before the review, pixel for pixel, in its first 294 columns. The new duck crash frame differs from duck 1 in 20 pixels, all inside the eye box.
- **Privacy page.** `/privasi` from the dev server contains the new wording on retention, one-word names, moderation, and deactivation.

### Additional manual checks

Not yet done with real accounts against the DEV deployment:

- [ ] Owner and admin: an admin sees "Khusus pemilik" instead of a button on owner and admin rows. An owner's hide cannot be undone by the admin, and the "Disembunyikan" list names who hid each player.
- [ ] Deactivate a member with a score on `/dashboard/anggota`: they disappear from the landing board and show "Nonaktif" in the hidden list, and reactivating brings them back.
- [ ] Landscape phone and a low laptop window: the compact layout fits, the Dino and buttons stay on screen with the browser toolbar shown and hidden, and the two-column board scrolls.
- [ ] Sunday night into Monday: a run started before 00:00 WIB and saved after it says "minggu lalu", and the next run starts on a new ticket.
- [ ] Convex dashboard for DEV: the daily "remove Bogor Run run records after 30 days" cron is listed and its runs succeed.

## /rai easter egg — 29 September

`/rai` is unlinked and marked noindex. It opens on a star; pressing it plays a reveal: the star rises and pixels assemble into a blue glass dino inside a Tier Gemini Rising Star badge redrawn in SVG, over a synthesized fanfare. The badge tilts with the pointer, flips to a back face, and its dino jumps on tap or Space. The page can equip a cosmetic Google Blue dino for Bogor Run. The landing page logs a one-time console hint.

- `pnpm exec vitest run src/components/rai src/lib/bogor-run/skin.test.ts src/lib/bogor-run/sprites.test.ts src/lib/bogor-run/sound.test.ts src/components/bogor-run.test.tsx src/components/bogor-run-runtime.test.tsx` passes. The tests cover:
  - the sealed gate and the reduced-motion reveal, with focus moved to the title and the fanfare played;
  - the animated reveal's stage timing;
  - equipping and removing the skin (`localStorage`, `aria-pressed`, the live announcement);
  - jumps from the dino button and Space, and none from a focused control or a held key;
  - the flip, which hides the turned-away face from assistive technology;
  - axe with no violations (colour contrast is not included);
  - the blue sheet matching the classic sheet pixel for pixel, recoloured;
  - the runtime loading the skin's sheet;
  - the footer poster and runner receiving the stored skin.
- Headless Chromium against the dev server at 1440×900 and 390×844 covered the sealed gate, the reveal mid-flight, the open badge, pointer tilt and the back face, with no page or console errors. The footer game then drew the blue dino after the skin was equipped, and the console hint printed exactly once.
- Not verified: iOS Safari's audio unlock for the fanfare, and touch tilt on a real phone.

## Apresiasi limited to the chapter year — 30 September

An appreciation's announcement date must now fall within the current chapter year, 1 July 2026 to 1 July 2027 (inclusive). `validateAppreciation`, which runs in the form and again in `appreciations.submit`, gives a clear error for dates outside the period. The date picker's `min`/`max` stop at the period and today (WIB), and the field hint and Apresiasi intro name the period.

- `pnpm exec vitest run convex/appreciations.test.ts src/components/appreciation/editor.test.tsx` passes. The tests cover:
  - both ends of the period accepted, and the day before and after rejected with the period message;
  - an in-period future date still rejected as not yet announced;
  - "today" computed in WIB;
  - the server refusing an out-of-period submission, then accepting it once corrected;
  - the picker bounds, the hint, and focus on the date field when it is out of period.
- Test fixtures that used January 2026 now use a date inside the period.

## Dynamic public header — 30 September

The public header now links Tentang kami, Program, and Bogor Run (`#join`). Apresiasi and the external "Gabung member" button are gone from it; the hero and footer keep the membership CTA.

- **Scrollspy:** on the landing, the section being read gets `aria-current="location"` and an underline in the colour of the scroll-progress quarter being filled.
- **CTA:** it reads the session from `/api/auth/get-session` after hydration, cached for a minute and cleared on every sign-out. It shows Dashboard before the check, Masuk for guests, and the pixel initial with "Hai, <first name>" and Dashboard for members. Members also get a one-tap avatar next to the menu on phones.

Evidence:
- `pnpm exec vitest run src/components/header.test.tsx src/lib/nav-viewer.test.ts` passes (7 tests). The tests cover:
  - the links and hrefs on and off the landing;
  - no Apresiasi or Gabung member link;
  - the three CTA states and `aria-current` on dashboard pages;
  - the scrollspy section and accent colour at four scroll positions;
  - name parsing (including "M. Rizky" and bidi control characters);
  - caching and forgetting;
  - axe.
- In headless Chromium against the dev server, clicking each link on the landing marked it current, with red, yellow, then green accents. A mocked member session showed the greeting CTA at 1440 px, and the quick avatar and menu CTA at 390 px. There were no page errors.

## Search and sharing metadata — 2 October

The landing and `/privasi` now have canonical URLs, Open Graph and Twitter card tags with a shared 1200 × 630 image, and a description for `/privasi`. The landing adds `Organization` and `WebSite` JSON-LD. `/robots.txt` and `/sitemap.xml` are new, and `/environment` is `noindex` like the other design-review pages.

Evidence:
- `pnpm check` passes, and `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` prerenders `/robots.txt` and `/sitemap.xml`.
- Against `next start`, the served HTML was read with `curl`:
  - `/` and `/?world=cloud-club` both have the canonical and `og:url` `https://www.gdgocipb.com`, one `<h1>`, and one JSON-LD script that parses;
  - `/privasi` has its own canonical, `og:url`, title, and description;
  - both have `og:image` and `twitter:image` pointing at `/brand/og-image.jpg`, which returns 200 as `image/jpeg`;
  - `/dashboard` and `/environment` return `noindex, nofollow`, and `/onboarding` `noindex, follow`;
  - `/robots.txt` allows `/`, disallows `/api/`, and names the sitemap, which lists the two indexable URLs.
- The landing (`?webgl=off`) and `/privasi` rendered unchanged in the browser pane.
- The share image's background was captured from the real scene: `design/og-image.mjs` drove headless Chrome to `/environment?motion=off` on `next start`, waited for `data-ready="true"` (set only by a rendered WebGL frame, so the static fallback can never be captured), and took a 2400 × 1260 screenshot with the toolbar hidden. The composed JPEG is 118 KB and was reviewed by eye: AHN, the Dino, the birds, and the pond are visible, and the copy sits on the paper wash.
- The landing's title is now "GDGoC IPB University — Komunitas Teknologi Mahasiswa Bogor" (58 characters) and its description opens with "Google Developer Group on Campus IPB University" (157 characters); both were read back from the served HTML, along with the JSON-LD names. The names follow the official chapter page, which is titled "GDG on Campus IPB University - Bogor, Indonesia" and records the chapter's 2018 start as GDSC IPB. No search-volume data was used: the wording covers the chapter's known names and the existing positioning, not measured queries.
- Not checked: the deployed site, Google's Rich Results Test, and real link previews in WhatsApp, Instagram, or X.

## Landing speed — 2 October

The loading screen stays as designed: the landing is still revealed on the scene's first frame. Everything around it was made lighter.

- **Static landing.** The page no longer reads `?world=` on the server, so it is prerendered. `next start` now answers `/` with `x-nextjs-prerender: 1` and `Cache-Control: s-maxage=31536000` instead of `private, no-cache, no-store`. The three alternate worlds are prerendered at `/directions/<id>` (`noindex`), `/directions/hello-campus` is a 404 because that world is the landing, and `/?world=cloud-club` answers 307 to `/directions/cloud-club`.
- **Less JavaScript.** The `motion` package is removed. The hero button's hover lift is CSS, the scroll bar is a scroll listener that writes `scaleX` directly, and Reveal uses IntersectionObserver with the Web Animations API. The landing's initial scripts went from 11 files and 250 KB to 10 files and 198 KB compressed.
- **Earlier 3D download.** The scene's code now starts downloading while the page hydrates, not in an effect afterwards.
- **Fallback image.** The still behind the scene is now a capture of the scene itself, 1792 × 1008, served at the default quality 75. Next's optimizer sends 23 / 46 / 90 KB at 640 / 1080 / 2048 px wide, down from 56 / 121 / 233 KB for the concept illustration at quality 90.

Evidence:
- Timings from headless Chrome against `next start` on this Mac, cache disabled, median of the runs. They compare the two builds on one machine and are not field data.

  | | Before | After |
  | --- | --- | --- |
  | Desktop 1440 × 900, unthrottled (3 runs): loading screen gone | 1.53 s | 1.53 s |
  | Phone 390 × 844, 4× CPU slowdown, 1.6 Mbit/s and 150 ms latency (5 runs): 3D code requested | 2.60 s | 2.18 s |
  | Same: loading screen gone | 5.00 s | 4.59 s |
  | Same: script transferred by then | 368 KB | 317 KB |
  | Same: hero image transferred | 81 KB | 32 KB |

- In headless Chrome at 1440 × 900, with no console or page errors on the landing, `?webgl=off`, or a world preview:
  - the scene reached `data-ready="true"`, and hovering the hero button moved it by `0 -3px`;
  - at 37.5 % scroll the bar read `1, 0.5, 0, 0`, the navigation accent was red with Tentang kami current, and the first Reveal block had run its animation and ended at opacity 1; at the bottom all four segments were full;
  - `?webgl=off` showed `01-hello-campus-3d.webp` with no hero canvas, and side by side it matches the live scene's framing;
  - the gallery's Preview links lead to `/` and the three `/directions/<id>` pages; a preview keeps the landing header (in-page section links and the scroll bar), is `noindex` with no canonical, and carries no JSON-LD.
- `pnpm exec eslint src design next.config.ts` and `pnpm typecheck` pass.
- Tests: with the `@` alias made to work in this checkout (its path contains a space) and on Node 26, 293 of 320 tests pass. The same 27 fail on the previous commit; all of them call `localStorage`, which is undefined under Node 26, and the project pins Node 24. The scroll-progress tests were rewritten for the new implementation, with one added for an already-scrolled page.
- Not checked: the deployed site, PageSpeed Insights or any field data, a physical phone, and the Lenis smooth-scroll path with the new scroll bar beyond the headless run above.

## Phone lookahead in Bogor Run — 9 October

- **Cause.** From `getView`, the distance from the dino's nose to the right edge was 451 world units at 1440 × 640, 317 at 1280 × 577 and 768 × 700, 214 at 390 × 520 and 168 at 320 × 440. A 0.3 s reaction plus half a jump's 0.42 s air time needs 254 units at minute 5 and 283 at the hour, so a 390 px phone fell short from about minute 3, which matches the review bot's 7.6-minute median there.
- **Change.** Play views reach at least 320 units ahead (`MIN_AHEAD`). Now 390 px shows 320 at scale 0.99 (dino 43 px wide), 320 px shows 320 at scale 0.81 (36 px), 1280 × 577 goes from scale 3.05 to 3.02, and 1440 px and wider are unchanged. `view.test.ts` checks the minimum at every tested size and that wide screens keep their old scale.
- **Screens.** Headless Chromium against the dev server, mid-run at 390 × 844 and 320 × 568 at 2× pixel density: the dino, an angkot and a talas stayed crisp and fully in view above the controls.
- Not measured: the review bot's new median at 390 px, since that bot is not in the repository.

## Program URLs and Tech League structured data — 13 October

Tech League moved from `/tech-league` to `/program/tech-league`, the first page under `/program/<slug>` (#86, #87). There is no redirect: no poster or post carried the old URL. The landing card and a new footer link point at the new path, and `indexablePaths` in `src/lib/site.ts` feeds the sitemap. The page adds `Event` and `FAQPage` JSON-LD; its FAQ is rendered and serialised from the same items.

Evidence:
- `pnpm test` (39 files, 413 tests) and `pnpm check` pass; `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs prerenders `/program/tech-league` with a 1-hour revalidate.
- Against `next start`, read with `curl`:
  - `/program/tech-league` returns 200 with canonical and `og:url` `https://www.gdgocipb.com/program/tech-league`, one `<h1>`, and two JSON-LD scripts that parse: an `Event` from 2026-11-02 to 2027-03-27 with a `VirtualLocation` and the chapter as organizer, and a `FAQPage` with the page's three questions;
  - the FAQ markup matches the previous page, including the Instagram link;
  - `/tech-league` and `/program` return 404;
  - `/sitemap.xml` lists `/`, `/program/tech-league`, and `/privasi`;
  - the landing links only to `/program/tech-league`, from its Tech League card and the footer, and its `Organization` and `WebSite` JSON-LD is unchanged.
- Not checked: the deployed site, Google's Rich Results Test, and screenshots (Playwright is not installed in this checkout; the page's markup and classes are unchanged).

## Program hub — 24 October

`/program` lists the three flagships (Catalyst, Tech League, Tech Support) and the regular programs (Study Jam, Google programs, Friday Tech Bulletin), each with who it is for and when it runs (#88). Only Tech League has its own page so far; the rest point to Instagram. The header's "Program" and the footer's "Program kami" open `/program` instead of scrolling the landing, and a "Lihat semua program" link sits under the landing's program cards. On the landing the scrollspy still underlines "Program" while its section is being read. `src/lib/breadcrumb.ts` builds `BreadcrumbList` JSON-LD, which `/program` and `/program/tech-league` carry.

Evidence:
- `pnpm test` (40 files, 416 tests), ESLint, `next typegen` and `tsc --noEmit` pass on Node 24; `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs prerenders `/program` as static.
- Against `next start`, read with `curl`:
  - `/program` returns 200 with title "Program · GDGoC IPB", canonical and `og:url` `https://www.gdgocipb.com/program`, one `<h1>`, six program cards under "Program utama" and "Program rutin", and a `BreadcrumbList` of Beranda › Program;
  - `/program/tech-league` keeps its `Event` and `FAQPage` JSON-LD and adds Beranda › Program › Tech League;
  - the header's Program link is `/program` on every page, with `aria-current="page"` on `/program`; the landing links to `/program` from the header, the program section, and the footer, and "Temukan program yang cocok" still scrolls to `#explore`;
  - `/sitemap.xml` lists `/`, `/program`, `/program/tech-league`, and `/privasi`.
- Headless Chromium screenshots of `/program` at 1440 and 390 px wide: three cards per row on desktop, one column on phones, no horizontal overflow.
- Headless Chromium screenshots at 1440 and 390 px wide: mission cards three across on desktop and stacked on phones, no horizontal overflow.
- Not checked: the deployed site and Google's Rich Results Test.

## Catalyst page — 25 October

`/program/catalyst` explains GDGoC Catalyst 2026/27 to applicants, in the shape of the Tech League page (#89): the Software Development track and its three roles, how the program runs, who can join, the schedule, and a FAQ. The oprec state follows the WIB date (upcoming until 2 November, open through 22 November, closed, then announced from 29 November); "Daftar" appears once `oprecUrl` is set in `src/lib/catalyst.ts` (#90). The landing's Catalyst card and the `/program` hub open the page instead of Instagram. The date labels and the WIB window check moved from `src/lib/tech-league.ts` to `src/lib/schedule.ts`, so both program pages share them.

Evidence:
- `pnpm test` (42 files, 423 tests) and `pnpm check` pass on Node 24; `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs prerenders `/program/catalyst` with a 1-hour revalidate.
- Against `next start`, read with `curl` on 25 October:
  - `/program/catalyst` returns 200 with title "GDGoC Catalyst · GDGoC IPB", canonical and `og:url` `https://www.gdgocipb.com/program/catalyst`, one `<h1>`, and four JSON-LD scripts that parse: a free online `Course` with a `CourseInstance` of nine Sunday sessions from 2026-12-06 to 2027-04-18, an online `Event` over the same dates with the chapter as organizer, a `FAQPage` with the page's six questions, and Beranda › Program › Catalyst;
  - the status reads "Pendaftaran dibuka 2 November 2026 dan ditutup 22 November 2026. Peserta diumumkan 29 November 2026." with no "Daftar" button, since the form URL is not set;
  - the landing's Catalyst card and the `/program` hub card link to `/program/catalyst`; `/program/tech-league` is unchanged;
  - `/sitemap.xml` lists `/`, `/program`, `/program/catalyst`, `/program/tech-league`, and `/privasi`.
- Headless Chromium screenshots at 1440 and 390 px wide: role cards three across on desktop and stacked on phones, no horizontal overflow.
- Not checked: the deployed site, Google's Rich Results Test, and the open and announced states in a browser (covered by `src/lib/catalyst.test.ts`).

## About page — 25 October

`/tentang` answers what GDGoC IPB is (#93): the vision, the three missions, who it is for, and the history from GDSC IPB to Google Developer Groups on Campus, with a link to the official chapter page. The header's "Tentang kami" and the footer's "Tentang komunitas" open it instead of scrolling the landing. It adds `AboutPage` JSON-LD (about the landing's `Organization`, part of its `WebSite`) and a Beranda › Tentang breadcrumb. It links to `/program`; the links to `/tim` and `/bergabung` come with those pages (#94, #95).

Evidence:
- `pnpm test` (43 files, 426 tests), `pnpm check`, and `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs pass on Node 24; `/tentang` prerenders as static.
- Against the dev server through https://gdgoc-ipb.yorhagarden.xyz, read with `curl`: `/tentang` returns 200 with its own canonical, one `<h1>`, `AboutPage` and `BreadcrumbList` JSON-LD that parse; the header links "Tentang kami" to `/tentang` with `aria-current="page"` there; the landing footer links "Tentang komunitas" to `/tentang`; `/sitemap.xml` lists `/tentang`.
- Headless Chromium screenshots at 1440 and 390 px wide: mission cards three across on desktop and stacked on phones, no horizontal overflow.
- Not checked: the deployed site and Google's Rich Results Test. The mission descriptions are drafted from the mission names and the current programs, pending the leadership's wording.

## Join page — 25 October

`/bergabung` tells visitors how to take part (#95): the Google Developer Groups chapter page and the community WhatsApp group to join now, GDGoC Catalyst as the structured path, Tech League to compete, who can join, and a FAQ. The Catalyst and Tech League lines follow the same WIB windows as their pages, so the page is revalidated hourly. No member-intake batch dates are given (#86, decision 2). The join footer's note under "Gabung member", a "Cara bergabung" link in the footer directory, and `/tentang` link to it.

Evidence:
- `pnpm test` (44 files, 428 tests), `pnpm check`, and `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs pass on Node 24; `/bergabung` prerenders with a 1-hour revalidate.
- Through the dev server at https://gdgoc-ipb.yorhagarden.xyz, read with `curl`: `/bergabung` returns 200 with its own canonical, one `<h1>`, a `FAQPage` with the page's five questions and a Beranda › Bergabung breadcrumb; the Catalyst line reads "Pendaftaran dibuka 2–22 November 2026." and the Tech League line "Pendaftaran tim dibuka 2 November 2026 – 8 Februari 2027."; the page links the chapter page, WhatsApp, `/program/catalyst`, `/program/tech-league`, and `/program`; the landing, `/tentang`, and `/program` link to `/bergabung` from the join footer; `/sitemap.xml` lists it.
- Headless Chromium screenshots at 1440 and 390 px wide: two cards per row on desktop and one column on phones, no horizontal overflow. The first pass showed "Gabung member" as dark text on blue, because the card-link rule `.program-grid a` also matched buttons inside a card; it now matches only `li > a`, which is how `/program` uses it.
- Not checked: the deployed site and Google's Rich Results Test.

## Structured data in Google Search — 31 October

After #99–#102 shipped, the public pages' JSON-LD was checked against what Google Search still shows. The README's *Search and sharing* section now says which types Google uses.

Evidence:
- The [Schema Markup Validator](https://validator.schema.org) on the deployed site reports 0 errors and 0 warnings for `/` (`WebSite`, with the `Organization` as its publisher), `/program` (`BreadcrumbList`), `/program/catalyst` (`BreadcrumbList`, `Event`, `Course`, `FAQPage`), `/program/tech-league` (`BreadcrumbList`, `Event`, `FAQPage`), `/tentang` (`BreadcrumbList`, `AboutPage`) and `/bergabung` (`BreadcrumbList`, `FAQPage`).
- Google's [Search Central documentation updates](https://developers.google.com/search/updates): breadcrumbs only on desktop results (22 January 2025); online event properties removed, and events must be bookable by the general public at a physical location (5 June 2025); Course info documentation removed because it is no longer shown (9 September 2025); FAQ rich results no longer shown from 7 May 2026.
- Not checked: Google's Rich Results Test, which needs a browser. By the updates above it can only report the breadcrumbs and the landing's site data.

## Onboarding for SMK students and campuses outside Bogor — 10 November

Member intake 2026/27 is open to SMK students and to students of any campus (#197). The education screen asks *Mahasiswa* or *Siswa SMK* first, then searches 4,174 SMKs and MAKs in West Java, DKI Jakarta and Banten, or 5,940 campuses nationwide, from the ministry's reference pages fetched on 10 November.

Evidence:
- `pnpm check`, `pnpm test` (86 files, 754 tests) and `pnpm build` pass on Node 24, and each commit passes lint, typecheck and tests on its own.
- Headless Chrome at 1280 × 800 and 390 × 844 on a throwaway page that renders the onboarding screens with made-up data and an in-memory save (not committed): "smkn 1 bogor" lists SMKN 1 BOGOR with "Kota Bogor · Tanah Sareal"; "tkj" under Siswa SMK finds Teknik Komputer dan Jaringan; "gadjah" under Mahasiswa finds Universitas Gadjah Mada (Kab. Sleman). On phones the current step's label is cut with an ellipsis ("Sekolah/kam…") so it does not run into the next step's number.
- Not checked: a real sign-in against Convex, the deployed site, and how quickly the lists load on a slow phone connection (42 KB and 65 KB gzipped).

## Tech Support on the last onboarding screen — 10 November

New members see Tech Support before they finish onboarding (#198): a fifth screen with the help kinds and the 3-working-day reply, and *Ya, ajukan setelah ini* or *Nanti saja*. *Ya* finishes onboarding and opens `/dashboard/tech-support?ajukan=1` with the request form focused.

Evidence:
- `pnpm check`, `pnpm test` (86 files, 758 tests) and `pnpm build` pass on Node 24, and each commit passes lint, typecheck and tests on its own. Tests cover the new screen's semantics with axe, finishing with and without *Ya*, the server finishing only on screen 6, `techSupport.mine` refusing a member until then, and the form focusing "Nama kompetisi" only with `?ajukan=1`.
- Headless Chrome at 1280 × 800 and 390 × 844 on the same throwaway page: the offer screen shows all eight help kinds with *Nanti saja* chosen; choosing *Ya* changes the button to "Selesai, ajukan Tech Support"; the GDG screen now says "Pilih Lanjut ke langkah terakhir." With five steps the desktop label "Sekolah/kam…" and the phone label "Jadi me…" are cut with an ellipsis.
- Not checked: the redirect into the real dashboard after a Convex sign-in, and the deployed site.

## Twibbon maker — 10 November

`/twibbon` makes the member intake twibbon in the browser (#203): a photo under the 2026/27 frame, the second slide, and a caption to copy. The guidebook's twibbon QR points here.

Evidence:
- `pnpm check`, `pnpm test` (88 files, 766 tests) and `pnpm build` pass on Node 24. Tests cover the cover-fit and clamping maths, refusing a GIF, keyboard moves and zoom, the 1080 × 1440 JPEG download, the caption with friends' tags, copying and a refused clipboard, and axe.
- `next start` and headless Chrome at 1280 × 800 and 390 × 844, with a made-up landscape picture (no person): the photo shows only through the frame's window (alpha 0 there, 1 elsewhere), dragging and zooming move it, "Unduh twibbon" saves `gdgoc-ipb-member-2026-27-twibbon.jpg` at 1080 × 1440 and "Unduh slide 2" the second slide. No horizontal scroll on the phone. The only failed request is `/api/auth/get-session`, as on every page without a local auth backend.
- Not checked: Instagram's own upload of the two slides, and iOS Safari, which opens a download in a new tab instead of saving it.

## Catalyst schedule on hold — 10 November

The GDGoC Catalyst 2026/27 dates are tentative, so no Catalyst date appears on the site while `catalyst.scheduleOnHold` in `src/lib/catalyst.ts` is true (#210). `/program/catalyst` says "Jadwal GDGoC Catalyst 2026/27 masih disusun. Tanggal pendaftaran dan sesi diumumkan di Instagram @gdgoc.ipb dan di halaman ini." with its Instagram link, hides the Jadwal section, answers the FAQ without dates (online Sunday sessions, at least 70% attended), and carries a `Course` without dates and no `Event`. `/bergabung` and `/program` read "Jadwal 2026/27 menyusul. Pantau Instagram @gdgoc.ipb." The landing's "Setahun bersama" timeline draws only Tech League, and the Catalyst card says "Lihat Catalyst". The planned dates stay in the module; turning the switch off brings them all back.

Evidence:
- `pnpm check`, `pnpm test` (89 files, 778 tests) and `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs pass on Node 24, and each commit passes lint, typecheck and tests on its own. New page tests render `/program/catalyst`, `/bergabung` and `/program` in jsdom and find no Catalyst date in their HTML or JSON-LD; the landing tests do the same for "Setahun bersama"; `src/lib/catalyst.test.ts` covers both states of the switch (the dated description, `CourseInstance` and `Event` when it is off).
- Against `next start`, read with `curl`: `/`, `/program`, `/bergabung`, `/program/catalyst`, `/tentang` and `/sitemap.xml` contain none of 2026-11-02, 2026-11-22, 2026-11-29, 2026-12-06, 2027-04-18, 2027-05-02, "2 November 2026", "29 November", "6 Desember 2026", "18 April 2027", "2 Mei 2027" or "Pendaftaran (oprec)"; `/program/catalyst` has a `Course` without a `CourseInstance`, and no `Event`.
- Chromium at 1440 × 900 and 390 × 844: the one-track ruler runs from December 2026 to February 2027, the Tech League list sits in the left column on desktop and full width on phones, and there is no horizontal scroll.
- Not checked: the deployed site, and the pages with the switch off in a browser.

## Member intake popup and header links — 10 November

While member intake 2026/27 is open, 10–30 November 2026 WIB (#211), the landing opens a popup with who can join, the dates, the three steps, and links to register, make the twibbon and read the guidebook. A browser sees it once. The main header now links Bergabung and Twibbon.

Evidence:
- `pnpm check`, `pnpm test` (91 files, 793 tests) and `pnpm build` pass on Node 24, and each commit passes lint, typecheck and tests on its own. Tests cover:
  - the window at 23:59:59 WIB on 9 November, 00:00 on 10 November, 23:59:59 on 30 November and 00:00 on 1 December;
  - the popup's text, steps and links, focus moving in and back, the page behind inert, and axe;
  - closing with Tutup, Escape or Daftar member, each remembered in localStorage, and once per page load when storage throws;
  - waiting for the loading screen;
  - the header's two links, `aria-current` on their pages, neither on the Tech League header, and the phone menu closing on Escape and on a link.
- `next start` with placeholder Convex URLs and headless Chrome, on a system clock of 10 November 2026 with a mocked guest session: `/` still answers `x-nextjs-prerender: 1` and its HTML has no popup. The popup opens only after the loading screen has closed, with its stylesheet already applied when it is inserted. At 1280 × 800 it is 600 px wide and at 390 × 844 it fits the screen; neither needs scrolling and there is no horizontal scroll. With reduced motion it does not animate. Escape closed it, and after a reload it did not open again. It also opens with `?webgl=off`, and not on `/twibbon`. React-aria and the popup's CSS are not among the landing's initial files (still 10 scripts); they load when it opens.
- The header in headless Chrome against `next dev` on `/privasi`, as a guest and as a mocked member with a 14-letter first name: at 1024, 1050, 1051, 1100, 1180, 1181, 1280 and 1440 px no label wraps and nothing scrolls sideways, with at least 25 px between the logo and the links. Before the CSS change the member's greeting pushed "Tentang kami" and "Bogor Run" onto two lines at 961 and 990 px and at 1051–1100 px. At 1000 and 1023 px the menu shows instead; at 390 px it lists all five links.
- Not checked: the deployed site, a real sign-in, a physical phone, and screen readers.

## Saving the twibbon on phones — 11 November

A member reported that "Unduh twibbon" did nothing (#219): in-app browsers such as Instagram's drop a `blob:` download without an error. On a touch device both images now go to the share sheet when it takes files, a closed sheet is not an error, and anything else falls back to the download. Whatever was saved shows below the buttons to long-press (or right-click on a desktop), and in-app browsers get a note to open the page in Chrome or Safari.

Evidence:
- `pnpm check`, `pnpm test` (91 files, 804 tests) and `pnpm build` pass on Node 24. Tests cover the in-app and phone user agents, sharing instead of downloading, a cancelled share, a refused share and a file the browser cannot share both falling back to the download, the desktop keeping the download, the shown twibbon's URL revoked when the photo moves or changes, sharing slide 2, and the in-app note.
- `next start` and Playwright's Chromium, with a made-up landscape picture (no person). At 1280 × 900: both downloads arrive with their file names, both images and the right-click hint show, no note. At 390 × 844 as Instagram on an iPhone (touch, no Web Share in Chromium on Linux): the note sits above the maker, the twibbon and slide 2 fall back to downloads and show with the long-press hint, no horizontal scroll. As Safari on an iPhone with a stand-in `navigator.share`: the twibbon (`image/jpeg`) and slide 2 reach the share sheet, nothing downloads, and a cancel leaves no error.
- Not checked: a physical phone, the real share sheets of iOS and Android, and long-press saving inside Instagram, Facebook, TikTok and LINE.

## Bogor Run: REKOR from runs that ended — 11 November

A member's REKOR read 15133 while the leaderboard had their best at 605 (#223). Pausing wrote the running score to REKOR, but only a run that crashes or finishes is sent, so a paused run lost to a reload, a discarded background tab or "Kembali ke komunitas" left REKOR above anything saved. REKOR now rises only in `finish()` and `restore()`. Part 1 of 2; part 2 keeps the paused run through a reload.

Evidence:
- `pnpm check` and `pnpm test` pass on Node 24 for each commit. The test that pauses a ranked run at 300 and leaves it went in first as `it.fails` (REKOR became 300), and the fix turns it into a plain test.
- Staging before the change (guest, Playwright's Chromium at 1280 × 900): a run paused at 35, then a reload; the next run showed SKOR 009, REKOR 035, with no `submitRun` in the browser or in the Convex dev deployment's logs.
- `next dev` against a local anonymous Convex backend after the change, same steps: paused at SKOR 035 with REKOR 000, and the next run after the reload showed SKOR 009, REKOR 000, with nothing in `localStorage`.
- Not checked: production.

## Bogor Run: a paused run survives a reload — 11 November

Part 2 of #223. A paused run was lost to a reload or to a phone discarding the background tab. The runner now keeps it in the tab's `sessionStorage` (seed, token, input log, tick) on pause and on `pagehide`, and when the game mounts again, `resumeRun` rebuilds it at that tick and shows it paused with "Lanjut main", still on its ticket. The kept copy goes when the run resumes, ends or is left, or a new one starts, and is ignored after 12 hours.

Evidence:
- `pnpm check` and `pnpm test` (818 tests) pass on Node 24 for each commit, and `pnpm build` passes. Tests cover `resumeRun` matching a live run at the paused tick and 3000 ticks later, a run paused by `pagehide`, rebuilt by a new runner and finished on its original ticket with a log that replays to its score, and a kept run that is too old or does not replay being dropped.
- `next build` and `next start` against a local anonymous Convex backend with an email test account (temporary, uncommitted), Playwright's Chromium as a touch phone at 390 × 844: signed in, tap to start, tap jump, tap pause at SKOR 033 (kept: tick 225, one input, ticket), reload, the run back paused with "Lanjut main", tap it, crash at 56, "Tersimpan · peringkat #1 minggu ini". The backend's log shows `M(bogorRun:submitRun)` for that run.
- Not checked: a phone discarding a real background tab, and production.

## Tech League timeline of 11 November — 11 November

Program & Development moved the Tech League before Ramadan (#222): registration runs 7 December 2026 – 6 January 2027, the online final is on 17 January and the offline awarding on 30 January 2027. `src/lib/tech-league.ts` now holds the full timeline for the league page and a separate five-step `milestones` list for the landing's "Setahun bersama", whose registration step ends on 4 January as Program & Development wrote it. `/program`, `/bergabung`, the league FAQ and the `Event` JSON-LD (7 December 2026 – 30 January 2027, still a `VirtualLocation`) read from the same module.

Evidence:
- `pnpm check`, `pnpm test` (92 files, 814 tests) and `pnpm build` with `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com` and placeholder Convex URLs pass on Node 24, and each commit passes lint, typecheck and tests on its own. Tests cover the registration window at 23:59:59 WIB on 6 December, 00:00 on 7 December, 23:59:59 on 6 January and 00:00 on 7 January; the full timeline's items, notes and date order within each phase; the five landing steps in order; the `Event` dates; the league page listing every item under its phase with its note; and `/league`, `/program` and `/bergabung` carrying no 1 December or February date in their HTML or JSON-LD.
- Against `next start`, read with `curl`: `/`, `/league`, `/program/tech-league`, `/program` and `/bergabung` contain none of "1 Desember", 2026-12-01, "Februari" or 2027-02-; the league's `Event` runs 2026-12-07 to 2027-01-30 and its FAQ says registration opens 7 Desember 2026.
- Chromium at 1440 × 900 and 390 × 844, on 11 November: the landing's ruler runs from December 2026 to January 2027 with five steps (the selection drops to a second row under the submission day), Catalyst's track stays hidden, the list sits in the left column on desktop and full width on phones; the league page shows four phases, fourteen items and five notes. No horizontal scroll at either width.
- Not checked: the deployed site, and the landing with Catalyst's schedule switched back on in a browser (covered by the landing tests).

## Bogor Run tickets after the sign-in token expires — 11 November

A member's 19027 run played unranked with "tiket skornya belum sampai" (#226). The game's Convex client carried the player's token on every call, ticket requests included. The token expires after 15 minutes and is only renewed on a save or a board load, and Convex refuses a call that sends it expired, so after a quarter hour without either, ticket renewals failed and the next run started without a ticket. Tickets now come from a second client that never carries the token.

Evidence:
- `pnpm check` and `pnpm test` pass on Node 24 (three axe tests time out at 5 s under the full run's load and pass alone). The new test in `online.test.ts` signs in, expires the token and checks that renewals still bring a fresh ticket after 20 minutes; it fails before the fix.
- A local anonymous Convex backend with the token lifetime cut to 30 s, an email test account (both temporary, uncommitted), `next dev` and Playwright's Chromium. Before the fix, once the token had expired and the page clock was moved 10 minutes ahead, `issueRun` returned HTTP 401 "Token expired" and the next run ended with the "tiket" message. After it, `issueRun` went out without the token, returned 200, and the next run was saved.
- Not checked: production, where the token lasts the full 15 minutes.

## Members edit their profile, and admins correct it — 11 November

Members change their name, campus or school, study program and Instagram from "Ubah profil" on `/dashboard/profil`, staff see when an Instagram username changed, and admins correct a member's answers from the member page, logged by field (#235).

Evidence:
- `pnpm check` and `pnpm test` (94 files, 850 tests) pass on Node 24 at the top of the stack, and each commit passes lint, typecheck and tests on its own.
- `pnpm build` and `next start` against a local anonymous Convex backend, with made-up accounts signed up by email and password through a temporary, uncommitted auth patch (Google cannot return to a local address), and profiles seeded by a temporary internal mutation; both removed afterwards. Chromium at 390 × 844 and 1440 × 900: a member saved a new name and Instagram username (the campus list searched "pakuan", a school search found SMKN 1 BOGOR, and switching back to Mahasiswa brought the saved campus back), and saw the field errors for an empty name and "rania..putri"; an admin saw "Instagram diubah 11 Nov" on the members table and the member page (11 Nov 2026, 22.29 WIB on hover), corrected the campus from the list at 1440 and the study program at 390, and was offered no correction on the owner's page; the owner's access log showed both corrections by field, the owner was offered a correction on the admin's page, the downloaded CSV had the "Instagram diubah (WIB)" column, and the member's own form showed the corrected answers.
- Not checked: Google sign-in, the deployed site, and a real phone.

## Flag tasks, first blood and the Challenge board — 11 November

Staff create flag tasks in Kelola tugas; members submit the flag and get points that drop with each solve, locked at solve time; wrong flags are counted and rate-limited; Papan skor gets a Challenge board (#240).

Evidence:
- `pnpm check` and `pnpm test` (97 files, 881 tests) pass on Node 24 at the top of the stack, and every branch in the stack passes them at its tip.
- `pnpm build` and `next start` against a local anonymous Convex backend, with made-up accounts signed up by email and password through a temporary, uncommitted auth patch (Google cannot return to a local address), and profiles seeded by a temporary internal mutation; both removed afterwards. Chromium at 390 × 844 and 1440 × 900: the owner created "Join Discord" (max 100, min 20, decrement 10) with the live preview "Solver ke-1: 100, ke-2: 90, ke-5: 60, minimum 20 mulai solver ke-9." after the form refused a minimum of 150 and trimmed the flag; the first member solved it with spaces around the flag and got 100 and first blood; the second member sent a lower-case flag and four other wrong ones ("Sisa 4 … 1 percobaan", then "Tunggu sebentar"), the button stayed locked across a reload with the next try's time, and opened about a minute later; the third member got 90 while it was locked, and the second then got 80. On a second task (10, 10, 0) a member out of tries forced the button open and the server still answered "Terlalu banyak flag yang belum tepat". The Challenge board ranked 100, 90 and 90 with the earlier 90 first, the staff page listed the three solves with 5 wrong flags from 1 member, and the Bogor Run tab was unchanged under the new switch.
- Not checked: Google sign-in, the deployed site, a real phone, and two members solving within the same instant against a real deployment (convex-test serializes mutations as Convex does; the concurrency test runs there).

## Tech Support contact: WhatsApp and Discord — 12 November

A Tech Support request asks for a WhatsApp number (required) and a Discord username (optional), prefilled from the member's last request, and handlers open a chat from the queue (#251).

Evidence:
- `pnpm check` and `pnpm test` (98 files, 890 tests) pass on Node 24, and each commit passes lint, typecheck and tests on its own.
- `pnpm build` and `next start` against a local anonymous Convex backend, with made-up accounts signed up by email and password through a temporary, uncommitted auth patch (Google cannot return to a local address), and profiles and one request from before #251 seeded by a temporary internal mutation; both removed afterwards. Chromium at 390 × 844: the form refused "0251 862 1234" with "Tulis nomor HP Indonesia, misalnya 0812 3456 7890.", took "0812-0000-1234" and "@Rania.Dev", kept both after sending, and prefilled "+62 812-0000-1234" and "rania.dev" after a reload. At 1440 × 900 the owner's queue linked the number to `https://wa.me/6281200001234` in a new tab with "Discord: rania.dev" under it, showed "—" for the older request, and the Kelola dialog showed both, and "—" twice for the older one.
- Not checked: Google sign-in, the deployed site, a real phone, opening the `wa.me` link in WhatsApp, and a page loaded before the change sending a request to the new backend (covered by `convex/techSupport.test.ts`).

## Tech League team registration follows the window — 29 November

Members could form and join Tech League teams before registration opens on 7 December 2026 (#455). `league.create` and `league.join` now refuse outside `techLeague.registration` with `CLOSED`, and Daftar shows when team registration opens, or that it has closed, instead of the forms. `LEAGUE_TEAMS_OPEN=true` opens team forming early on staging's development deployment.

Evidence:
- `pnpm check` and `pnpm test` (144 files, 1355 tests) pass on Node 24, and each commit passes lint, typecheck and tests on its own. `convex/league.test.ts` runs on a fixed clock: both refusals on either side of the window's edges, joining at 00:00 WIB on 7 December, leaving, renaming, hand-over, removing a member, a new invite code and changing the track after it closes, and `LEAGUE_TEAMS_OPEN` opening it only for `true`. `windowState` now keeps a window open to the last millisecond of its final day.
- `next dev` against a local anonymous Convex backend, with made-up accounts signed up by email and password through a temporary, uncommitted auth patch and onboarded profiles imported with `convex import`; both removed afterwards. Chromium at 390 × 844 and 1440 × 900 on 29 November: a member with no team saw "Bentuk timmu mulai 7 Desember 2026, pukul 00.00 WIB." and no create form or code box; with `LEAGUE_TEAMS_OPEN=true` set on the backend the forms came back and a team formed; with it removed, an invite link showed "Undangan ini bisa dibuka mulai 7 Desember 2026." without a `league:invite` query on the socket, and the captain still saw and managed the team. With the browser's clock at 7 January 2027 the page said "Kamu belum punya tim musim ini." under "Pendaftaran tim Tech League sudah ditutup pada 6 Januari 2027."; with it running from 23:59:30 on 6 December, the forms appeared within a minute of midnight without a reload.
- `convex run --identity` as an onboarded member on that backend: `league:join` and `league:create` threw `CLOSED` "Pendaftaran tim Tech League dibuka 7 Desember 2026.", `league:join` went through with `LEAGUE_TEAMS_OPEN=true` (`league:mine` returned `openEarly: true`), and `league:leave` went through after it was removed.
- Not checked: Google sign-in and onboarding through Google (unchanged), a real phone, and the page at 00:00 WIB on 7 December on the deployed site.

## Evidence boundaries

The scene is an original geometric illustration guided by the selected generated image and the supplied building photographs. It is not a measured digital twin or a pixel-identical rendering of the generated artwork.

Responsive testing used browser viewport emulation, not physical phones; Bogor Run's short and landscape layouts, which depend on `100svh` and the mobile toolbar, were never tried on a real device. Bogor Run's sounds were measured but not yet listened to, and its sign-in, submission, and moderation flows have been exercised only against convex-test and mocked browser responses; the checklists above cover the real round trips. Its late-game tuning comes from simulated players, not people, and no one has played a real hour to the finish line; that path is covered by the engine tests and the runtime harness. Restoring the page from the back/forward cache after Google cannot be triggered headless, so it is covered only by a component test. Browser reduced motion and the forced fallback were tested; actual GPU context-loss recovery is implemented but was not fault-injected. The public deployment and private GitHub remote are verified above. Membership registration still links to the official GDG chapter. The Apresiasi backend and OAuth checks are documented separately above; no Instagram publication was performed.
