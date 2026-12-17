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
    { says: "that Gemini 4 decides and answers through Hermes on the Ultra plan, and what reaches Google for each (gdgoc-bot #231, #239)", patterns: [
      /Gemini 4, model bahasa dari Google, perusahaan di Amerika Serikat/,
      /lewat Hermes Agent, aplikasi dari Nous Research yang berjalan di server GDGoC IPB sendiri, dengan paket Google AI Ultra/,
      /nama tampilan penulisnya/,
      /Untuk menimbang pesan yang tidak me-mention-nya, Gogo mengirim ke Google pesan itu beserta hingga 10 pesan sebelumnya/,
      /pesan dari orang yang belum pernah mengobrol dengan Gogo juga ikut terkirim/,
      /Untuk menjawab, Gogo mengirim pesan itu beserta instruksi Gogo, info publik dari website, dan obrolan terbaru/,
    ] },
    { says: "that notes, community memory and tool results can reach Google for an answer, and that there is no web search (ADR 0032)", patterns: [
      /mengirim ke Google catatan Memori Gogo milik penanya, ingatan komunitas, dan hasil alat yang dipakainya/,
      /Lewat Hermes, Gogo tidak mencari di web/,
    ] },
    { says: "which images go to Google, that videos don't, and that the bot keeps none (gdgoc-bot #110)", patterns: [
      /Gambar, stiker, dan GIF juga ikut dikirim ke Google/, /Video tidak pernah dikirim\. Bot Gogo tidak menyimpan gambar/,
    ] },
    { says: "what it keeps, where and for how long, Hermes's copies included (gdgoc-bot #237)", patterns: [
      /hanya ada di memori Gogo/, /disimpan di server Gogo paling lama 24 jam/, /Tanda itu hanya ada di memori, paling lama 30 detik/,
      /Hermes menyimpan salinan jawaban Gogo paling lama 7 hari dan salinan gambar yang diterimanya paling lama satu jam, lalu menghapusnya/,
    ] },
    { says: "what Google's Unpaid Services terms allow for Ultra plan requests, and their age requirement", patterns: [
      /paket Google AI Ultra di aplikasi seperti Hermes mengikuti ketentuan Gemini API untuk layanan tidak berbayar \(Unpaid Services\)/,
      /Google bisa mencatat pesan, panggilan alat, dan jawaban, lalu memakainya untuk menyediakan, meningkatkan, dan mengembangkan produk serta model pembelajaran mesinnya/,
      /Peninjau manusia bisa membaca/, /tidak menyebutkan berapa lama Google menyimpannya/,
      /penggunanya harus berusia 18 tahun ke atas/,
      /jangan tulis atau kirim gambar berisi data pribadi atau hal rahasia/,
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
    { says: "that Memori Gogo is off by default, when it reaches the provider, who can read it and when it is deleted (gdgoc-bot #100)", patterns: [
      /Memori Gogo bersifat opsional dan secara bawaan mati/, /ikut dikirim ke penyedia model bahasa Gogo hanya saat Gogo menjawab pesanmu sendiri/,
      /Tidak ada perintah pengurus yang bisa membacanya/, /Catatan dihapus 90 hari setelah kamu terakhir mengobrol dengan Gogo/, /\/memori hapus/,
    ] },
    { says: "that ExosAI answers the same turn, with the same content, when Hermes can't (ADR 0032)", patterns: [
      /Kalau Hermes tidak bisa menjawab, misalnya karena login Google perlu diperbarui, kuota bulanan paket sudah habis, uji coba Google untuk paket ini sudah berakhir/,
      /giliran yang sama dijawab oleh DeepSeek V4\.1 Flash lewat ExosAI, yang menerima isi yang sama, termasuk gambar, catatan Memori Gogo, dan ingatan komunitas/,
    ] },
    { says: "which providers GDGoC IPB can switch Gogo to for a while, and what Anthropic and the Gemini free tier get", patterns: [
      /memindahkan Gogo sementara sepenuhnya ke ExosAI, ke Claude dari Anthropic, atau ke Gemini lewat layanan gratis Gemini API/,
      /Kalau Gogo dipindahkan ke Claude, Anthropic menghapus pesan yang diterimanya beserta jawabannya dalam 30 hari/,
      /secara bawaan tidak memakainya untuk melatih model/, /dapat disimpan hingga 2 tahun/,
      /layanan gratis Gemini API, Gogo hanya mengirim teks ke Google, tanpa gambar, catatan Memori Gogo, atau ingatan komunitas/,
    ] },
    { says: "that the model may weigh unaddressed messages before Gogo joins in, and how members can pause chime-ins (#860)", patterns: [
      /ikut menimpali dengan balasan atau reaksi emoji/, /batas harian terpisah untuk menimbang pesan dan ikut menimpali/,
      /Gogo hanya bisa ikut menimpali tanpa dipanggil kalau pengaturan layanan dan channel mengizinkannya/,
      /selama satu jam di channel atau thread itu, kirim "Gogo diam dulu" sebagai pesan tersendiri/,
      /tetap bisa membaca dan mengirim pesan untuk ditimbang serta menjawab kalau dipanggil/,
    ] },
    { says: "what ExosAI records and why its policy doesn't cover external services", patterns: [
      /ExosAI menyatakan tidak menyimpan pesan dan jawaban yang lewat API langsung/, /mencatat data pemakaian seperti model, jumlah token, dan waktu respons/,
      /Layanan lain yang dilibatkan ExosAI .*bisa punya aturan sendiri soal penyimpanan data dan pemakaiannya untuk meningkatkan model/,
    ] },
    { says: "that memory text goes to Voyage AI, which neither trains on it nor keeps it, and what never does (gdgoc-bot#159)", patterns: [
      /ke Voyage AI, perusahaan di Amerika Serikat/, /Voyage AI tidak memakai teks itu untuk melatih model dan tidak menyimpannya/,
      /Catatan Memori Gogo milik member dan data akun tidak pernah dikirim ke Voyage AI/,
    ] },
  ])("says $says", ({ patterns }) => {
    const text = gogoSection().textContent!;
    for (const pattern of patterns) expect(text).toMatch(pattern);
  });

  it("no longer names Claude as the usual model or Anthropic as the only provider (#901)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/Biasanya, keputusan dan jawaban Gogo dibuat oleh Claude/);
    expect(text).not.toMatch(/dikirim ke Anthropic hanya saat Gogo menjawab pesanmu sendiri/);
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
