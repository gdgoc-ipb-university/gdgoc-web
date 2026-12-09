import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { InstitutionKind } from "./onboarding";

/**
 * What Tech League's twibbon caption says about the participant who posts it (#654): their campus or school, from their
 * participant profile, and their team's category. Each is left out when the participant has none.
 */
export type TwibbonAbout = { institutionKind?: InstitutionKind; institution?: string; category?: string | null };

/** A school's level as students write it: SMA, SMK, or the madrasah forms MA and MAK. */
export type SchoolLevel = "SMA" | "SMK" | "MA" | "MAK";

/** Upper case, with anything but letters and digits as one space, so "SMK N 1", "smk-n 1" and "SMKN 1" read alike. */
const words = (name: string) => ` ${name.toLocaleUpperCase("id-ID").replace(/[^A-Z0-9]+/g, " ").trim()} `;

/**
 * A school's level from its name, or null when the name doesn't say. A participant profile records only campus or school
 * (`institutionKind`), so this reads what the school list (`loadSchoolOptions`) and what people type both start with:
 * SMA, SMAN, SMAS, SMAIT or SMAK; SMK, SMKN, SMKS or SMKIT; MA, MAN or MAS; MAK; or the long forms ("Sekolah Menengah
 * Kejuruan …", "Madrasah Aliyah …").
 */
export function schoolLevel(name: string): SchoolLevel | null {
  const text = words(name);
  if (/^ SMK(N|S|IT)?(?![A-Z])/.test(text) || text.includes(" MENENGAH KEJURUAN ")) return "SMK";
  if (/^ MAK(?![A-Z])/.test(text) || text.includes(" MADRASAH ALIYAH KEJURUAN ")) return "MAK";
  if (/^ SMA(N|S|IT|K|LB)?(?![A-Z])/.test(text) || text.includes(" MENENGAH ATAS")) return "SMA";
  if (/^ MA(N|S)?(?![A-Z])/.test(text) || text.includes(" MADRASAH ALIYAH ")) return "MA";
  return null;
}

/** "mahasiswa IPB University", "siswa SMK dari SMKN 1 Bogor", or "siswa <sekolah>" when its name doesn't say its level. */
function participantOf({ institutionKind, institution }: TwibbonAbout) {
  const name = institution?.replace(/\s+/g, " ").trim();
  if (!name || !institutionKind) return null;
  if (institutionKind === "campus") return `mahasiswa ${name}`;
  const level = schoolLevel(name);
  return level ? `siswa ${level} dari ${name}` : `siswa ${name}`;
}

/**
 * The caption Tech League's twibbon page offers to copy (#512). It opens with who is ready to compete and in which
 * category (#654), filled in only with what the participant has, and goes on with the league's own text, which is a
 * working text until Program & Development replace it: keep Tech League 2026 and the @gdgoc.ipb tag in it, as Dokumen's
 * twibbon proof asks. With nothing about the participant it is the caption for everyone.
 */
export function leagueTwibbonCaption(about: TwibbonAbout = {}) {
  const participant = participantOf(about);
  const category = about.category?.trim();
  return [
    `Aku ${participant ? `${participant}, ` : ""}siap bertanding di Tech League 2026${category ? ` kategori ${category}` : ""}!`,
    "",
    "Tech League 2026 dari GDGoC IPB University adalah kompetisi teknologi nasional untuk siswa SMA/SMK dan mahasiswa, bertema “Agentic Era: Human-AI Collaboration in the Digital Economy”. Ada tiga kategori: Software Development, UI/UX Design, dan Business Plan.",
    "",
    "Bentuk timmu dan daftar di league.gdgocipb.com paling lambat 4 Januari 2027.",
    "",
    "@gdgoc.ipb",
    "",
    "#TechLeague2026 #GDGoCIPB #GoogleDeveloperGroups",
  ].join("\n");
}

type Mine = FunctionReturnType<typeof api.league.mine>;

/**
 * What the caption may say, from `league.mine`: the participant profile's campus or school, and the team's category
 * unless the team withdrew (as Discord roles read it, `leagueTrackOf`). Nothing for a visitor without a participant
 * profile. Only these fields are read, so the invite code a captain's `mine` carries never reaches the caption.
 */
export function twibbonAboutOf(mine: Mine | undefined): TwibbonAbout {
  if (!mine?.eligible) return {};
  const team = mine.team && !mine.team.withdrawnAt ? mine.team : null;
  return { institutionKind: mine.profile.institutionKind, institution: mine.profile.campus, category: team?.trackName ?? null };
}
