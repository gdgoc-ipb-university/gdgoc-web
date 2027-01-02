import { toJakartaInput } from "gdgoc-api/packages/shared/src/lib/assignment";
import { toCsv } from "gdgoc-api/packages/shared/src/lib/assignment-export";
import { memberTypeLabels, type MemberType } from "gdgoc-api/packages/shared/src/lib/onboarding";

/** One member as the owners-only export query returns it. */
export type MemberExportRow = {
  fullName: string; email: string; campus: string; studyProgram: string; instagram: string; instagramChangedAt: number | null; memberType: MemberType | null; division: string | null;
  // The roles given by hand (#702), and the keys held now, of which the Apresiasi review is a column of its own.
  role: "owner" | "member"; roles: string[]; permissions: readonly string[]; active: boolean; joinedAt: number;
};

const wib = (at: number) => `${toJakartaInput(at).replace("T", " ")} WIB`;

/** The members CSV, sorted by name, with the same encoding and formula-safe cells as the submissions export. */
export function membersCsv(rows: MemberExportRow[]) {
  const header = ["Nama", "Email", "Sekolah/kampus", "Jurusan/program studi", "Instagram", "Instagram diubah (WIB)", "Peran komunitas", "Divisi", "Akses", "Status", "Peninjau apresiasi", "Bergabung (WIB)"];
  const body = [...rows].sort((a, b) => a.fullName.localeCompare(b.fullName, "id")).map((row) => [
    row.fullName, row.email, row.campus, row.studyProgram, row.instagram, row.instagramChangedAt ? wib(row.instagramChangedAt) : "", row.memberType ? memberTypeLabels[row.memberType] : "", row.division ?? "",
    row.role === "owner" ? "Pemilik" : row.roles.join(", ") || "Member", row.active ? "Aktif" : "Nonaktif",
    row.permissions.includes("appreciations.review") ? "Ya" : "Tidak", wib(row.joinedAt),
  ]);
  return toCsv([header, ...body]);
}

export function membersFileName(now: number) {
  return `anggota-gdgoc-ipb-${toJakartaInput(now).slice(0, 10)}.csv`;
}
