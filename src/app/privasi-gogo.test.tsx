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
    { says: "where Gogo reads and why a bystander's message can reach the model", patterns: [
      /channel yang dipilih GDGoC IPB untuknya dan di thread di dalamnya/, /meski kamu tidak pernah me-mention atau membalas Gogo/, /fitur obrolan lewat DM mati/,
    ] },
    { says: "what DeepSeek receives through ExosAI for answers and optional triage", patterns: [
      /DeepSeek V4\.1 Flash lewat ExosAI/, /tidak mencari di internet/, /nama tampilan penulisnya/,
      /12 tanya jawab dengan Gogo dan 30 pesan terakhir/, /hingga 5 pesanmu yang beruntun/, /berapa pun umurnya/,
      /secara bawaan Gogo hanya menanggapi mention dan balasan untuknya/, /DeepSeek memutuskan apakah Gogo perlu menjawab/,
      /hingga 10 pesan sebelumnya/, /tanpa gambar, info website, atau catatan memori/,
    ] },
    { says: "which additional messages can reach ExosAI and where the answer can continue", patterns: [
      /hingga 20 pesan sebelum pertanyaanmu di channel atau thread yang sama, paling banyak dua kali per jawaban/,
      /bisa lebih lama dari 24 jam/, /Hasilnya ikut dikirim ke ExosAI/, /membuka thread publik/,
    ] },
    { says: "which images reach ExosAI, what is not masked and what Gogo never sends or keeps", patterns: [
      /ke ExosAI paling banyak 4 gambar dalam ukuran kecil, termasuk stiker dan GIF/, /hanya dari pesan yang sedang dijawab/,
      /kalau kamu membalas Gogo atau pesanmu sendiri, dari pesan yang kamu balas/, /Video tidak pernah dikirim/, /Gogo tidak menyimpan gambar/,
      /tidak bisa menyamarkan data di dalam gambar/,
    ] },
    { says: "what stays in memory, what is saved and when it is deleted", patterns: [
      /hanya ada di memori Gogo/, /dihapus otomatis setelah 24 jam/, /paling lama 30 detik/, /Tanda itu tidak dikirim ke ExosAI/,
    ] },
    { says: "what identifies a speaker and what is masked or withheld", patterns: [
      /ID pengguna Discord, bukan nama tampilan/, /tidak menyimpan username, daftar peran, atau profil Discord dalam riwayat/,
      /ID pengguna Discord tidak dikirim ke ExosAI/, /menyamarkan email, nomor telepon/, /termasuk di nama tampilan/,
    ] },
    { says: "how Gogo learns during answers, selects facts for ExosAI and forgets them", patterns: [
      /Gogo tidak belajar dari DM dan saat ini tidak membaca ulang obrolan secara berkala/, /Pengurus juga bisa mengajarkan fakta resmi/,
      /Untuk fakta dari member, Gogo tidak menyimpan siapa yang menyampaikannya/, /mengirim ke ExosAI semua aturan/, /sampai totalnya 80 fakta/,
      /Sebuah fakta dihapus 90 hari setelah terakhir dipakai Gogo/, /fakta yang ingin kamu hapus/,
      /Gogo menyimpan ID pengguna Discord member yang diizinkan/, /Gogo mencatat ID pengguna Discord-mu selama 90 hari/,
    ] },
    { says: "what staff see on the dashboard, what the site never receives, and how long it keeps its records (#406)", patterns: [
      /bisa melihat semua fakta dan aturan/, /mengirim permintaan ke ExosAI/, /Website tidak menerima isi obrolan/, /Hitungan ini disimpan 90 hari/,
      /catatan itu disimpan setahun/, /Catatan Memori Gogo milik member tidak pernah dikirim ke website/,
    ] },
    { says: "when the asker's optional note reaches ExosAI, who can read it and when it is deleted", patterns: [
      /Memori Gogo bersifat opsional dan secara bawaan mati/, /ikut dikirim ke ExosAI hanya saat Gogo menjawab pesanmu sendiri/,
      /Catatan tidak ikut saat Gogo menimbang pesan atau menjawab orang lain/, /berasal dari DM tidak ikut dikirim/,
      /Tidak ada perintah pengurus yang bisa membacanya/, /Catatan dihapus 90 hari setelah kamu terakhir mengobrol dengan Gogo/, /\/memori hapus/,
    ] },
    { says: "how ExosAI's API records differ from the unnamed model host's possible retention and training", patterns: [
      /ExosAI tidak menyimpan pesan dan jawaban yang lewat API dan tidak menjual data/, /model, jumlah token, biaya, status, dan waktu respons/,
      /ExosAI tidak menyebutkan siapa penyedia untuk model ini/, /bisa menyimpan pesan atau memakainya untuk melatih model sesuai aturannya sendiri/,
      /Jangan kirim data pribadi atau hal rahasia di channel Gogo/,
    ] },
    { says: "that memory text goes to Voyage AI, which neither trains on it nor keeps it, and what never does (gdgoc-bot#159)", patterns: [
      /ke Voyage AI, perusahaan di Amerika Serikat/, /Voyage AI tidak memakai teks itu untuk melatih model dan tidak menyimpannya/,
      /Catatan Memori Gogo milik member dan data akun tidak pernah dikirim ke Voyage AI/,
    ] },
  ])("says $says", ({ patterns }) => {
    const text = gogoSection().textContent!;
    for (const pattern of patterns) expect(text).toMatch(pattern);
  });

  it("lists ExosAI alongside the separate community memory search service", () => {
    render(<PrivacyPage />);
    const storage = screen.getByRole("heading", { level: 2, name: "Penyimpanan dan layanan" }).closest("section")!;
    expect(storage.textContent).toMatch(/obrolan Gogo melalui ExosAI, dan pencarian di ingatan komunitas Gogo melalui Voyage AI/);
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
