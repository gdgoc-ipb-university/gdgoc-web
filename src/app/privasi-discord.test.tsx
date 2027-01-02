import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

const section = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section")!.textContent!;

/** Discord for Tech League participants and what Gogo can look up by Discord ID (#630, #450). */
describe("/privasi: Discord roles and Gogo's look-ups", () => {
  it("says participants link from Dashboard Peserta, that it is optional, and which roles come and go with the team", () => {
    render(<PrivacyPage />);
    const discord = section("Discord");
    for (const pattern of [
      /bagi peserta Tech League, member atau bukan, dari Status Tim di Dashboard Peserta/, /Ikut Tech League tidak memerlukannya, termasuk bagi peserta yang masih siswa/,
      /Member dan Verified selama akunmu aktif dan perkenalanmu selesai/, /peran Tech League dan peran kategori lombamu/,
      /dicabut saat kamu keluar atau dikeluarkan dari tim, pengunduran dirimu atau timmu dikonfirmasi panitia, atau akunmu dihapus/,
      /Peserta yang bukan member tidak mendapat Member atau Verified/, /Putuskan di halaman Profil atau Status Tim/,
      /memecahkan tugas flag “Join our Discord server!”, kamu mendapat peran Flag Hunter/,
    ]) expect(discord).toMatch(pattern);
    expect(section("Tech League")).toMatch(/tidak memberimu kartu anggota atau peran member di Discord/);
  });

  it("says what Gogo reads about one linked account, where it may use it, and that it gets nothing else", () => {
    render(<PrivacyPage />);
    const gogo = section("Bot Discord Gogo");
    for (const pattern of [
      /hanya bisa menanyakan satu akun Discord yang terhubung ke website/, /tidak pernah mendapat daftar member atau peserta/,
      /apakah akunnya terhubung, apakah pemiliknya member GDGoC IPB, dan kategori tim Tech League-nya musim ini/,
      /nama lengkap dan program yang diikutinya, yang boleh dipakainya di channel/, /hanya boleh dipakai Gogo di DM dengan member itu/,
      /tidak terhubung, dinonaktifkan, atau sudah dihapus, Gogo tidak mendapat apa pun/, /tidak bisa melihat email, isi kiriman tugas, nilai, masukan penilai/,
    ]) expect(gogo).toMatch(pattern);
  });
});
