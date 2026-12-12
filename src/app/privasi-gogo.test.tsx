import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "@/lib/community";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

function gogoSection() {
  render(<PrivacyPage />);
  return screen.getByRole("heading", { level: 2, name: "Bot Discord Gogo" }).closest("section")!;
}

/** The chapter's Discord bot on /privasi (#260): what it reads and keeps, who processes it, and whom to ask. */
describe("/privasi: Bot Discord Gogo", () => {
  it.each([
    { says: "where Gogo reads, messages that don't mention it included (gdgoc-bot #92)", patterns: [
      /channel yang dipilih GDGoC IPB untuknya/, /DM jika fitur itu dinyalakan/, /membaca semua pesan, termasuk yang tidak me-mention/,
    ] },
    { says: "that Anthropic's Claude decides and answers, and what reaches it for each (gdgoc-bot #86, #92)", patterns: [
      /Claude, model bahasa dari Anthropic, perusahaan di Amerika Serikat/, /nama tampilan penulisnya/,
      /Untuk menimbang pesan yang tidak me-mention-nya, Gogo mengirim ke Anthropic/, /pesan dari orang yang belum pernah mengobrol dengan Gogo juga ikut terkirim/,
      /Untuk menjawab, Gogo mengirim pesan itu/,
    ] },
    { says: "which images go to Anthropic, that videos don't, and that none are kept (gdgoc-bot #110)", patterns: [
      /Gambar, stiker, dan GIF juga ikut dikirim ke Anthropic/, /Video tidak pernah dikirim\. Gambar tidak disimpan/,
    ] },
    { says: "what it keeps, where and for how long", patterns: [
      /hanya ada di memori Gogo/, /disimpan di server Gogo paling lama 24 jam/, /Tanda itu hanya ada di memori, paling lama 30 detik/,
    ] },
    { says: "that the Discord user ID stays on Gogo's server, and that usernames, roles and profiles are never kept", patterns: [
      /ID pengguna Discord hanya disimpan di server Gogo sendiri/, /tidak pernah menyimpan atau mengirim username, peran, atau profil Discord/, /disamarkan, termasuk di nama tampilan/,
    ] },
    { says: "what the community memory learns and from where, what it never keeps, and how long it keeps it (gdgoc-bot #118)", patterns: [
      /dikirim ke Anthropic tanpa nama penulisnya/, /Gogo tidak belajar dari DM/, /Gogo tidak menyimpan siapa yang mengatakan sebuah fakta/,
      /Sebuah fakta dihapus 90 hari setelah terakhir dipakai Gogo/, /fakta yang ingin kamu hapus/,
      /Gogo menyimpan ID pengguna Discord member yang diizinkan/, /Gogo mencatat ID pengguna Discord-mu selama 90 hari/,
    ] },
    { says: "what staff see on the dashboard, what the site never receives, and how long it keeps its records (#406)", patterns: [
      /Pemilik dan admin GDGoC IPB bisa melihat semua fakta dan aturan/, /Website tidak menerima isi pesan/, /Hitungan ini disimpan 90 hari/,
      /catatan itu disimpan setahun/, /Catatan Memori Gogo milik member tetap hanya di server Gogo/,
    ] },
    { says: "that Memori Gogo is off by default, when it reaches Anthropic, who can read it and when it is deleted (gdgoc-bot #100)", patterns: [
      /Memori Gogo bersifat opsional dan secara bawaan mati/, /ikut dikirim ke Anthropic hanya saat Gogo menjawab pesanmu sendiri/,
      /Tidak ada perintah pengurus yang bisa membacanya/, /Catatan dihapus 90 hari setelah kamu terakhir mengobrol dengan Gogo/, /\/memori hapus/,
    ] },
    { says: "how long Anthropic keeps messages, that it doesn't train on them by default, and the flagged exception", patterns: [
      /Anthropic menghapus pesan yang diterimanya beserta jawabannya dalam 30 hari/, /secara bawaan tidak memakainya untuk melatih model/, /dapat disimpan hingga 2 tahun/,
    ] },
    { says: "that Gogo may move to Google's Gemini for a while, and what reaches Google then and what doesn't (gdgoc-bot #69)", patterns: [
      /memindahkan Gogo sementara ke Gemini, model bahasa dari Google/, /lalu kembali ke Anthropic begitu bisa dipakai lagi/,
      /Gogo hanya mengirim pesan ke Google saat ada yang me-mention atau membalasnya, atau mengirim DM kepadanya/, /pesan lain tidak ditimbang, dan Gogo tidak ikut menimpali/,
      /Gambar, stiker, dan GIF tidak dikirim ke Google/, /Catatan Memori Gogo dan ingatan komunitas juga tidak dikirim/,
    ] },
    { says: "that Google uses what it gets on the free tier to improve its products, and people may review it", patterns: [
      /Google memakai pesan yang diterimanya beserta jawabannya untuk menyediakan, meningkatkan, dan mengembangkan produk/,
      /Peninjau manusia dari Google juga bisa membaca/, /tidak menyebutkan berapa lama Google menyimpannya/,
    ] },
    { says: "that memory text goes to Voyage AI, which neither trains on it nor keeps it, and what never does (gdgoc-bot#159)", patterns: [
      /ke Voyage AI, perusahaan di Amerika Serikat/, /Voyage AI tidak memakai teks itu untuk melatih model dan tidak menyimpannya/,
      /Catatan Memori Gogo milik member dan data akun tidak pernah dikirim ke Voyage AI/,
    ] },
  ])("says $says", ({ patterns }) => {
    const text = gogoSection().textContent!;
    for (const pattern of patterns) expect(text).toMatch(pattern);
  });

  it("points questions and deletion requests to the page's Instagram contact", () => {
    const section = gogoSection();
    expect(section.textContent).toMatch(/dihapus sebelum 24 jam\? Hubungi @gdgoc\.ipb/);
    expect(section.textContent).toMatch(/ngobrol saja di channel lain, yang tidak dibaca Gogo/);
    // Every contact link in the section, the community memory's included, is the page's Instagram.
    for (const link of within(section).getAllByRole("link", { name: "@gdgoc.ipb" })) expect(link.getAttribute("href")).toBe(communityLinks.instagram);
  });

  it("follows the copywriting rules: no em dash, and no full stop at the end of a paragraph", () => {
    const paragraphs = Array.from(gogoSection().querySelectorAll("p"), (p) => p.textContent!.trim());
    expect(paragraphs.length).toBeGreaterThan(0);
    for (const paragraph of paragraphs) {
      expect(paragraph).not.toMatch(/—/);
      expect(paragraph).not.toMatch(/\.$/);
    }
  });
});
