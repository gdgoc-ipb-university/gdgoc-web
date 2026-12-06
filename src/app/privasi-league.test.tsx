import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

const section = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section")!.textContent!;

/** The Tech League participant profile (#458, PRD 8.2 and section 10), described before sign-up opens. */
describe("/privasi: Tech League", () => {
  it("says what the participant profile holds and asks, and that it is not a membership", () => {
    render(<PrivacyPage />);
    const text = section("Tech League");
    expect(text).toMatch(/Tech League terbuka untuk siapa pun, member GDGoC IPB atau bukan/);
    expect(text).toMatch(/nama lengkap, apakah kamu mahasiswa atau siswa SMA\/SMK, kampus atau sekolah, serta program studi atau jurusan/);
    expect(text).toMatch(/Kami tidak menanyakan tempat tinggal, nomor telepon, atau Instagram-mu/);
    expect(text).toMatch(/tidak menjadikanmu member, tidak memasukkanmu ke daftar atau hitungan member, dan tidak memberimu kartu anggota atau peran Discord/);
    expect(text).toMatch(/isiannya diambil dari profil member-mu untuk kamu periksa; setelah disimpan, keduanya terpisah/);
  });

  it("says who sees it, how long it is kept, and how it goes", () => {
    render(<PrivacyPage />);
    const text = section("Tech League");
    expect(text).toMatch(/Rekan setim melihat namamu, tanpa isian lain dan tanpa email/);
    expect(text).toMatch(/Pemilik dan admin GDGoC IPB bisa melihat seluruh profil peserta/);
    expect(text).toMatch(/Profil peserta musim 2026\/27 dihapus pada 30 Juni 2027/);
    expect(text).toMatch(/Saat akunmu dihapus, profil pesertamu ikut terhapus/);
    // "Daftar" (#459): what it keeps, and that payment is described before it opens.
    expect(text).toMatch(/Kapten mendaftarkan tim dengan tombol Daftar di halaman Tech League/);
    expect(text).toMatch(/gelombang pendaftaran dan biaya yang terkunci untuk tim, siapa yang mendaftarkan dan kapan, dan kapan kapten menyatakan timnya sudah membaca Syarat Penggunaan, juga guidebook jika sudah terbit saat itu/);
    expect(text).toMatch(/Seluruh anggota tim melihat gelombang, biaya, dan batas bayar timnya/);
    // Payment through Ngonlenin (#461): what is sent, what comes back, and who sees it; once it opens, with no date (#502).
    expect(text).toMatch(/Begitu pembayaran dibuka, kapten membayar biaya pendaftaran di Dashboard Peserta lewat Ngonlenin \(ngonlenin\.id\)/);
    expect(text).not.toMatch(/10 Desember/);
    expect(text).toMatch(/kami mengirim ke Ngonlenin hanya jumlah yang dibayar, cara bayar dan banknya, nama dan email kapten, nomor referensi pembayaran dari kami, dan alamat halaman Tech League untuk kembali setelah membayar; tidak ada data anggota lain/);
    expect(text).toMatch(/kami tidak menerima nomor rekening, kartu, atau saldo dompet digitalmu/);
    expect(text).toMatch(/Kode bayar hanya terlihat oleh kapten/);
    expect(text).toMatch(/setiap pencatatan lunas oleh panitia dan setiap unduhan tercatat di riwayat akses/);
    expect(section("Penyimpanan dan layanan")).toMatch(/pembayaran Tech League melalui Ngonlenin/);
    expect(section("Penyimpanan dan layanan")).toMatch(/profil peserta dan tim Tech League/);
    expect(section("Mengubah atau menghapus data")).toMatch(/profil peserta Tech League, data peserta program/);
  });

  it("says where the team's works are kept and who can open them (#180)", () => {
    render(<PrivacyPage />);
    const text = section("Tech League");
    expect(text).toMatch(/Begitu pengumpulan karya dibuka, kapten tim yang sudah terdaftar mengumpulkan karya timnya di Dashboard Peserta/);
    expect(text).toMatch(/Berkas diunggah langsung dari browser ke penyimpanan privat di Cloudflare R2, terpisah dari salinan cadangan database/);
    expect(text).toMatch(/hanya bisa dibuka lewat tautan unduhan sementara yang kami buat untuk anggota tim itu atau panitia/);
    expect(text).toMatch(/nama, ukuran, jenis, dan sidik SHA-256 setiap berkas/);
    expect(text).toMatch(/Seluruh anggota tim melihat draf dan karya yang dikumpulkan timnya/);
    expect(text).toMatch(/setiap unduhan mereka tercatat di riwayat akses/);
    expect(text).toMatch(/Karya adalah milik tim, jadi tetap tersimpan saat akun salah satu anggotanya dihapus/);
    expect(text).not.toMatch(/21 Desember/);
  });
});
