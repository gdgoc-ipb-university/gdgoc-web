import { describe, expect, it } from "vitest";
import { membersCsv, membersFileName, type MemberExportRow } from "./member-export";

const joinedAt = Date.UTC(2026, 9, 1, 2, 0); // 09:00 WIB
const row = (overrides: Partial<MemberExportRow> = {}): MemberExportRow => ({
  fullName: "Budi", email: "budi@example.com", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "", instagramChangedAt: null, memberType: "member", division: null,
  role: "member", roles: [], permissions: [], active: true, joinedAt, ...overrides,
});

describe("members export", () => {
  it("writes one row per member, sorted by name, with labels and WIB dates", () => {
    const csv = membersCsv([row({ fullName: "Citra", instagram: "citra.uji", instagramChangedAt: Date.UTC(2026, 10, 12, 17, 30), memberType: "core", division: "Technical", roles: ["Admin", "Humas"], permissions: ["members.view", "appreciations.review"] }), row({ active: false }), row({ fullName: "=Agus", memberType: null }), row({ fullName: "Dewi", role: "owner", permissions: ["appreciations.review"] })]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.replace(/^﻿/, "").trimEnd().split("\r\n")).toEqual([
      "Nama,Email,Sekolah/kampus,Jurusan/program studi,Instagram,Instagram diubah (WIB),Peran komunitas,Divisi,Akses,Status,Peninjau apresiasi,Bergabung (WIB)",
      "'=Agus,budi@example.com,IPB University,Ilmu Komputer,,,,,Member,Aktif,Tidak,2026-10-01 09:00 WIB",
      "Budi,budi@example.com,IPB University,Ilmu Komputer,,,Member,,Member,Nonaktif,Tidak,2026-10-01 09:00 WIB",
      // Changed at 00:30 WIB on 13 November, past midnight in WIB though still the 12th in UTC.
      "Citra,budi@example.com,IPB University,Ilmu Komputer,citra.uji,2026-11-13 00:30 WIB,Core Team,Technical,\"Admin, Humas\",Aktif,Ya,2026-10-01 09:00 WIB",
      "Dewi,budi@example.com,IPB University,Ilmu Komputer,,,Member,,Pemilik,Aktif,Ya,2026-10-01 09:00 WIB",
    ]);
  });

  it("names the file after the WIB date", () => {
    expect(membersFileName(Date.UTC(2026, 9, 1, 18, 0))).toBe("anggota-gdgoc-ipb-2026-10-02.csv");
  });
});
