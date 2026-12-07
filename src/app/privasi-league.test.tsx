import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

const section = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section")!.textContent!;

/** The Tech League's data on /privasi (#458, #459, #461, #180, #520): what is kept, who sees it, who processes it, and for how long. */
describe("/privasi: Tech League", () => {
  it.each([
    { says: "what the participant profile holds, and that it is not a membership", patterns: [
      /nama lengkap/, /Kami tidak menanyakan tempat tinggal, nomor telepon, atau Instagram-mu/, /tidak menjadikanmu member/,
    ] },
    { says: "who sees the profile, when it is deleted, and that it goes with the account", patterns: [
      /Rekan setim melihat namamu, tanpa isian lain dan tanpa email/, /Pemilik dan admin GDGoC IPB bisa melihat seluruh profil peserta/,
      /Profil peserta musim 2026\/27 dihapus pada 30 Juni 2027/, /Saat akunmu dihapus, profil pesertamu ikut terhapus/,
    ] },
    { says: "what a captain's removal keeps on the removed member's profile, and when it goes (#672)", patterns: [
      /kapten juga bisa mengeluarkan anggota: kode undangan lalu diganti, dokumen pendaftaran anggota itu ikut terhapus/,
      /kami mencatat nama tim, nama kapten, dan kapan ia dikeluarkan/, /Catatan itu terhapus saat ia membentuk atau bergabung ke tim lagi, atau bersama profil pesertanya/,
    ] },
    { says: "what a captain's request to remove a member of a registered team keeps, and who sees its reason (#672, D28)", patterns: [
      /atau kapten meminta panitia mengeluarkan seorang anggota, surat pernyataan bertanda tangan/,
      /Alasan yang ditulis kapten untuk mengeluarkan anggota disimpan bersama pengajuannya dan hanya terlihat oleh kapten itu serta pemilik dan admin GDGoC IPB/,
      /anggota yang bersangkutan hanya melihat bahwa ada pengajuan yang menunggu keputusan/, /dengan catatan yang sama di profil pesertanya/,
    ] },
    { says: "what registering a team keeps", patterns: [/gelombang pendaftaran dan biaya yang terkunci untuk tim, siapa yang mendaftarkan dan kapan/] },
    { says: "what goes to Ngonlenin for payment, and what never reaches the chapter (#461)", patterns: [
      /Ngonlenin \(ngonlenin\.id\)/, /tidak ada data anggota lain/, /kami tidak menerima nomor rekening, kartu, atau saldo dompet digitalmu/,
    ] },
    { says: "where the team's works are kept, who can open them, and that they outlive a member's account (#180)", patterns: [
      /penyimpanan privat di Cloudflare R2/, /tautan unduhan sementara yang kami buat untuk anggota tim itu atau panitia/,
      /setiap unduhan mereka tercatat di riwayat akses/, /tetap tersimpan saat akun salah satu anggotanya dihapus/,
    ] },
    { says: "that every save of the works is kept, unsaved uploads too, and that only the committee sees the history (#180)", patterns: [
      /setiap kali karya dikumpulkan atau diubah: isinya saat itu, waktunya, siapa yang menyimpannya, dan nomor tanda terimanya/,
      /Berkas yang sudah diunggah tetapi tidak jadi disimpan sebagai karya tetap ada di penyimpanan itu/, /riwayat perubahannya hanya bisa dilihat panitia/,
    ] },
    { says: "what the registration documents are, who can open them, and when they are deleted (#520)", patterns: [
      /bukti pelajar atau mahasiswa aktif/, /bukti unggahan twibbon/, /hanya bisa dibuka lewat tautan unduhan sementara oleh anggota yang bersangkutan, kapten timnya, dan pemeriksa dokumen/,
      /Rekan setim lain hanya melihat statusnya/, /setiap unduhan dan keputusan pemeriksa tercatat di riwayat akses/,
      /Dokumenmu dihapus saat kamu keluar dari tim atau akunmu dihapus, dan sisanya dihapus pada 30 Juni 2027/,
      // The withdrawal statement (#589): what it is, who opens it, and when it goes.
      /surat pernyataan bertanda tangan yang diunggah \(PDF\)/, /hanya bisa dibuka oleh pengunggahnya serta pemilik dan admin GDGoC IPB/, /Surat dari pengajuan yang kamu batalkan dihapus; surat lainnya dihapus pada 30 Juni 2027/,
    ] },
  ])("says $says", ({ patterns }) => {
    render(<PrivacyPage />);
    const text = section("Tech League");
    for (const pattern of patterns) expect(text).toMatch(pattern);
  });

  it("lists Ngonlenin among the services, and the league's data among what can be deleted", () => {
    render(<PrivacyPage />);
    expect(section("Penyimpanan dan layanan")).toMatch(/pembayaran Tech League melalui Ngonlenin/);
    expect(section("Mengubah atau menghapus data")).toMatch(/profil peserta Tech League/);
  });
});
