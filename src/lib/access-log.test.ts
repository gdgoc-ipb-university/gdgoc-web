import { describe, expect, it } from "vitest";
import { accessChange } from "../../convex/schema";
import { accessAreaChanges, accessSentence, tagLabel, type AccessEntry } from "./access-log";

const entry = (change: AccessEntry["change"], from: string, to: string, extra: Partial<AccessEntry> = {}): AccessEntry =>
  ({ change, from, to, actor: "Aldio Lisafron", target: "Rania Putri", assignment: null, ...extra });

describe("access log sentences", () => {
  it("describes each change in Indonesian, both ways", () => {
    expect([
      entry("role", "member", "admin"), entry("role", "admin", "member"),
      entry("reviewer", "off", "on"), entry("reviewer", "on", "off"),
      entry("active", "active", "deactivated"), entry("active", "deactivated", "active"),
      entry("memberType", "member", "bod:Technical"),
      entry("assignmentReviewer", "off", "on", { assignment: { title: "Proyek Akhir" } }), entry("assignmentReviewer", "on", "off", { assignment: { title: null } }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron menjadikan Rania Putri admin.",
      "Aldio Lisafron menurunkan Rania Putri dari admin menjadi member.",
      "Aldio Lisafron memberi Rania Putri akses peninjau Apresiasi.",
      "Aldio Lisafron mencabut akses peninjau Apresiasi dari Rania Putri.",
      "Aldio Lisafron menonaktifkan akun Rania Putri.",
      "Aldio Lisafron mengaktifkan kembali akun Rania Putri.",
      "Aldio Lisafron mengubah peran komunitas Rania Putri dari Member menjadi BoD · Technical.",
      "Aldio Lisafron menunjuk Rania Putri sebagai penilai tugas “Proyek Akhir”.",
      "Aldio Lisafron mencabut Rania Putri dari penilai tugas yang sudah dihapus.",
    ]);
  });

  it("describes tag confirmation and a member changing a confirmed tag", () => {
    expect(accessSentence(entry("tagConfirmed", "unconfirmed", "core:Media & Creative"))).toBe("Aldio Lisafron mengonfirmasi peran komunitas Rania Putri: Core Team · Media & Creative.");
    expect(accessSentence(entry("tagSelfChanged", "core:Media & Creative", "member", { actor: "Rania Putri" }))).toBe("Rania Putri mengubah peran komunitasnya sendiri dari Core Team · Media & Creative menjadi Member, jadi perlu dikonfirmasi lagi.");
  });

  it("names deleted accounts without their name", () => {
    expect(accessSentence(entry("deleted", "member", "deleted", { target: null }))).toBe("Aldio Lisafron menghapus akun seorang member atas permintaannya.");
    expect(accessSentence(entry("deleted", "admin", "deleted", { target: null }))).toBe("Aldio Lisafron menghapus akun seorang admin atas permintaannya.");
    expect(accessSentence(entry("active", "active", "deactivated", { actor: null, target: null }))).toBe("Pengurus yang akunnya sudah dihapus menonaktifkan akun anggota yang akunnya sudah dihapus.");
  });

  it("describes opening and closing the member oprec and its message, which are about no member (#464)", () => {
    expect([
      entry("memberOprec", "closed", "open", { target: null }), entry("memberOprec", "open", "closed", { target: null }),
      entry("memberOprecMessage", "", "Batch 2 sekitar Februari.", { target: null }), entry("memberOprecMessage", "Batch 2 sekitar Februari.", "", { target: null }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron membuka oprec member.",
      "Aldio Lisafron menutup oprec member.",
      "Aldio Lisafron mengubah pesan oprec member menjadi “Batch 2 sekitar Februari.”.",
      "Aldio Lisafron menghapus pesan oprec member.",
    ]);
  });

  it("describes staff marking a Tech League team paid, and downloading the payments CSV (#461)", () => {
    expect([
      entry("leaguePaid", "Tim Hujan", "Transfer BCA 10 Des"), entry("leaguePaymentsExport", "", "12", { target: null }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron menandai tim Tech League “Tim Hujan” lunas lewat transfer bank, dengan alasan “Transfer BCA 10 Des”.",
      "Aldio Lisafron mengunduh CSV pembayaran Tech League (12 baris).",
    ]);
  });

  it("describes staff extending a Tech League team's deadline to pay, from and to when (#835)", () => {
    const detail = `${Date.parse("2026-12-12T23:59:59.999+07:00")},${Date.parse("2026-12-13T23:59:59.999+07:00")}`;
    expect(accessSentence(entry("leaguePayBy", "LDR bos", "Kendala bank kapten", { detail })))
      .toBe("Aldio Lisafron memperpanjang batas bayar tim Tech League “LDR bos” dari Sabtu, 12 Desember 2026, 23.59 WIB menjadi Minggu, 13 Desember 2026, 23.59 WIB, dengan alasan “Kendala bank kapten”.");
  });

  it("describes staff fetching a file a Tech League team handed in (#180)", () => {
    expect(accessSentence(entry("leagueFileDownload", "Tim Hujan", "K7M2Q9XA_SOFTWARE_PROPOSAL.pdf")))
      .toBe("Aldio Lisafron mengunduh berkas karya tim Tech League “Tim Hujan” (K7M2Q9XA_SOFTWARE_PROPOSAL.pdf).");
  });

  it("describes a decision on a Tech League withdrawal, with the reason when it is refused, and opening its statement (#589)", () => {
    const what = "Pengunduran diri anggota · Bima Sakti, tim “Tim Hujan”";
    expect([entry("leagueWithdrawalDecision", what, "confirmed"), entry("leagueWithdrawalDecision", what, "refused: Surat belum ditandatangani."), entry("leagueWithdrawalDownload", what, "K7M2Q9XA_PENGUNDURAN-ANGGOTA_Bima-Sakti.pdf")].map(accessSentence)).toEqual([
      `Aldio Lisafron mengonfirmasi pengunduran diri Tech League: ${what}.`,
      `Aldio Lisafron menolak pengunduran diri Tech League: ${what}, dengan alasan “Surat belum ditandatangani.”.`,
      `Aldio Lisafron membuka surat pengunduran diri Tech League: ${what} (K7M2Q9XA_PENGUNDURAN-ANGGOTA_Bima-Sakti.pdf).`,
    ]);
  });

  it("describes a decision on a Tech League registration document, with the reason when it is asked again (#520)", () => {
    const what = "Bukti unggahan twibbon · Bima Sakti, tim “Tim Hujan”";
    expect([entry("leagueDocumentReview", what, "accepted"), entry("leagueDocumentReview", what, "again: Tangkapan layarnya terpotong.")].map(accessSentence)).toEqual([
      `Aldio Lisafron menerima dokumen Tech League: ${what}.`,
      `Aldio Lisafron meminta ulang dokumen Tech League: ${what}, dengan alasan “Tangkapan layarnya terpotong.”.`,
    ]);
  });

  it("describes blocking a member card and lifting the block", () => {
    expect([entry("card", "active", "revoked"), entry("card", "revoked", "active")].map(accessSentence)).toEqual([
      "Aldio Lisafron memblokir kartu anggota Rania Putri.",
      "Aldio Lisafron membuka blokir kartu anggota Rania Putri.",
    ]);
  });

  it("describes staff issuing a member card for printing, new or renewed for this chapter year", () => {
    expect([entry("cardIssued", "none", "2627-0004"), entry("cardIssued", "2526-0019", "2627-0005")].map(accessSentence)).toEqual([
      "Aldio Lisafron menerbitkan kartu anggota Rania Putri dengan nomor 2627-0004.",
      "Aldio Lisafron menerbitkan kartu anggota Rania Putri untuk tahun chapter ini dengan nomor 2627-0005 (sebelumnya 2526-0019).",
    ]);
  });

  it("describes door helpers of a gathering, and a gathering that is gone", () => {
    expect([
      entry("gatheringHelper", "off", "on", { gathering: { title: "Kumpul member November" } }),
      entry("gatheringHelper", "on", "off", { gathering: { title: null } }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron menunjuk Rania Putri sebagai penjaga pintu kegiatan “Kumpul member November”.",
      "Aldio Lisafron mencabut Rania Putri dari penjaga pintu kegiatan yang sudah dihapus.",
    ]);
  });

  it("describes granting and revoking the Tech Support queue", () => {
    expect([entry("techSupportHandler", "off", "on"), entry("techSupportHandler", "on", "off")].map(accessSentence)).toEqual([
      "Aldio Lisafron memberi Rania Putri akses antrean Tech Support.",
      "Aldio Lisafron mencabut akses antrean Tech Support dari Rania Putri.",
    ]);
  });

  it("describes granting and revoking Moderator Discord (#673)", () => {
    expect([entry("gogoModerator", "off", "on"), entry("gogoModerator", "on", "off")].map(accessSentence)).toEqual([
      "Aldio Lisafron menjadikan Rania Putri moderator Discord, yang mengelola Gogo.",
      "Aldio Lisafron mencabut akses moderator Discord dari Rania Putri.",
    ]);
  });

  it("describes roles: created, updated, deleted, given and taken (#696)", () => {
    expect([
      entry("roleCreated", "", "Humas"),
      entry("roleUpdated", "Humas", "Humas Tech League", { detail: "+league.view,+league.manage,-members.view,description,tag:Technical" }),
      entry("roleUpdated", "Humas", "Humas", { detail: "tag:" }),
      entry("roleUpdated", "Humas", "Humas", { detail: "" }),
      entry("roleDeleted", "Humas", "3"), entry("roleDeleted", "Humas", "0"),
      entry("roleAssigned", "", "Humas"), entry("roleRemoved", "Humas", ""),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron membuat peran “Humas”.",
      "Aldio Lisafron mengubah peran “Humas”: mengganti namanya menjadi “Humas Tech League”, menambah izin Lihat Tech League dan Kelola Tech League, mencabut izin Lihat anggota, mengubah deskripsinya, dan membuatnya otomatis untuk Core Team dan BoD Technical.",
      "Aldio Lisafron mengubah peran “Humas”: membuatnya tidak lagi otomatis untuk tag.",
      "Aldio Lisafron menyimpan peran “Humas” tanpa perubahan.",
      "Aldio Lisafron menghapus peran “Humas”, yang dipegang 3 anggota.",
      "Aldio Lisafron menghapus peran “Humas”.",
      "Aldio Lisafron memberi Rania Putri peran “Humas”.",
      "Aldio Lisafron mencabut peran “Humas” dari Rania Putri.",
    ]);
  });

  it("describes staff removing a profile photo", () => {
    expect(accessSentence(entry("photo", "uploaded", "removed"))).toBe("Aldio Lisafron menghapus foto profil Rania Putri.");
  });

  it("describes a profile correction by the fields it changed, without their values (#235)", () => {
    expect(accessSentence(entry("profile", "institutionKind,campus,studyProgram", "institutionKind,campus,studyProgram")))
      .toBe("Aldio Lisafron mengoreksi jenjang (mahasiswa atau siswa), sekolah/kampus, dan jurusan/program studi di profil Rania Putri.");
  });

  it("describes mentors added to and removed from a cohort role", () => {
    const cohort = { name: "GDGoC Catalyst 2026/27", roles: [{ key: "hacker", name: "Hacker" }] };
    expect([entry("cohortMentor", "off", "hacker", { cohort }), entry("cohortMentor", "hacker", "off", { cohort })].map(accessSentence)).toEqual([
      "Aldio Lisafron menjadikan Rania Putri mentor Hacker di GDGoC Catalyst 2026/27.",
      "Aldio Lisafron mencabut Rania Putri dari mentor Hacker di GDGoC Catalyst 2026/27.",
    ]);
  });

  it("reads stored community tags", () => {
    expect([tagLabel("member"), tagLabel("core:Media & Creative"), tagLabel("bod"), tagLabel("unknown")]).toEqual(["Member", "Core Team · Media & Creative", "BoD", "Member"]);
  });

  it("describes participant changes in a program, by oprec name before they sign in", () => {
    const cohort = { name: "GDGoC Catalyst 2026/27", roles: [{ key: "hacker", name: "Hacker" }, { key: "hipster", name: "Hipster" }] };
    expect([
      entry("enrolmentRole", "hacker", "hipster", { cohort }), entry("enrolmentStatus", "active", "withdrawn", { cohort, target: "Citra Dewi" }),
      entry("enrolmentStatus", "withdrawn", "active", { cohort }), entry("enrolmentEmail", "email", "email", { cohort, target: null }),
      entry("enrolmentRole", "hacker", "hustler", { cohort: { name: null, roles: [] } }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron mengubah peran Rania Putri di GDGoC Catalyst 2026/27 dari Hacker menjadi Hipster.",
      "Aldio Lisafron mencatat Citra Dewi mengundurkan diri dari GDGoC Catalyst 2026/27.",
      "Aldio Lisafron mengaktifkan kembali Rania Putri sebagai peserta GDGoC Catalyst 2026/27.",
      "Aldio Lisafron memperbaiki email pendaftaran peserta yang datanya sudah dihapus di GDGoC Catalyst 2026/27.",
      "Aldio Lisafron mengubah peran Rania Putri di program yang sudah dihapus dari hacker menjadi hustler.",
    ]);
  });
});

describe("Lihat sebagai in the log (#801)", () => {
  it("says whom the site was viewed as, for how long, why, and how the view ended", () => {
    const role = { target: null, detail: "role:Admin" };
    expect([
      entry("viewAsStarted", "30", "Tiket #12: pembayaran gagal", { detail: "user" }),
      entry("viewAsStarted", "60", "Cek menu staf", role),
      entry("viewAsStarted", "15", "Cek halaman member", { target: null, detail: "role:" }),
      entry("viewAsEnded", "", "stopped", { detail: "user" }),
      entry("viewAsEnded", "", "expired", role),
      entry("viewAsEnded", "", "revoked", { target: null, detail: "user" }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron melihat situs sebagai Rania Putri selama 30 menit, dengan alasan “Tiket #12: pembayaran gagal”.",
      "Aldio Lisafron melihat situs sebagai peran “Admin” selama 60 menit, dengan alasan “Cek menu staf”.",
      "Aldio Lisafron melihat situs sebagai member tanpa peran selama 15 menit, dengan alasan “Cek halaman member”.",
      "Aldio Lisafron selesai melihat situs sebagai Rania Putri.",
      "Aldio Lisafron selesai melihat situs sebagai peran “Admin” karena waktunya habis.",
      "Aldio Lisafron selesai melihat situs sebagai anggota yang akunnya sudah dihapus karena aksesnya berubah.",
    ]);
  });
});

describe("files opened during a view (#810)", () => {
  it("say whom the site was viewed as, after the open itself", () => {
    expect([
      entry("leagueDocumentDownload", "Bukti pelajar · Bima Siswa, tim “Tim A”", "ktm.jpg", { target: "Bima Siswa", viewing: { detail: "user", target: "Bima Siswa" } }),
      entry("leagueFileDownload", "Tim A", "K7M2Q9XA_SOFTWARE_PROPOSAL.pdf", { viewing: { detail: "role:Humas Tech League", target: null } }),
      entry("leagueWithdrawalDownload", "Pengunduran diri tim · Rania Putri, tim “Tim A”", "surat.pdf", { viewing: { detail: "user", target: null } }),
      entry("leagueDocumentDownload", "Bukti pelajar · Bima Siswa, tim “Tim A”", "ktm.jpg", { viewing: null }),
    ].map(accessSentence)).toEqual([
      "Aldio Lisafron membuka dokumen Tech League: Bukti pelajar · Bima Siswa, tim “Tim A” (ktm.jpg), saat melihat sebagai Bima Siswa.",
      "Aldio Lisafron mengunduh berkas karya tim Tech League “Tim A” (K7M2Q9XA_SOFTWARE_PROPOSAL.pdf), saat melihat sebagai peran “Humas Tech League”.",
      "Aldio Lisafron membuka surat pengunduran diri Tech League: Pengunduran diri tim · Rania Putri, tim “Tim A” (surat.pdf), saat melihat sebagai anggota yang akunnya sudah dihapus.",
      "Aldio Lisafron membuka dokumen Tech League: Bukti pelajar · Bima Siswa, tim “Tim A” (ktm.jpg).",
    ]);
  });
});

describe("Riwayat akses areas (#685)", () => {
  it("puts every change the log can hold in exactly one area", () => {
    const inAreas = Object.values(accessAreaChanges).flat();
    expect(new Set(inAreas).size).toBe(inAreas.length);
    expect([...inAreas].sort()).toEqual(accessChange.members.map((member) => member.value).sort());
  });
});
