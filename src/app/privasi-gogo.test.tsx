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
    { says: "that GPT decides and answers through Hermes on the Codex seat, with the workspace owner's agreement, and what reaches OpenAI for each (#920)", patterns: [
      /GPT \(gpt-6\.2-sol\), model bahasa dari OpenAI, perusahaan di Amerika Serikat/,
      /lewat Hermes Agent, aplikasi dari Nous Research yang berjalan di server GDGoC IPB sendiri, yang masuk ke akun Codex di sebuah workspace ChatGPT Business milik orang lain, dengan persetujuan pemilik workspace itu/,
      /Akun yang sama juga dipakai untuk Gambar buatan Gogo dan Pencarian web Gogo/,
      /nama tampilan penulisnya/,
      /Untuk menimbang pesan yang tidak me-mention-nya, Gogo mengirim ke OpenAI pesan itu beserta hingga 10 pesan sebelumnya/,
      /pesan dari orang yang belum pernah mengobrol dengan Gogo juga ikut terkirim/,
      /Untuk menjawab, Gogo mengirim pesan itu beserta instruksi Gogo, info publik dari website, dan obrolan terbaru/,
    ] },
    { says: "that notes, community memory and tool results, web search results included, can reach OpenAI for an answer (ADR 0032, gdgoc-bot ADR 0034)", patterns: [
      /mengirim ke OpenAI catatan Memori Gogo milik penanya, ingatan komunitas, dan hasil alat yang dipakainya/,
      /Kalau Gogo mencari di web, jawaban dan tautan sumber dari pencarian itu juga dikirim ke OpenAI sebagai hasil alat/,
    ] },
    { says: "which images go to OpenAI, that videos don't, and that the bot keeps none (gdgoc-bot #110)", patterns: [
      /Gambar, stiker, dan GIF juga ikut dikirim ke OpenAI/, /Video tidak pernah dikirim\. Bot Gogo tidak menyimpan gambar/,
    ] },
    { says: "what it keeps, where and for how long, Hermes's copies included (gdgoc-bot #237)", patterns: [
      /hanya ada di memori Gogo/, /disimpan di server Gogo paling lama 24 jam/, /Tanda itu hanya ada di memori, paling lama 30 detik/,
      /Hermes menyimpan salinan jawaban Gogo paling lama 7 hari dan salinan gambar yang diterimanya paling lama satu jam, lalu menghapusnya/,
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
      /Kalau Hermes tidak bisa menjawab, misalnya karena login Codex perlu diperbarui, batas pemakaian akun Codex itu, yang juga dipakai untuk gambar dan pencarian web, sudah habis/,
      /giliran yang sama dijawab oleh DeepSeek V4\.1 Flash lewat ExosAI, yang menerima isi yang sama, termasuk gambar, catatan Memori Gogo, dan ingatan komunitas/,
    ] },
    { says: "which providers GDGoC IPB can switch Gogo to for a while, and what Anthropic and the Gemini free tier get", patterns: [
      /memindahkan Gogo sementara sepenuhnya ke ExosAI, ke Claude dari Anthropic, atau ke Gemini lewat layanan gratis Gemini API/,
      /Kalau Gogo dipindahkan ke Claude, Anthropic menghapus pesan yang diterimanya beserta jawabannya dalam 30 hari/,
      /secara bawaan tidak memakainya untuk melatih model/, /dapat disimpan hingga 2 tahun/,
      /layanan gratis Gemini API, Gogo hanya mengirim teks ke Google, tanpa gambar, catatan Memori Gogo, atau ingatan komunitas/,
      /Di layanan gratis itu, Google memakai pesan dan jawaban untuk meningkatkan produk dan teknologi pembelajaran mesinnya/,
      /Peninjau manusia bisa membaca/, /Ketentuan Gemini API tidak menyebutkan berapa lama Google menyimpannya/,
    ] },
    { says: "that the model may weigh unaddressed messages before Gogo joins in, and how members can pause chime-ins (#860)", patterns: [
      /ikut menimpali dengan balasan atau reaksi emoji/, /batas harian terpisah untuk menimbang pesan dan ikut menimpali/,
      /Gogo hanya bisa ikut menimpali tanpa dipanggil kalau pengaturan layanan dan channel mengizinkannya/,
      /selama satu jam di channel atau thread itu, kirim "Gogo diam dulu" sebagai pesan tersendiri/,
      /tetap bisa membaca dan mengirim pesan untuk ditimbang serta menjawab kalau dipanggil/,
    ] },
    { says: "that Gogo makes images with GPT Image through Hermes on a Codex seat, with the workspace owner's agreement, and the caps (gdgoc-bot #247, #251)", patterns: [
      /Gogo juga bisa membuat gambar/, /GPT Image \(gpt-image-2\), model pembuat gambar dari OpenAI, perusahaan di Amerika Serikat/,
      /lewat Hermes Agent di server GDGoC IPB, yang masuk ke akun Codex yang sama dengan obrolan Gogo di workspace ChatGPT Business milik orang lain, dengan persetujuan pemilik workspace itu/,
      /tidak pernah saat ikut menimpali tanpa dipanggil, dan tidak saat giliran itu dijawab ExosAI/,
      /hanya untuk anggota GDGoC IPB yang punya peran Member di server Discord, yaitu anggota GDGoC IPB yang sudah menghubungkan Discord di situs ini/,
      /Kalau orang lain memintanya, Gogo hanya menjawab singkat bahwa gambar khusus anggota, dan tidak ada yang dikirim ke OpenAI/,
      /satu gambar per pesan, 10 gambar per orang per hari, dan 40 gambar untuk seluruh server per hari/,
      /sudah sampai ke OpenAI tetap dihitung/,
    ] },
    { says: "what goes to OpenAI for each image, and that GPT writes the prompt within the turn (gdgoc-bot #250, #251)", patterns: [
      /yang dikirim ke OpenAI hanya prompt berbahasa Inggris yang ditulis Gogo dari permintaanmu, paling panjang 1\.000 karakter/,
      /gambar pertama yang kamu lampirkan di pesanmu sendiri juga dikirim, dalam ukuran kecil/,
      /Gambar orang lain, termasuk di pesan yang kamu balas, tidak pernah dipakai/, /ID Discord tidak pernah ikut dikirim/,
      /Prompt itu ditulis oleh GPT, model bahasa Gogo, sebagai bagian dari giliran yang juga dikirim ke OpenAI/,
    ] },
    { says: "where a made image ends up, that GDGoC IPB's server keeps no copy, and what the bot counts and logs (ADR 0033)", patterns: [
      /dikirim Gogo sebagai balasan pesanmu, di channel, thread, atau DM tempat kamu memintanya/,
      /bot Gogo dan Hermes hanya memegang gambar itu di memori sampai terkirim: tidak menuliskannya ke disk, tidak memasukkannya ke salinan yang disimpan Hermes, dan tidak mengirimnya ke model bahasa Gogo/,
      /gambar itu hanya tercatat sebagai \[gambar\]/, /baru dikirim ke penyedia model kalau ada yang membalasnya/,
      /mencatat ID pengguna Discord-mu dan jumlah gambarmu sampai hari itu berakhir/, /tidak pernah prompt-nya/,
    ] },
    { says: "only what OpenAI's business terms and privacy page say about training, review and retention, for chat, images and search", patterns: [
      /mengikuti ketentuan layanan bisnis OpenAI, baik untuk obrolan Gogo maupun untuk gambar dan pencarian web/,
      /secara bawaan OpenAI tidak memakai data bisnis, yaitu apa yang dikirim dan dihasilkan, untuk melatih modelnya, kecuali workspace itu memilih membagikannya/,
      /pengklasifikasi konten dan alat keamanan otomatis/, /kontraktor khusus yang terikat kerahasiaan, hanya untuk meninjau penyalahgunaan/,
      /admin workspace yang mengatur berapa lama data disimpan/, /hilang dari sistem OpenAI dalam 30 hari/,
      /OpenAI tidak menyebutkan secara khusus berapa lama permintaan lewat Codex disimpan/,
      /jangan tulis atau kirim gambar berisi data pribadi atau hal rahasia/,
      /yang dijelaskan di atas juga berlaku untuk gambar ini/,
    ] },
    { says: "that Gogo searches the web for anyone on the server, that the chapter may limit it to members, and the caps (gdgoc-bot #266, #272)", patterns: [
      /Untuk info terbaru dari luar website ini, Gogo bisa mencari di web/,
      /Pencarian ini terbuka untuk siapa pun di server Discord GDGoC IPB, member atau bukan, termasuk peserta Tech League/,
      /GDGoC IPB bisa membatasinya hanya untuk anggota yang punya peran Member di server Discord; kalau begitu, yang lain tidak bisa memakainya dan tidak ada yang dikirim ke OpenAI/,
      /50 pencarian per orang dan 300 pencarian untuk seluruh server per hari WIB/,
    ] },
    { says: "that only the query Gogo writes goes to OpenAI through the Codex seat, and the answer and sources reach GPT", patterns: [
      /Gogo menulis kata pencarian dengan kata-katanya sendiri, lalu Hermes Agent di server GDGoC IPB mengirimnya ke OpenAI/,
      /lewat akun Codex yang sama dengan obrolan dan Gambar buatan Gogo, dengan persetujuan pemilik workspace itu/,
      /Yang dikirim ke OpenAI hanya kata pencarian itu/, /tidak menulis nama orang, ID Discord, atau pesan orang lain di kata pencarian/,
      /Jawaban dan tautan sumber itu dikirim ke GPT, model bahasa Gogo, sebagai hasil alat\. GPT menulis balasan Gogo dan menyebutkan sumbernya/,
      /yang dijelaskan di atas juga berlaku untuk pencarian ini/,
      /Hasil pencarian diperlakukan sebagai data, bukan perintah untuk Gogo/,
      /mencatat ID pengguna Discord-mu dan jumlah pencarianmu sampai hari itu berakhir/,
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

  it("no longer says Gogo answers without the internet", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/tanpa membuka internet/);
    expect(text).not.toMatch(/Lewat Hermes, Gogo tidak mencari di web/);
  });

  it("no longer names Claude as the usual model or Anthropic as the only provider (#901)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/Biasanya, keputusan dan jawaban Gogo dibuat oleh Claude/);
    expect(text).not.toMatch(/dikirim ke Anthropic hanya saat Gogo menjawab pesanmu sendiri/);
  });

  it("no longer names Gemini on the Google AI Ultra plan as the usual model, nor Google's Unpaid Services terms and age requirement for it (#920)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/Gemini 4/);
    expect(text).not.toMatch(/Google AI Ultra/);
    expect(text).not.toMatch(/Unpaid Services/);
    expect(text).not.toMatch(/18 tahun/);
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
