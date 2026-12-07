import { memberTagLabel, type MemberType } from "./onboarding";
import { profileFieldsLabel } from "./profile-edit";

export type AccessEntry = {
  change: "role" | "reviewer" | "active" | "memberType" | "assignmentReviewer" | "deleted" | "tagConfirmed" | "tagSelfChanged" | "enrolmentRole" | "enrolmentStatus" | "enrolmentEmail" | "card" | "gatheringHelper" | "techSupportHandler" | "photo" | "cohortMentor" | "cardIssued" | "profile" | "memberOprec" | "memberOprecMessage" | "leaguePaid" | "leaguePaymentsExport" | "leagueFileDownload" | "leagueDocumentReviewer" | "leagueDocumentReview" | "leagueDocumentDownload" | "leagueWithdrawalDecision" | "leagueWithdrawalDownload" | "gogoModerator";
  from: string; to: string; actor: string | null; target: string | null; assignment: { title: string | null } | null;
  cohort?: { name: string | null; roles: { key: string; name: string }[] } | null;
  gathering?: { title: string | null } | null;
};

/** A community tag as the log stores it ("core:Technical") in words ("Core Team · Technical"). */
export function tagLabel(value: string) {
  const [type, ...division] = value.split(":");
  return memberTagLabel((["member", "core", "bod"].includes(type) ? type : "member") as MemberType, division.join(":") || null);
}

/** One log row as a sentence, e.g. "Aldio Lisafron menjadikan Rania Putri admin." Deleted accounts have no name left. */
export function accessSentence(entry: AccessEntry) {
  const actor = entry.actor ?? "Pengurus yang akunnya sudah dihapus";
  const target = entry.target ?? "anggota yang akunnya sudah dihapus";
  const task = entry.assignment?.title ? `tugas “${entry.assignment.title}”` : "tugas yang sudah dihapus";
  const cohort = entry.cohort?.name ?? "program yang sudah dihapus";
  const participant = entry.target ?? "peserta yang datanya sudah dihapus";
  const role = (key: string) => entry.cohort?.roles.find((item) => item.key === key)?.name ?? key;
  switch (entry.change) {
    case "role": return entry.to === "admin" ? `${actor} menjadikan ${target} admin.` : `${actor} menurunkan ${target} dari admin menjadi member.`;
    case "reviewer": return entry.to === "on" ? `${actor} memberi ${target} akses peninjau Apresiasi.` : `${actor} mencabut akses peninjau Apresiasi dari ${target}.`;
    case "active": return entry.to === "deactivated" ? `${actor} menonaktifkan akun ${target}.` : `${actor} mengaktifkan kembali akun ${target}.`;
    case "memberType": return `${actor} mengubah peran komunitas ${target} dari ${tagLabel(entry.from)} menjadi ${tagLabel(entry.to)}.`;
    case "assignmentReviewer": return entry.to === "on" ? `${actor} menunjuk ${target} sebagai penilai ${task}.` : `${actor} mencabut ${target} dari penilai ${task}.`;
    case "tagConfirmed": return `${actor} mengonfirmasi peran komunitas ${target}: ${tagLabel(entry.to)}.`;
    case "tagSelfChanged": return `${target} mengubah peran komunitasnya sendiri dari ${tagLabel(entry.from)} menjadi ${tagLabel(entry.to)}, jadi perlu dikonfirmasi lagi.`;
    case "deleted": return `${actor} menghapus akun ${entry.from === "admin" ? "seorang admin" : "seorang member"} atas permintaannya.`;
    case "enrolmentRole": return `${actor} mengubah peran ${participant} di ${cohort} dari ${role(entry.from)} menjadi ${role(entry.to)}.`;
    case "enrolmentStatus": return entry.to === "withdrawn" ? `${actor} mencatat ${participant} mengundurkan diri dari ${cohort}.` : `${actor} mengaktifkan kembali ${participant} sebagai peserta ${cohort}.`;
    case "enrolmentEmail": return `${actor} memperbaiki email pendaftaran ${participant} di ${cohort}.`;
    case "cohortMentor": return entry.to === "off" ? `${actor} mencabut ${target} dari mentor ${role(entry.from)} di ${cohort}.` : `${actor} menjadikan ${target} mentor ${role(entry.to)} di ${cohort}.`;
    case "gatheringHelper": {
      const gathering = entry.gathering?.title ? `kegiatan “${entry.gathering.title}”` : "kegiatan yang sudah dihapus";
      return entry.to === "on" ? `${actor} menunjuk ${target} sebagai penjaga pintu ${gathering}.` : `${actor} mencabut ${target} dari penjaga pintu ${gathering}.`;
    }
    case "techSupportHandler": return entry.to === "on" ? `${actor} memberi ${target} akses antrean Tech Support.` : `${actor} mencabut akses antrean Tech Support dari ${target}.`;
    case "photo": return `${actor} menghapus foto profil ${target}.`;
    case "profile": return `${actor} mengoreksi ${profileFieldsLabel(entry.to)} di profil ${target}.`;
    case "cardIssued": return entry.from === "none" ? `${actor} menerbitkan kartu anggota ${target} dengan nomor ${entry.to}.` : `${actor} menerbitkan kartu anggota ${target} untuk tahun chapter ini dengan nomor ${entry.to} (sebelumnya ${entry.from}).`;
    case "card": return entry.to === "revoked" ? `${actor} memblokir kartu anggota ${target}.` : `${actor} membuka blokir kartu anggota ${target}.`;
    case "memberOprec": return entry.to === "open" ? `${actor} membuka oprec member.` : `${actor} menutup oprec member.`;
    case "memberOprecMessage": return entry.to ? `${actor} mengubah pesan oprec member menjadi “${entry.to}”.` : `${actor} menghapus pesan oprec member.`;
    case "leaguePaid": return `${actor} menandai tim Tech League “${entry.from}” lunas lewat transfer bank, dengan alasan “${entry.to}”.`;
    case "leaguePaymentsExport": return `${actor} mengunduh CSV pembayaran Tech League (${entry.to} baris).`;
    case "leagueFileDownload": return `${actor} mengunduh berkas karya tim Tech League “${entry.from}” (${entry.to}).`;
    case "leagueDocumentReviewer": return entry.to === "on" ? `${actor} memberi ${target} akses pemeriksa dokumen Tech League.` : `${actor} mencabut akses pemeriksa dokumen Tech League dari ${target}.`;
    case "leagueDocumentReview": return entry.to === "accepted" ? `${actor} menerima dokumen Tech League: ${entry.from}.` : `${actor} meminta ulang dokumen Tech League: ${entry.from}, dengan alasan “${entry.to.replace(/^again: /, "")}”.`;
    case "leagueDocumentDownload": return `${actor} membuka dokumen Tech League: ${entry.from} (${entry.to}).`;
    case "leagueWithdrawalDecision": return entry.to === "confirmed" ? `${actor} mengonfirmasi pengunduran diri Tech League: ${entry.from}.` : `${actor} menolak pengunduran diri Tech League: ${entry.from}, dengan alasan “${entry.to.replace(/^refused: /, "")}”.`;
    case "leagueWithdrawalDownload": return `${actor} membuka surat pengunduran diri Tech League: ${entry.from} (${entry.to}).`;
    case "gogoModerator": return entry.to === "on" ? `${actor} menjadikan ${target} moderator Discord, yang mengelola Gogo.` : `${actor} mencabut akses moderator Discord dari ${target}.`;
  }
}
