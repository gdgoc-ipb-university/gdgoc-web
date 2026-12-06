---
version: 1
slug: "src-app-league-peserta"
primary_target: "src/app/league/peserta"
related_targets: ["src/components/league/peserta.tsx"]
---

# Dashboard Peserta (`/peserta` on the league host)

**Scope and mode.** Operate. The participant's signed-in pages: Status Tim, Pendaftaran, Dokumen, Karya, Bantuan. Code-led.

**Audience and job.** Tech League participants, mostly on Android phones at 360 px on mobile data, captains and teammates. They check where the team stands and what is next, register and pay (captain), upload documents (captain), hand in the work (captain), and find help. Teammates mostly read.

**Constraints.** Every behaviour, copy fact and state of the five sections stays (Karya's submitted state, Dokumen's review states, the pay step, receipts). `aria-current` on the section in view. `/daftar` stays the entry. Motion switch and reduced motion. WCAG 2.2 AA, 360 px with no sideways scroll. Art from the chapter's Figma exports only. No `convex/` change unless a section needs it.

**Pinned by the maintainer (6 Dec 2026).** "Same layout as the member dashboard, but noticeably its own": its skeleton (sticky left sidebar with grouped nav, the account at its foot, the brand at its head, a content column with a large greeting), no league public header on these pages, and on phones the member dashboard's top bar with a Menu button that opens the sidebar as a drawer, replacing the bottom bar. The sidebar also holds a team card (name, category, invite code), the next deadline with its countdown from the same source as "Langkah berikutnya", the account (name, email, Kapten or Anggota, sign-out), and league links (home, Jadwal, Tanya jawab, and "Dashboard member GDGoC IPB" only for chapter members). It "must not feel like a reskinned member page" and must not "lose the league's identity: the lettermark and lockup, the pixel art, the four colours". From three image previews, the maintainer chose direction C, "Kartu peserta": the sidebar is a participant's pass. The preview is a concept drawing: its robot and "TL" mark stand in for the real Gogo and lettermark, which are used instead. QA: on a phone the page sat blank under a "Daftar" header until the account loaded; the frame and a quiet loading state must show at once.

## Direction contract

THESIS: The member dashboard's skeleton, with its sidebar turned into an object: the participant's pass, a cream ID card hanging on a lanyard in the four colours over a grey-blue work page. Everything that is the participant's (team, next deadline, sections, account) is printed on the pass; the work happens on plain paper beside it. Refuses a pale sidebar panel with the logo swapped in, and the bottom tab bar.

OWN-WORLD: The page is light grey-blue paper `#e9eef6` under a faint 20 px blue grid. The pass is warm cream `#fdf6e2`, inset from the page's edge, with a 2 px ink edge and a hard pixel shadow (the league's language), hanging from a pixel lanyard in Google blue, red, yellow and green with a metal clip over a punched slot. Printed on it, top to bottom: the lettermark and the "TECH LEAGUE" wordmark with "GDGoC IPB · 2026/27"; the team as a badge (name in VCR OSD Mono, category, "Kode undangan" with the code in a blue-tinted box); the next deadline as a ticket stub, red-tinted with a pixel perforation, the time left in VCR OSD Mono; the sections as printed tabs under "PESERTA" (the one in view is a blue-tinted tab with an ink edge); the league links under "TECH LEAGUE"; a pixel barcode; the account (avatar, name, email, Kapten or Anggota, motion switch, Keluar). Group labels in VCR OSD Mono capitals; everything else Poppins. The column keeps the existing panels, forms, lists and status tags, with the campus skyline (Gedung AHN and Gerbang IPB Dramaga from Pixel Places, with the hero's clouds) as a small strip beside the greeting only.

STORY: The participant sees whose pass this is, which team, what is due and how long is left, and where each section is; then does the section's task on plain paper. A teammate gets the same pass, with the captain named where the code would be.

FIRST VIEWPORT: 1440: a 312 px column of page paper holding the pass, hung from the top edge by its lanyard; the pass scrolls inside itself on short screens while its account block stays in view. The column: large greeting "Halo, {name}." in VCR OSD Mono with the section's one line, the skyline strip to its right, then the section with its primary action in the first screen. 360: a 56 px cream top bar with the lettermark, the wordmark and "Menu"; the greeting with a narrow skyline under it, then the section; Menu hangs the same pass over the dimmed page, its lanyard at the top edge.

FORM: The pinned skeleton (member dashboard: sidebar, grouped nav, account foot, top bar and drawer on phones), position 1 of 1. seed: none (pinned). Signature move: the sidebar as a hanging pass, with the lanyard and clip always in view, the deadline as a perforated stub and a pixel barcode above the account. Motion grammar: with motion on and no reduced-motion request, the pass swings in once on first load and settles (about 0.9 s, stepped), and switching sections does not move it; the drawer slides in 200 ms. With motion off the pass simply hangs still.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- A teammate never sees the invite code (`league.mine` gives it to the captain only), so the teammate's team badge names the captain instead.
- `docs/DESIGN.md` is the project's design document; the documenter updates its Dashboard Peserta section rather than writing a root `DESIGN.md`.
