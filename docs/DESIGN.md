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

**The hero** is an arcade cabinet drawn in CSS: the theme's name on a marquee in its accent, a screen in its surface tint with faint scanlines and stepped corners, the title and the tagline on the screen, and a control deck with a joystick and four buttons in the Google colours. The hero scene, when there is one, fills the top of the screen; an optional sprite loop plays over it only while the site's motion is on and the system does not ask for reduced motion. **Dividers** repeat the theme's pattern tile, or draw a stair of accent pixels without one.

**"Level Select"** is the placeholder until Media & Creative deliver the 2026/27 theme. It has no art: its screen shows the three tracks as a level-select menu, continuing the landing's program cards (#165), with the track colours and Pixelarticons. Its palette is the site's blue `#2464e8` under white, on a `#f1f5fe` surface. Phones up to 520 px drop the menu and the deck, so the main button stays in the first screen at 360 × 800.

**The brief to Media & Creative.** Files go in `public/league/themes/<slug>/`; the art is pixel art on a 1 px grid, scaled nearest-neighbour, so every 2× is the 1× scaled by exactly two or redrawn on the same grid.

| Part | File | Size and format | Notes |
| --- | --- | --- | --- |
| Name and tagline | In the module | Name up to about 20 characters; tagline up to about 60 | The name is set in VCR OSD Mono capitals on the marquee, the tagline under the title |
| Palette | In the module | An accent, its ink and a surface tint, as hex | The test needs 4.5:1 for the ink on the accent, the accent on the surface, and the page's ink `#172d43` and muted `#596775` on the surface |
| Hero scene | `hero.png`, `hero@2x.png` | 400 × 160 and 800 × 320 px (5:2), PNG, at most 80 KB each | Fills the screen's width, about 780 px on a laptop and 270 px on a phone. No text in the art; the title sits under it. It is the landing's largest image, so its weight bears on the 2.5 s LCP bar |
| Sprite loop (optional) | `sprite.png` | 2 to 8 frames side by side, each up to 64 × 64 px, transparent PNG | With its position on the 1× scene and its frame rate. Still on its first frame when motion is off |
| Mascot | `mascot.png` | Four 64 × 64 px poses side by side (256 × 64): idle, waiting, success, error; transparent PNG | For empty, waiting, success and error states in later milestones |
| Pattern | `pattern.png` | A 16 × 16 px tile that repeats left to right, PNG | Shown 32 px tall along the section dividers, and later the gallery frame |
| Print frames | `certificate.png`, `pass.png` | Certificate border A4 landscape, 3508 × 2480 px; pass border 1011 × 638 px (85.6 × 54 mm); both 300 dpi PNG with a transparent centre | For certificates (M6) and the finalist pass (M7) |
