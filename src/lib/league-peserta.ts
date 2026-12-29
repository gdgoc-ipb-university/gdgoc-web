import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";

/**
 * Dashboard Peserta's sections in menu order (#512): the participant's own pages on the league host, under `/peserta`.
 * `/dashboard` is not free there: `src/proxy.ts` sends it to the main host for members (ADR 0008). A new section is one
 * entry here and one page under `src/app/league/peserta/`; `icon` is a Pixelarticons name, and `lead` follows the
 * greeting under the dashboard's heading.
 */
export const pesertaSections = [
  { key: "status", path: "/peserta", label: "Status Tim", icon: "users", lead: "Langkah berikutnya, tenggatnya, dan keadaan timmu selalu ada di sini." },
  { key: "pendaftaran", path: "/peserta/pendaftaran", label: "Pendaftaran", icon: "clipboard-note", lead: "Daftarkan timmu, bayar biaya pendaftaran, dan simpan buktinya di sini." },
  { key: "dokumen", path: "/peserta/dokumen", label: "Dokumen", icon: "file-text", lead: "Dokumen pendaftaran setiap anggota timmu." },
  { key: "karya", path: "/peserta/karya", label: "Karya", icon: "upload", lead: "Tempat timmu mengumpulkan karya." },
  { key: "bantuan", path: "/peserta/bantuan", label: "Bantuan", icon: "message-text", lead: "Tanya jawab, panduan, dan cara menghubungi panitia." },
] as const;

export type PesertaSection = (typeof pesertaSections)[number]["key"];

/** A section's address on the league host. */
export const pesertaHref = (key: PesertaSection) => leagueHref(pesertaSections.find((section) => section.key === key)!.path);

/** The section a pathname shows, on the league host (`/peserta/…`) or previewed under `/league`. */
export function pesertaSectionAt(pathname: string): PesertaSection | null {
  const path = pathname.replace(/\/$/, "");
  return pesertaSections.find((section) => path.endsWith(section.path))?.key ?? null;
}
