# Art direction and source evidence

## Primary source

[GDGoC 26/27 Figma design system](https://www.figma.com/design/YiFizWhGfLSUAlP5o64uVk/GDGOC-26-27?node-id=2-87148), inspected 22 September 2026 via Figma MCP without editing the design.

- Design-system page: `2:87148`.
- Typeface section: `23:26016`.
- Color section: `23:26023`.
- Existing AHN pixel illustration: `686:8998`.
- Pixel GDG IPB logo group: `297:9359` (inside `297:9358`).
- Confirmed fonts: Poppins, Space Grotesk, JetBrains Mono, Pixelify Sans, Minecraft, EAS VHS, Upheaval TT (BRK), VCR OSD Mono. The web uses the four openly distributed Fontsource families, and VCR OSD Mono for titling (the member card since #135, the landing since #311); the other display fonts remain references.
- Confirmed Google accents: green `#34A853`, red `#EA4335`, yellow `#FBBC05`, blue `#4285F4`; dark ink appears as `#172D43` / `#243645` in the source. The website uses a darker blue for white text contrast.

Reference screenshots and the two user-supplied AHN photos live in `design/references/`. They are not exposed from the website's public directory.

## Four directions

| Direction | Subject and atmosphere | Current implementation |
| --- | --- | --- |
| Hello, Campus! | Recognizable IPB campus, AHN, Chrome Dino, tropical voxel garden | Selected, revised from photographs, reconstructed in live Three.js |
| Dino Playground | Grass terraces, code blocks, playful giant Dino | Generated artwork only |
| Cloud Club | Retro terminal workshop on cubic clouds | Generated artwork only |
| After Hours | Warm nighttime developer clubhouse | Generated artwork only |

The artwork is in `design/environments/`. The `/directions` gallery and its landing previews were removed in October 2026 (#29) and redirect to the landing. Original prompts are in `design/prompts.json`. The selected-direction correction prompt is in `design/ahn-revision-prompt.txt`. Originals are preserved alongside the revised asset.

## Architectural correction

The first generated building was a generic rectangular campus block with an invented portico. The user's two photos replace that interpretation. AHN is distinguished by the terraced mass widening toward ground, long white canopy bands, continuous windows, the large red pyramidal roof, triangular dormer peaks, and a projecting brown chevron-shaped core. The central pointed window belongs on a facet, not on the core ridge. Emblems are treated as stylized marks, not clock faces.

The real-time model is authored planar geometry with vertex colors and a nearest-filtered toon-lighting ramp. A warm directional sun from the right and a cool hemisphere fill give the architecture flat light bands and real cast shadows. Pixel shapes are strongest in the Dino, foliage, clouds, and objects; AHN retains recognizable architectural planes.

## Perspective, foliage, and atmosphere revision

The corrected camera is lower and offset to the right. AHN is rotated slightly to expose its right facade and the chevron core; its vertical silhouette and the foreground Dino scale were adjusted against the selected illustration. Desktop copy sits in the open sky to the left of the roof.

Leaf crowns and palm fronds are now voxel unions. Shared internal faces and duplicate cells are removed, so coplanar leaf surfaces no longer compete in the depth buffer. Opaque antialiased contours use a small surface depth offset. Leaf canopies and Dino retain directional cel colors and cast shadows but omit self-shadow sampling to avoid tiny unstable shadow seams.

Three separate stepped terrain ridges replace the old low row of blocks. Each has a different silhouette and blue-green palette; distance haze separates the layers, and height-dependent fog becomes denser toward the valleys. The mist is shaded on opaque terrain, without overlapping transparent planes.

A continuous terrain foundation extends beneath the courtyard and meadow. Its bounds cover the visible ground at the camera's parallax extremes, closing the previously exposed white corner beside the left tree.

The western edge now has two additional layers of trees and low understory. Paving uses warm, narrow joints between tiles without a separate ink grid. The pointed window projects above the emblem on the central core; its offset accounts for the upper facade's setback from the lower facet.

Near hedges, tropical leaves, and small flowers frame the lower corners. They are real geometry on a separate camera layer, blurred through two half-resolution passes and alpha-composited over the sharp scene. Their placement adapts to the camera frustum on resize, retaining the framing on mobile. Greeting controls, the manual motion switch, and the Bogor/curiosity caption have been removed from the environment.

## Reference projects

Inspected `/Users/ACERNITRO/Projects/aksesin-web` and `/Users/ACERNITRO/Projects/deliverologi`. Useful principles: large quiet hero-copy space, a world that extends beyond the frame, deliberate toon contours, small purposeful motion, a static fallback, and rendering lifecycle controls. Their product subjects, copy, bridges, and orbit composition were not reused.

## Community profile refinement — 23 September

The left backdrop is now an authored Gunung Salak silhouette, with broad shoulders, an uneven double summit, two low foothill layers, and mist at the base. The [Salak photograph by Diangunawan](https://commons.wikimedia.org/wiki/File:Mount_Salak,_Bogor,_Indonesia.jpg) was inspected as a shape reference; no photographic asset is embedded in the site. Placement is composed for the illustration, not a geographic line-of-sight claim.

Desktop hero text keeps its previous 11% left margin and maximum 740px block width. Only text alignment changes. The headline is capped at 72px and two lines; body copy is 16px on desktop and 14px on mobile. Clouds sit outside the copy area, and the near left canopy is pulled back to keep the text legible. The sticky header uses the existing CSS scroll padding; Lenis no longer adds a second offset.

The copy treats the site as a community profile. It names coding, UI/UX, AI, Study Jam, and the actual programs instead of generic motivational headlines. Local source material: `gdgoc-second-brain/02-divisi/aturan-copywriting.md`, `04-program/gdgoc-catalyst.md`, `04-program/tech-league.md`, and the current lead-authored scope recorded in `04-program/konten-open-knowledge-tech-support.md`. Catalyst roles and capstone, Tech League's three categories, and Tech Support's matching language follow those records. Program CTAs offer information without claiming registration is open.

The primary action is “Gabung member.” It opens the site's own sign-in at `/dashboard`: visitors sign in with Google, and first-timers go on to onboarding (#176). Until then it opened the external chapter page. Membership does not imply automatic admission to a program or core team.

The closing invitation and footer share the same warm paper background as the landing. A small pixel garden, blue membership button, chapter identity, and navigation form one continuous composition. The dark footer variation was discarded at the user's direction. Internal art-direction review links are omitted from the public profile footer.

## Landing journey (Perjalanan member) — November 2026

Between the hero and the footer the landing is one scroll journey (#165), direction A of three Figma directions. A pixel road winds down the page through five chapters; each chapter draws road along its top edge and down one side, and the sides alternate, so the pieces join. The keyword strip is the start line, a checkered finish line hands off to the footer, and each chapter has a numbered badge on the road. On phones the road is one lane down the left edge. The hero, the dino panel (`DinoPlayground`) and the footer are unchanged, apart from the hero's eyebrow label, which was removed.

1. **Kenalan** (`#community`): the vision from `about.ts` beside the dino panel.
2. **Tiga misi** (`#misi`): scrollytelling. On a wide screen with motion on the missions scroll beside a sticky panel; an IntersectionObserver band across the middle of the screen picks the active step, and the panel swaps scenes with a stepped 4 × 4 dither mask while the mission's icon and colour step into its frame. Otherwise each mission shows its scene inline. The layout switch is CSS (a width query under `[data-motion="on"]`, which is set before the first paint), so nothing shifts when the page hydrates.
3. **Pilih jalurmu** (`#explore`): the programs as level-select cards. On wide screens with motion on, three bands over the cards cross the middle of the screen in turn, and the card in the middle lifts and tilts with a "Pilih" slab as its cursor.
4. **Setahun bersama** (`#setahun`): Catalyst and Tech League on one ruler drawn to scale, rendered from `catalyst.ts` and `tech-league.ts`: each Catalyst item, and Tech League's five steps from `techLeague.milestones` (its page lists the full timeline, #222), with overlapping steps stacked in rows. While Catalyst's schedule is on hold (#210), only Tech League is drawn and the lead says the Catalyst schedule follows on Instagram. Today and each milestone's status (done, current, upcoming, in WIB) are read on the client after hydration, so the page stays prerendered.
5. **Dari IPB untuk Bogor** (`#bogor`): seven landmarks on one ground line, then the "Siap mulai perjalananmu?" band.

The pixel angkot drives along the road with the reader's eye line (55% down the viewport), updated in `requestAnimationFrame` from native scroll, which Lenis drives too. It is `aria-hidden`, passes under the badges, stays at the start with motion off, and is hidden on phones. The pure parts (step activation, timeline status and scale, the angkot's road position) are in `src/lib/journey.ts`; the only client code is `Journey` and `YearTimeline`. Scenes and places are the Figma pixel art in `public/landing/` (svgo, `shape-rendering="crispEdges"`), with the member pass's art reused from `public/cards/`.

## Landing motion: the page plays like a tape — November 2026

Epic #310, from a 26-second animatic Aldio approved on 16 November 2026 (on the `docs/pr-evidence` branch under `issue-310/animatic/`). VCR OSD Mono is the type of a video recorder's on-screen display, so the landing borrows that look.

| Part | What happens with motion on | Where |
| --- | --- | --- |
| Loading screen | The first frame holds the corner clusters, the pixel dino and the label. If the scene is still loading 600 ms after hydration, 54 pixels leave cells of their own colour in the clusters and form the `< >` mark, the status and "GDGOC" decode, IPB stamps onto a blue slab and four blocks fill. Release waits for the mark (1.3 s), then the screen clears in blocks over 640 ms. A scene that was ready in time skips the intro and clears in 380 ms. | `scene-preloader.tsx` |
| Hero | The copy waits behind the loading screen, then the two slabs stamp 300 ms apart while their text decodes, the description rises and the button stamps. The member intake popup waits 1.5 s for it. | `hero.tsx` |
| Chapters | The badge pops, the first line decodes, the accent slab stamps. Art appears as a pixel mosaic (the dino panel, the mission scenes, the calendar), the level cards stamp in one after another, and the skyline rises from the ground. | `journey/`, `src/lib/entrance.ts` |
| Change of chapter | A tracking wobble: three faint bars flick across the screen in three steps and the titles shift by 3 px at most, for 260 ms. Never on arrival, never twice within 900 ms, not on phones. | `journey/journey.tsx` |
| On-screen display | Along the bottom: PLAY, FF or REW while the page scrolls faster than 2.4 px/ms, STOP at the end; the chapter's number and name from its own badge; one square per chapter; a tape counter from the scroll position. Hidden while Bogor Run is played. | `osd-bar.tsx`, `src/lib/osd.ts` |
| Finale | "Jadi bagian dari" decodes above letter tiles that drop in to spell GDGOC IPB, and clusters slide back into the join section's top corners. | `join-footer.tsx` |

**Titling.** `SlabTitle` sets a two-line title in capitals: the accent line white on a slab in one Google colour (yellow carries ink), with a white border, a hard ink shadow and a tilt of about 1.5°; the other line in ink. The hero has two slabs, blue and red. The chapters take blue, red, yellow, green and blue, shared with their number badge. Sizes are set from the font's width (0.6 em a character) so the longest line fits its column at every width; chapter titles wrap inside their slab on phones.

**Rules the effects keep.**
- **Content first.** A title is always its real text in the DOM. Decode keeps that text in place, makes it transparent, and draws frames on an `aria-hidden` layer over it, so nothing shifts and assistive tech reads the title, not the scramble. The finale's tiles draw their letters from an attribute; the heading's text sits beside them, visually hidden.
- **Armed, not assumed.** An entrance (`data-enter`) only waits if motion is on and the element was below the fold when the page hydrated. Otherwise it is simply there.
- **Off the main thread where it matters.** The loading screen's pixels, the stamps and the dissolves are CSS animations on transforms and visibility, so they keep moving while the 3D scene loads.
- **Phones** get the stamps and decodes, a 6 × 5 mosaic in place of 10 × 8, a shorter on-screen display, and no wobble.
- **Motion off** (the visitor's switch, the system setting, or `?motion=off`): no smooth scrolling, stamps, decodes, mosaics, wobble or dissolve; a still hero and a parked angkot; the on-screen display reads PAUSE and its counter only moves with the chapter.

**Where it departs from the animatic.** Chapter 01 keeps the 3D dino panel and the loading screen keeps its pixel dino (decisions D2 and D3). The intro is skipped when the scene is already ready. The wobble shifts only the titles, by 3 px, where the animatic shakes the page by up to 7 px. The finale has clusters in the top two corners only, because the bottom of that section is Bogor Run's ground and controls, and its tiles rest after landing where the animatic's keep bobbing.

## Motion and rendering

The loading screen uses a small pixel Dino, four Google-color loading blocks, and the same warm paper and fonts as the site; its intro and dissolve are described above. It waits for the actual first rendered frame, including the foreground pass. It has no simulated percentage, and no minimum delay unless its intro has started. A native modal dialog contains keyboard focus during initialization; scroll and focus are restored on exit. Failed WebGL falls back to the reference image, with a 12-second escape for a stalled import/GPU. The first frame renders even when the hero is initially offscreen because the page was opened at a section anchor.

- Desktop Lenis scrolling only on a fine pointer, with native touch scrolling.
- A CSS hover lift and a section reveal (IntersectionObserver with the Web Animations API); content is visible in SSR and when motion is off. These used Motion for React until it was removed to lighten the landing.
- Small camera parallax, slowly drifting clouds, and a subtle Dino idle.
- Render loops stop offscreen, when the document is hidden, and when motion is disabled.
- A motion switch in the header (#312) turns the site's motion off or on and is remembered on the device. Without a choice, the system's reduced-motion setting decides; an explicit choice wins either way. There are no scene controls.
- Pixel ratio capped at 1.6, with 1.8 million desktop pixels / 0.9 million mobile pixels for the main scene.
- Static geometry is merged. The current scene measures 23 draw calls and about 438k submitted triangles during idle, including the foreground and blur passes, with 15,660 campus/foliage solids plus Salak, two foothill layers, and the foreground garden. The shadow map is cached during idle and refreshed for motion changes and context restoration.
- Responsive camera retains the composition horizontally; mobile copy sits above the scene.

## Vibrant garden and footer concepts — 23 September

The user clarified that Catalyst is organized around **Hustler, Hipster, and Hacker**. The program card now names all three roles and their practical areas before explaining the team capstone.

The left garden now mixes round, narrow columnar, and umbrella crowns, with three green palettes. Yellow and coral flowering trees, broad folded tropical leaves, and a three-color direction post break up the repeated canopy band. The key light is a less yellow warm white; greens and pond turquoise are more saturated. The established camera, AHN geometry, open hero sky, Salak fog, subtle paving, and foreground blur are retained. All new leaves still use exterior-only voxel unions or separated folded planes.

Four CTA + footer images were generated with the built-in imagegen tool, using the chosen AHN campus illustration as a style reference. Each concept keeps a cream background, readable navy text, a blue “Gabung member” CTA, and a continuous CTA/footer composition:

1. **Taman kampus** — a path, bench, Dino, flowers, and pond continue the hero's world.
2. **Meja kolaborasi** — code, interface sketches, and a project notebook share one workbench that becomes the footer.
3. **Gerbang komunitas** — Google-color entrance pillars frame a centered invitation and a path into the community.
4. **Mosaik karya** — sculptural colored modules and a large pixel wordmark form a more graphic ending.

PNG originals and WebP review assets live in `design/footer-directions/`, with full prompts in `design/footer-directions/prompts.json`. They are review concepts; no concept has been selected or substituted for the current light footer. The `/footer-directions` gallery was removed (#29) and redirects to the landing.

## Technical references

Before the first public deployment, the user broadened the community positioning to **Komunitas Mahasiswa Bogor**. The hero, About section, closing invitation, and search metadata now describe students across Bogor while retaining the GDGoC IPB chapter identity. The four footer concept images remain the earlier visual exploration.

[Next.js App Router](https://nextjs.org/docs/app/getting-started/installation), [Lenis](https://github.com/darkroomengineering/lenis) and, until Motion was removed, [Motion reduced motion](https://motion.dev/docs/react-use-reduced-motion), checked alongside installed package documentation. The installed Next.js 16.3.5 docs were used for current App Router, font, image, and client-component conventions.

## Icons — 30 September

Every icon on the site comes from [Pixelarticons](https://pixelarticons.com) (MIT) through `PixelIcon` in `src/components/pixel-icons.tsx`. The path data is copied from the 2.4.1 package; nothing is added to the dependencies. `Arrow` wraps it with a meaning, not a direction:
- `arrow-right` for going ahead within the site;
- `external-link` for anything that leaves it (GDG, Instagram, WhatsApp, Google sign-in, files that open in a new tab);
- `arrow-down` for scrolling down the page;
- `download` for saving a file.

Hard-coded ←, →, ↗ and ✓ characters, the landing's text glyphs ("</>", "{ }", "+ +"), the Dino game's hand-drawn play/pause, speaker and trophy, the header's CSS hamburger, the onboarding "WA" and "<>" badges, and the dashboard padlock and gamepad were all replaced. Pixelarticons (as of 2.4.1) has no text-formatting icons, so the rich-text toolbar keeps its bold, italic, underline, strikethrough and ordered-list icons, drawn on the same 24×24, 2px grid.

Icons render at 24px (1:1 with the grid) in buttons and 18px beside small text; 18px is exact on 2× screens. They are never rotated, because rotation blurs the grid. Illustrations and brand marks stay as drawn: the Dino mascot, the Apresiasi trophy, the onboarding campus, the `/rai` badge and gate star, and Google's official G. `src/components/icon-set.test.tsx` fails if any other component draws its own SVG or uses arrow or check characters as icons.


## League season theme — December 2026

The league keeps the chapter's pixel base and adds a theme that changes each season (`docs/TECH_LEAGUE_PRD.md` section 9, decision D2, #463). The theme is one module, `src/lib/league-theme.ts`, and one folder, `public/league/themes/<slug>/`; swapping it touches nothing else. It lives at the edges: the landing's hero and the dividers between its sections. Its colours are custom properties set on those elements only and read only by the theme's block at the end of `src/app/globals.css` (a stylesheet of its own cost phones a render-blocking request), so the status box, Daftar, the team home, forms, the submission flow and the staff pages never take them. A test fails if anything else imports the module or reads a `--theme-` colour. The league never loads the main landing's 3D scene.

**The hero** is the home's first screen: the Tech League lettermark, large (104 to 148 px wide over the copy on a phone, 200 to 280 px wide beside it from 900 px), the title, the theme's tagline in its accent and the main button on the theme's surface tint, over one scene that lies behind them. The mark is the logo's own SVG shapes drawn inline (`LeagueMark`), so it is crisp at any size and each shape can move. The scene is the theme's drawn hero when it has one; until then it is the arena stage described under "League redesign" below. Either stands on the same pixel grid, so a drawn scene replaces the stage without another change. An optional sprite loop plays over a drawn scene only while the site's motion is on and the system does not ask for reduced motion. **Dividers** repeat the theme's pattern tile, or draw a stair of accent pixels without one; they now separate the sections of the Jadwal page.

**"Agentic Era"** is the 2026/27 season, named on the guidebook covers. It has no art of its own yet, so the home shows the composed stage. Its palette is the site's blue `#2464e8` under white, on the paper `#faf9f2`. The arcade cabinet and its "Level Select" menu, the first placeholder, are gone (#512).

**The brief to Media & Creative.** Files go in `public/league/themes/<slug>/`; the art is pixel art on a 1 px grid, scaled nearest-neighbour, so every 2× is the 1× scaled by exactly two or redrawn on the same grid.

| Part | File | Size and format | Notes |
| --- | --- | --- | --- |
| Name and tagline | In the module | Name up to about 20 characters; tagline up to about 60 | The tagline sits under the title in the accent; the name is for the Open Graph image and print |
| Palette | In the module | An accent, its ink and a surface tint, as hex | The test needs 4.5:1 for the ink on the accent, the accent on the surface, and the page's ink `#172d43` and muted `#596775` on the surface |
| Hero scene | `hero.png`, `hero@2x.png` | 640 × 240 px and the same scaled by two, PNG, at most 80 KB each | One wide scene on a 1 px grid, shown at 2, 3 or 4 screen pixels per art pixel, centred on the hero's bottom edge. A phone shows only the middle 180 art pixels, so the subject stands there; a laptop shows 480. The title and the button sit over the top 90 art pixels: keep them sky, fading to transparent at the top. No text in the art. It is the home's largest image, so its weight bears on the 2.5 s LCP bar |
| Sprite loop (optional) | `sprite.png` | 2 to 8 frames side by side, each up to 64 × 64 px, transparent PNG | With its position on the 1× scene and its frame rate. Still on its first frame when motion is off |
| Mascot | `mascot.png` | Four 64 × 64 px poses side by side (256 × 64): idle, waiting, success, error; transparent PNG | For empty, waiting, success and error states in later milestones |
| Pattern | `pattern.png` | A 16 × 16 px tile that repeats left to right, PNG | Shown 32 px tall along the section dividers, and later the gallery frame |
| Print frames | `certificate.png`, `pass.png` | Certificate border A4 landscape, 3508 × 2480 px; pass border 1011 × 638 px (85.6 × 54 mm); both 300 dpi PNG with a transparent centre | For certificates (M6) and the finalist pass (M7) |

## League redesign: one scene per screen — December 2026

Direction A, "Satu adegan besar", chosen on 5 December 2026 (#512): big illustrations in a spacious layout, the chapter's pixel art, motion that means something, and a footer that is a way into the next page. It covers the league's public pages; Daftar and Dashboard Peserta keep plain forms inside the same framing (see "Dashboard Peserta" below).

**Layout.** One idea per screen. A screen is at least one viewport tall and holds one illustration that takes more than half of it, one short heading in VCR OSD Mono capitals, at most one line of supporting text in the body font, and at most one button. No window cards, badges, stickers or scattered decoration: what is not the illustration, the heading, the line or the button is left out. The home's only button is the hero's, which follows the visitor (`leagueAction`) with its note on where registration stands, and it is in the first viewport at 360 × 800. The paper is the cream grid; ink is navy `#172d43`; the four Google colours carry the art and the track labels. Text is Indonesian, short, and comes from `src/lib/tech-league.ts` and `src/lib/league-prices.ts`, never from the component.

**Pages.** The league's pages are listed in `src/lib/league-pages.ts`: the home, `/jadwal` (the full timeline and the price per wave), `/faq` (every question by topic, and the guidebook links), a page per category at `/kategori/<slug>` (#549), and `/daftar`. A new page is one entry in that list. The home reads as one continuous page (Lead, 6 December 2026, #548): the hero, the three categories (each scene leads to its page), the price per team with the season's five dates and a link to the full Jadwal, then the most asked questions with a link to the rest; its one portal then leads to Daftar. Jadwal and Tanya jawab end in the plain footer. The old landing's anchors still work: `/#jadwal` and `/#biaya` open Jadwal, and `/#faq` is the home's questions again. Each content page has its own metadata, breadcrumb and sitemap entry; the `Event` JSON-LD stays on the home and the `FAQPage` JSON-LD is on `/faq` alone.

**A category's page** (`LeagueCategoryPage`, text in `src/lib/league-categories.ts` from Program & Development's guidebooks in the chapter's Figma file, #559, with the proposals' one-line summary) puts the category's scene beside its name, what it is and the main button on the paper grid, then what a team hands in as numbered cards beside the clipboard, each with its format and hint from `leagueWorks` (the same list Karya takes), and what finalists do, the theme with the five fields and the category's AI-agent requirements, the judging aspects with their weights as bars (preliminary and final), the prizes, the facts all three share as tiles (who enters, the team, the fee per wave, what is online), the season's five dates, the category's contact on WhatsApp with its templates, and the two other categories. The category's colour marks its number, its headings' squares and its shadows. Each page is an `Event` inside the season's (`superEvent`) for search engines.

**Partner & Sponsor** (`/partner`, #550, linked in the header from 960 px and in the menu below that) carries Partnership's Sponsorship and Media Partner proposals (5 December 2026) as a page search engines read, with both PDFs to download (`public/league/proposal/`, their images recompressed to about a third of the size). It takes the proposals' look: the cover's white pixel letters outlined in the four colours over a dark drop, the blue "Tech League" bar and pixel blocks in the corners, then the proposals' flat coloured blocks for figures, the four sponsorship tiers as cards, every package compared in tables headed in the packages' colours (a check, or a dash that reads "Tidak"; each table scrolls sideways in its frame on a phone), and a light contact card (Lead, 6 December 2026). Its content is `src/lib/league-partner.ts`; where the two proposals disagree, that file says which value the page takes.

**The questions** (`LeagueAsk`, data in `src/lib/league-faq.ts`) are a stack of cards, each a `<details>` with its number in a square of the four colours in turn, so they open from the keyboard and without script and every answer stays in the page. Cards that share a name open one at a time, and the first is open. An open card lifts 2 px onto a shadow in its colour, and its answer sits in a dialogue box with the blinking "more" caret of an arcade's text box. On the home the five most asked stand beside Gogo the detective, who keeps his place as they open; on `/faq` a header gives the topics as jump links, and each topic's name stands beside its cards on wide screens. Each answer reads its dates and prices from `techLeague` and `techLeagueFees`, so it follows the schedule.

**The Jadwal page** opens like Tanya jawab's header (`LeagueOpening`): the title in VCR OSD Mono capitals, one line under it, and the countdown calendar scene from the chapter's Figma exports, ending on a 2 px ink line that the scene stands on. The title and line are at the left and the scene at the right from 760 px; on a phone the scene follows the line. The scene is decoration with empty alternative text, at 2 px per art pixel; the opening has no button and no motion. The timeline follows as rows instead of boxes: each phase is a row, its name after a square in one of the four colours and its steps beside it from 900 px, dates in the mono face and labels at 16 to 18 px, with hairlines between phases; the prices keep their cards.

**The illustration system.** Gogo, the trophy, the objects and the lettermark come from the chapter's Figma exports, and the mascot and the logo are never redrawn. The hero's background and the three category scenes are drawn for the season on grids of their own: their masters are SVGs in `design/league/`, one square per art pixel, exported as lossless WebP (Lead, 5 December 2026). `design/league-art.mjs` reads the exports, brings each piece down to its natural grid (the exports are enlarged 6× or 12×) and stops if any cell is not one flat colour, so nothing is resampled; it writes palette PNGs to `public/league/art/`, about 21 KB for the whole set. `src/lib/league-art.ts` lists each file with its size and Figma node. `PixelArt` draws a piece with `image-rendering: pixelated` at `--u` screen pixels per art pixel. `--u` is a whole number and one value per screen, so two pieces on a screen never mix grids: the hero uses 2 px, 3 px from 720 × 780 and 4 px from 2200 × 1100; the story screens use 2 px, and 3 px from 1420 px wide; the Jadwal page's opening uses 2 px. The category scenes are drawn on finer grids, about 265 art pixels wide, so they take 1 px, and 1.5 px from 1420 px wide on screens of two device pixels per CSS pixel, where that is still a whole number of screen pixels. Gogo and the trophy on the hero keep their Figma grid at a scale of their own beside the background's. Shapes that are not art (the road, the portal's blocks, the hero's bands past the background's edges) are flat rectangles in CSS on the same grid. The logo is vector art, not pixel art: `design/league-logo.mjs` takes the lettermark and the lockup from their Figma SVG exports (nodes `2350:89889` and `2460:109574`) to `public/league/logo/`, removing only what the export adds around the shapes (its canvas background, the layer names, gradients of one colour) and stopping unless the result matches the export pixel by pixel. `src/lib/league-logo.ts` lists the two files and the mark's 49 shapes in drawing order.

**The league's header** (`LeagueHeader`) is slim, 56 px, and the league's own: the Tech League lockup at the left leads to the league's home, and one primary button at the right follows the visitor like the home's main button ("Daftar" for a guest, "Masuk" once team registration has closed, "Dashboard Peserta" once signed in, shortened to "Dashboard" under 480 px). Dashboard Peserta has its own frame instead (see "Dashboard Peserta" below). The other links (Jadwal, Tanya jawab, Situs GDGoC IPB) and the motion switch are in a small menu beside it. The menu is a `<details>`, so it opens without JavaScript and by keyboard on every league page; script only closes it on Escape, on a click outside and after a link. The chapter's logo does not lead the league's header: "GDGoC IPB" is named in the hero's eyebrow and in the footers.

**The stage** is the hero's scene while the theme has no drawn one (#512, #543): sky bands that rise toward the screen's edges around the copy, drawn across the hero's full width and standing on the arena's horizon; the arena at dusk (Gunung Salak, Istana Bogor, Gedung AHN, two light rigs, the floor and an empty podium) drawn as one background with its sky cut away so the bands show through; Gogo waving and the trophy on the podium; the Chrome dino from Bogor Run running fast laps along the track's upper lane, behind the podium, while motion is on (standing on the lane with motion off); and around it pixel clouds, the three track banners on flagpoles with their icons, a flag alone and bushes. `design/league-hero-art.mjs` draws the sky bands, the banners and the flag on their grids and cuts the background's sky; the clouds and bush are pixel art snapped to their grids. The stage fills the height the copy leaves; on screens wider than the art the arena's lower bands carry on past its edges. Banners and bushes show from 1200 px wide and clouds from 900. It is one image to assistive technology, described once; every piece in it has an empty alt.

**The copy** (the Lead's mockup, 5 December 2026, #543, laid out afresh with the Lead): the large lettermark beside the copy on wide screens and above it on phones; then, on one left edge on wide screens and centred on phones, the three tracks as an eyebrow, each after a square in its colour, the title, one line on what to do, and the main button ("Daftar Sekarang" for a guest) beside a countdown in the arcade's boxes. The countdown runs to registration's opening until it opens and to its closing after, then says it has closed; it is drawn for the eye only, and a sentence in the hero's status says the same once for assistive tech. The title shrinks with its column, so the crest and the copy fit side by side from 900 px.

**Motion.** Every animation has a reason and none carries content: with motion off the page is complete and still. All of it needs both the motion switch (in the header's menu) on and no system request for reduced motion, and it is CSS (scroll-driven animations and view transitions, behind `@supports` where a browser lacks them), with no animation library; the portal alone has a few lines of script for browsers without scroll-driven animations.

| Motion | What it says | Still fallback |
| --- | --- | --- |
| The lettermark assembles from its own shapes on load, in under a second: its twelve faces close in one after another, then its 24 loose blocks arrive from the left | The mark is built from blocks | The lettermark |
| Gogo changes pose under the pointer or a finger, and hops | The mascot answers | The pose change alone, which is not an animation |
| The road's signs light up one after another as they enter | The season runs in order | All signs lit |
| Through the portal's runway every block travels along its own line toward the doorway and shrinks, the near ones furthest, and the doorway grows | Going down a tunnel toward the light | The same wall of blocks at rest, as it stands at the end of the scroll |
| A push past the end grows the doorway; the view then flies into it and the next page appears in its light, in 0.7 s | Going through | A plain link |

**The portal footer** ends the home, the one jump in the league (#548): a full-screen navy `#0d1d2e` section that reads as a tunnel seen from inside, with a glowing doorway at its far end. 72 blocks in the four Google colours stand in nine rings around the doorway (`portalBlocks` in `src/lib/league-portal.ts`): small and dim beside it, very large at the screen's edges, where the edge crops them; they are placed and sized in `vmax` from the centre, so a phone and a wide screen get the same wall. A huge heading runs across the middle ("Siap bertanding?"), 14vw on a phone and 9vw up to 150 px on a wide screen, outlined in the navy so it reads over any block, with one link under it, "Terus gulir untuk …", and a down arrow. The link is an ordinary one, stretched over the whole stage, so a click, a tap, Enter, a screen reader and a browser without JavaScript all reach the next page. With motion on the section is 185svh tall and its stage sticks: through that runway each block moves toward the centre and shrinks to its share `--to` of where it began (`r / (1 + 0.011 r)`, so near blocks travel furthest), the outermost ring comes in from beyond the corners, and the doorway grows to 1.8 times. Only `transform` changes, on those 73 elements, with no layout per frame: a scroll-driven animation where the browser has one, and otherwise the same animation held paused and placed by one custom property that `PortalLink` writes per frame. Scrolling on past the end of the page then opens the next page: one fresh gesture of about 100 px by wheel, swipe or a key that scrolls down. The scroll that arrives at the end, its momentum and a held key never count; scroll is never held, so scrolling back up always works; going back lands at the end of the home, where it rests until the next push. With motion off or reduced the section is one screen, the wall stands still and there is no navigation by scrolling, only the link. The chapter's ordinary links (the chapter site, Privasi, Syarat, Instagram, Discord) sit in a quiet footer under the portal, after it in the page and never over the composition. Every other league page keeps the plain league footer.

**Art that Media & Creative could draw next**, each on a 1 px grid with a transparent background, no text in the art:

| Art | Size | For |
| --- | --- | --- |
| A wide hero scene for the season | 640 × 240 px (see the theme brief above) | Replaces the composed stage |
| Gogo's run as a loop | 4 to 6 frames of 128 × 128 px side by side | Gogo running the road as it scrolls |
| A pixel signpost and a pixel trophy on a clean grid | Signpost about 48 × 64 px, trophy 64 × 64 px | The exports `deco-sign-*` and `deco-trophy-pixel` are antialiased |
| One scene for each of Jadwal and the questions | 160 × 128 px, like the category scenes | To replace the countdown calendar and Gogo the detective, which open those pages now |

## Dashboard Peserta — December 2026

The participant's pages on the league host (#512), at `/peserta`: Status Tim, Pendaftaran, Dokumen, Karya and Bantuan, the names Program & Development's guidebooks use. It is a tool, so the redesign shows in its frame and the work stays plain. Direction C, "Kartu peserta", chosen by the maintainer on 6 December 2026: the member dashboard's skeleton, with its sidebar made into the participant's pass.

**Framing.** The pages leave the league's header off, as the member dashboard leaves the site's, and wear their own frame (`PesertaFrame`): a sticky 312 px column beside a content column, the league's footer at the content column's foot. The page is grey-blue paper `#e9eef6` under a faint 20 px blue grid. The frame shows at once: `PesertaShell` is one tree for loading, the section and anyone about to be sent to Daftar, so the pass stays mounted from the first paint and quiet bars hold the team, the account and the greeting while `league.mine` answers. The content column, up to 880 px, opens with one heading, "Halo, {first name}.", in VCR OSD Mono at 3rem (2.25rem under 760 px), the section's one line under it, and the campus strip beside them. No eyebrow above it, no cards inside cards, no decoration between fields.

**The pass.** A cream card `#fdf6e2` with a 2 px ink edge and a pixel shadow (6 px, ink at 16%), inset from the page's edge and hanging from the top of the screen by a lanyard in the four Google colours with a metal clip over a punched slot. Printed on it, top to bottom: the lockup with "GDGoC IPB · 2026/27"; the team as a white badge (name in VCR OSD Mono, category, and the invite code in a blue-tinted box for the captain, in two groups of four as everywhere else and selected whole by one click, or "Kapten {name}" for a teammate, who never gets the code); the next action as a red-tinted ticket stub `#fde4df` with a perforation and a notch at each edge, the hourglass, the time left in VCR OSD Mono and the deadline in WIB, from the same `teamHome` as Status Tim's next step and leading to where it is done; the sections under "Peserta" and the league's links under "Tech League" (home, Jadwal, Tanya jawab, and "Dashboard member GDGoC IPB" for chapter members), group labels in VCR OSD Mono capitals and everything else in the body font; a barcode; and the account under an ink rule (avatar, name, email, Kapten in blue or Anggota in green, the motion switch and Keluar). The section in view is a blue-tinted tab `#d9e6fc` with an ink edge and `aria-current`. The lanyard, clip, slot, perforation and barcode are SVG drawn in runs of whole units (`peserta-pass-art.tsx`) at 2 or 3 px per unit with crisp edges, all decoration. Only the pass's middle scrolls, with a shadow at either end when there is more, so the lockup, barcode and account stay in view; on screens up to 960 px tall the pass tightens its gaps and tabs so it prints whole at 1440 × 900, and it scrolls inside itself on shorter ones such as 1280 × 720.

**Phones and tablets.** Up to 960 px a 56 px cream top bar holds the lockup and "Menu", which hangs the same pass, up to 320 px wide, over the page dimmed in navy as a drawer. The same button reads "Tutup" while it is open and is its one close control, where the member dashboard puts its own; the top bar stays lit over the dimmed page, and only the pass and its lanyard catch taps, so the drawer's empty band never covers Tutup. Focus moves to the first section on open, and Tutup, Escape or a click on the page close it and return focus to Menu. The bottom bar is gone. The greeting stacks over the strip; under 760 px the strip is cropped to 52 px, the campus's roofs over its ground line without the clouds, so the section's action stays in the first screen.

**The campus strip** (`PesertaSkyline`) is Gerbang IPB Dramaga and Gedung AHN from the chapter's Pixel Places, trimmed and set side by side by `design/league-art.mjs` (`skylineCampus`, 252 × 106) with the hero's two clouds, at one art pixel per CSS pixel on an ink ground line. It is decoration with no alternative text, and the only art in the greeting.

**Illustrations.** One calm piece beside a section's heading or a state, at one art pixel per CSS pixel so the words keep the page, floated to the right and never above the first action. An object per section: the ticket for Pendaftaran, the clipboard for Dokumen, the rocket for Karya (the hourglass while it is being prepared). Gogo for states: megaphone when there is something to do, standing by when waiting on a day or a teammate, thumbs up when done, the detective for a problem such as an invite code that no longer works. Every piece is decoration with empty alternative text; the words beside it say everything.

**Plain parts.** Forms, the pay step, the receipt and lists carry no illustration and no motion: labels above fields, one primary button, errors in words beside the field.

**The pay step** (#756) shows one state at a time: belum bayar, menyiapkan, menunggu, kedaluwarsa, gagal, and lunas until the receipt replaces it. Each opens with a 36 px mark (a 2 px ink edge, a pixel icon and a 2 px pixel shadow) tinted by the state: blue to pay or while waiting, yellow once expired, red when failed, green once paid. Beside the mark go the state's name as the heading and one line, and a screen reader hears that line when the state changes. While a code is out, the time left counts down each second in VCR OSD Mono, in a white box with a 2 px ink edge and a 3 px pixel shadow, red for its last 30 seconds, with the expiry in WIB beside it. Below them come the QR in a 2 px ink frame, or the bank and the VA number with "Salin nomor", then the total as a receipt: the registration fee and the service fee over a dashed ink rule. At zero, the expired state replaces the code without a reload. Expired and failed offer "Buat pembayaran baru" (the same method, bank and total in one tap) and "Ganti cara bayar". A failure also says what to do if it keeps failing. Once the panel is 620 px wide, the QR sits to the left of the countdown and the receipt.

**Placeholders.** A section that is not built says what it will hold and when it opens, from `src/lib/tech-league.ts`, and offers nothing that does nothing. Once its opening day comes without the feature, it says the feature is being prepared instead of repeating the date.

**Motion.** Only with the motion switch on and no system request for reduced motion. On wide screens the pass swings in once from its lanyard when the frame first appears and settles in 0.9 s, three steps between each turn (−7°, 4°, −2°, 1°, still); moving between sections leaves it still, since the frame stays mounted. On phones it does not swing: the drawer only slides in, in 200 ms. Gogo hops once beside the next step, and keeps hopping while the page waits on the account. Nothing else moves; with motion off the pass simply hangs.


## Member card on a lanyard — January 2027

The card page opens on one scene (#980): the card of #142 hanging from a lanyard over a flat Google-blue stage `#4285f4` with a 24 px grid. It is real geometry in Three.js (`src/lib/card-3d/`), and the stage's colour and grid are CSS under a transparent canvas.

- **Strap.** An ink `#172d43` woven band with thickness that bends as it swings: stitching in the four Google colours along both edges, "GDGOC IPB" in VCR OSD Mono reading upwards, a white seam, and a checkerboard end in the four colours.
- **Clip.** Steel blocks with an ink contour: a crimp on the strap, a collar, and a stepped ring whose bar goes through the card's real punch slot, in front of the card and behind it. The collar and ring turn with the card.
- **Card.** Both faces come from the saved image's painter at twice the trim size, unlit and without tone mapping, so a face that looks at you has the printed colours; it dims only as it turns away. The body has rounded CR80 corners, an ink rim and a light edge. The front rests turned a little so the edge shows; the back rests exactly straight on.
- **Motion.** It drops in once, sways and settles in a few seconds. The pointer tilts it, a drag or flick swings it, and a tap turns it. Vertical panning on touch scrolls the page. Frames are drawn only while something moves, on screen and in a visible tab. With motion off it hangs still and turns over without a transition.
- **Layout.** CSS places the card (`.card-stage-spot`) and the scene follows it. From an 860 px content width the heading and actions stand on the stage at the left; below that the heading is on the paper above it and the actions stick to the bottom of the screen. White on this blue is 3.6:1, so only the heading is white; other text sits on paper or ink.
