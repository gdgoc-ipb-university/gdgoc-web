import localFont from "next/font/local";

/**
 * VCR OSD Mono, the chapter's titling face (#135, #311): slab titles on the landing and the member card's name, year,
 * number and stamp. Defined once here so every use shares one hosted file. No generated Arial fallback, so a glyph it
 * lacks (Latin Extended letters, the middle dot) falls back to Pixelify Sans, the next family in each `font` rule.
 */
export const vcr = localFont({ src: "../fonts/vcr-osd-mono.woff2", variable: "--font-vcr", weight: "400", display: "swap", adjustFontFallback: false });
