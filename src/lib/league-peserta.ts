import { leagueHref } from "./league";

/**
 * Dashboard Peserta's sections in menu order (#512): the participant's own pages on the league host, under `/peserta`.
 * `/dashboard` is not free there: `src/proxy.ts` sends it to the main host for members (ADR 0008). A new section is one
 * entry here and one page under `src/app/league/peserta/`; `icon` is a Pixelarticons name, and `lead` follows the
 * greeting under the dashboard's heading.
 */
export const pesertaSections = [
  { key: "status", path: "/peserta", label: "Status Tim", icon: "users", lead: "Langkah berikutnya, tenggatnya, dan keadaan timmu selalu ada di sini." },
  { key: "pendaftaran", path: "/peserta/pendaftaran", label: "Pendaftaran", icon: "clipboard-note", lead: "Daftarkan timmu, bayar biaya pendaftaran, dan simpan buktinya di sini." },
] as const;

export type PesertaSection = (typeof pesertaSections)[number]["key"];

/** A section's address on the league host. */
export const pesertaHref = (key: PesertaSection) => leagueHref(pesertaSections.find((section) => section.key === key)!.path);

/** The section a pathname shows, on the league host (`/peserta/…`) or previewed under `/league`. */
export function pesertaSectionAt(pathname: string): PesertaSection | null {
  const path = pathname.replace(/\/$/, "");
  return pesertaSections.find((section) => path.endsWith(section.path))?.key ?? null;
}
