import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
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
    { says: "that Claude decides and answers through Hermes and the Anthropic API, and what reaches Anthropic for each (#923)", patterns: [
      /Biasanya, keputusan dan jawaban Gogo dibuat oleh Claude \(claude-sonnet-5-6\), model bahasa dari Anthropic, perusahaan di Amerika Serikat/,
      /lewat Hermes Agent, aplikasi dari Nous Research yang berjalan di server GDGoC IPB sendiri, yang terhubung ke Claude lewat API Anthropic/,
      /nama tampilan penulisnya/,
      /Untuk menimbang pesan yang tidak me-mention-nya, Gogo mengirim ke Anthropic pesan itu beserta hingga 10 pesan sebelumnya/,
      /pesan dari orang yang belum pernah mengobrol dengan Gogo juga ikut terkirim/,
      /Untuk menjawab, Gogo mengirim pesan itu beserta instruksi Gogo, info publik dari website, dan obrolan terbaru/,
    ] },
    { says: "that notes, community memory and tool results, web search results included, can reach Anthropic for an answer (ADR 0032, gdgoc-bot ADR 0034)", patterns: [
      /mengirim ke Anthropic catatan Memori Gogo milik penanya, ingatan komunitas, dan hasil alat yang dipakainya/,
      /Kalau Gogo mencari di web, jawaban dan tautan sumber dari pencarian itu juga dikirim ke Anthropic sebagai hasil alat/,
    ] },
    { says: "which images go to Anthropic, that videos don't, and that the bot keeps none (gdgoc-bot #110)", patterns: [
      /Gambar, stiker, dan GIF juga ikut dikirim ke Anthropic/, /Video tidak pernah dikirim\. Bot Gogo tidak menyimpan gambar/,
    ] },
    { says: "what it keeps, where and for how long, Hermes's copies included (gdgoc-bot #237)", patterns: [
      /hanya ada di memori Gogo/, /disimpan di server Gogo paling lama 24 jam/, /Tanda itu hanya ada di memori, paling lama 30 detik/,
      /Hermes menyimpan salinan jawaban Gogo paling lama 7 hari dan salinan gambar yang diterimanya paling lama satu jam, lalu menghapusnya/,
    ] },
    { says: "that the Discord user ID stays on Gogo's server, and that usernames, roles and profiles are never kept", patterns: [
      /ID pengguna Discord hanya disimpan di server Gogo sendiri/, /tidak pernah menyimpan atau mengirim username, peran, atau profil Discord/, /disamarkan, termasuk di nama tampilan/,
    ] },
    { says: "what the community memory learns and from where, what it never keeps, and how long it keeps it (gdgoc-bot #118)", patterns: [
      /Kalau GDGoC IPB menyalakan fiturnya, Gogo juga bisa membaca ulang pesan terakhir di sebuah channel beberapa kali sehari, dan pesan itu dikirim ke penyedia model bahasa Gogo tanpa nama penulisnya/,
      /Saat Gogo menjawab lewat Hermes atau ExosAI, semua aturan dan fakta yang disematkan pengurus/, /Gogo tidak belajar dari DM/, /Gogo tidak menyimpan siapa yang mengatakan sebuah fakta/,
      /Sebuah fakta dihapus 90 hari setelah terakhir dipakai Gogo/, /fakta yang ingin kamu hapus/,
      /Gogo menyimpan ID pengguna Discord member yang diizinkan/, /Gogo mencatat ID pengguna Discord-mu selama 90 hari/,
    ] },
    { says: "what staff see on the dashboard, what the site never receives, and how long it keeps its records (#406)", patterns: [
      /Pemilik dan admin GDGoC IPB bisa melihat semua fakta dan aturan/, /Selain DM dengan Gogo, website tidak menerima isi pesan/, /Hitungan ini disimpan 90 hari/,
      /catatan itu disimpan setahun/, /Catatan Memori Gogo milik member tetap hanya di server Gogo/,
    ] },
    { says: "that moderators read and answer DMs, only after the notice, and what is kept, attachments, stickers, reactions and replied-to messages included (#929, #938, #939, #944, #945, #947)", patterns: [
      /Moderator GDGoC IPB bisa membaca DM-mu dengan Gogo di dashboard website ini dan membalasnya sebagai Gogo/,
      /Gogo memberitahumu dulu lewat satu pesan di DM\. Hanya pesan sesudah pemberitahuan itu yang dikirim ke website/,
      /Moderator juga bisa menulis lebih dulu lewat Gogo, ke satu orang yang ada di server Discord GDGoC IPB\. Pemberitahuan di bawah ini tetap dikirim lebih dulu/,
      /Pesan yang memicu pemberitahuan itu dan jawaban Gogo untuknya tidak ikut/,
      /ID, username, dan nama tampilan Discord-mu, serta nama dan jenis lampiran atau nama stiker\. File lampiran dan gambar stikernya tidak disalin/,
      /Moderator bisa membuka lampiran dan melihat stiker itu dari dashboard, dimuat langsung dari Discord, selama pesannya masih tersimpan di website ini dan masih ada di Discord/,
      /yang disimpan dari pesan yang dibalas hanya ID-nya, bukan isinya/, /Isinya disimpan apa adanya/,
      /isi catatan Memori Gogo atau tugasmu di DM, kalimat itu ikut terlihat/, /isi pesan yang kamu hapus ikut dihapus/,
    ] },
    { says: "who reads DMs, that it is on record, how a takeover ends, and when DMs are deleted (#929)", patterns: [
      /Reaksi emoji di pesan itu juga disimpan, yaitu emojinya dan apakah dari kamu atau dari Gogo\. Reaksi yang ditarik ikut hilang dari website, dan semua reaksi dihapus bersama pesannya/,
      /hanya pemilik GDGoC IPB dan pemegang peran Moderator Discord, atau peran lain yang diberi izin khusus untuk itu\. Admin tidak otomatis bisa/,
      /Setiap kali seseorang membuka, memulai, membalas, mengambil alih/, /website mencatat siapa dan kapan beserta ID Discord-mu, tanpa isi pesannya, dan menyimpan catatan itu setahun/,
      /Gogo berhenti menjawab sendiri di DM itu sampai moderator mengembalikannya, atau sampai 12 jam setelah balasan terakhir moderator/,
      /Isi DM dihapus dari website 30 hari setelah dikirim, atau lebih cepat saat akunmu dihapus/, /DM tidak dipakai untuk ingatan komunitas Gogo/,
    ] },
    { says: "that Memori Gogo is off by default, when it reaches the provider, who can read it and when it is deleted (gdgoc-bot #100)", patterns: [
      /Memori Gogo bersifat opsional dan secara bawaan mati/, /ikut dikirim ke penyedia model bahasa Gogo hanya saat Gogo menjawab pesanmu sendiri/,
      /Tidak ada perintah pengurus yang bisa membacanya/, /Catatan dihapus 90 hari setelah kamu terakhir mengobrol dengan Gogo/, /\/memori hapus/,
    ] },
    { says: "that ExosAI answers the same turn, with the same content, when Hermes can't (ADR 0032)", patterns: [
      /Kalau Hermes tidak bisa menjawab, misalnya karena kunci API Anthropic ditolak, saldo atau batas pemakaian API itu habis, Hermes sedang penuh, atau jawabannya terlalu lama/,
      /giliran yang sama dijawab oleh DeepSeek V4\.1 Flash lewat ExosAI, yang menerima isi yang sama, termasuk gambar, catatan Memori Gogo, dan ingatan komunitas/,
      /Gambar dan pencarian web tidak ikut dialihkan: keduanya bergantung pada akun Codex, jadi bisa tidak tersedia kalau login akun itu perlu diperbarui atau batas pemakaiannya habis/,
    ] },
    { says: "only what Anthropic's pages say about training on API data and how long it's kept, with the exceptions (#923)", patterns: [
      /Obrolan Gogo lewat API Anthropic mengikuti ketentuan komersial Anthropic/,
      /secara bawaan Anthropic tidak memakai pesan yang diterimanya beserta jawabannya untuk melatih modelnya, kecuali pemakai API mengirimnya sebagai masukan atau laporan bug, atau mengizinkannya/,
      /menghapus pesan dan jawaban itu secara otomatis dalam 30 hari, kecuali hukum mewajibkan penyimpanan lebih lama atau itu perlu untuk menegakkan kebijakan penggunaannya/,
      /pesan dan jawabannya bisa disimpan hingga 2 tahun, dan skor penilaian keamanannya hingga 7 tahun/,
      /jangan tulis atau kirim gambar berisi data pribadi atau hal rahasia/,
    ] },
    { says: "which providers GDGoC IPB can switch Gogo to for a while, and what OpenAI and the Gemini free tier get", patterns: [
      /memindahkan Gogo sementara sepenuhnya ke ExosAI, ke GPT dari OpenAI lewat akun Codex yang sama, atau ke Gemini lewat layanan gratis Gemini API/,
      /Kalau Gogo dipindahkan ke GPT, isi yang sama dikirim ke OpenAI, dan ketentuan ChatGPT Business di atas juga berlaku untuk obrolannya/,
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
      /lewat Hermes Agent di server GDGoC IPB, yang masuk ke akun Codex di sebuah workspace ChatGPT Business milik orang lain, dengan persetujuan pemilik workspace itu/,
      /tidak pernah saat ikut menimpali tanpa dipanggil, dan tidak saat giliran itu dijawab ExosAI/,
      /hanya untuk anggota GDGoC IPB yang punya peran Member di server Discord, yaitu anggota GDGoC IPB yang sudah menghubungkan Discord di situs ini/,
      /Kalau orang lain memintanya, Gogo hanya menjawab singkat bahwa gambar khusus anggota, dan tidak ada yang dikirim ke OpenAI/,
      /satu gambar per pesan, 10 gambar per orang per hari, dan 40 gambar untuk seluruh server per hari/,
      /sudah sampai ke OpenAI tetap dihitung/,
    ] },
    { says: "what goes to OpenAI for each image, and that Claude writes the prompt within the turn (gdgoc-bot #250, #251)", patterns: [
      /yang dikirim ke OpenAI hanya prompt berbahasa Inggris yang ditulis Gogo dari permintaanmu, paling panjang 1\.000 karakter/,
      /gambar pertama yang kamu lampirkan di pesanmu sendiri juga dikirim, dalam ukuran kecil/,
      /Gambar orang lain, termasuk di pesan yang kamu balas, tidak pernah dipakai/, /ID Discord tidak pernah ikut dikirim/,
      /Prompt itu ditulis oleh Claude, model bahasa Gogo, sebagai bagian dari giliran yang dikirim ke Anthropic/,
    ] },
    { says: "where a made image ends up, that GDGoC IPB's server keeps no copy, and what the bot counts and logs (ADR 0033)", patterns: [
      /dikirim Gogo sebagai balasan pesanmu, di channel, thread, atau DM tempat kamu memintanya/,
      /bot Gogo dan Hermes hanya memegang gambar itu di memori sampai terkirim: tidak menuliskannya ke disk, tidak memasukkannya ke salinan yang disimpan Hermes, dan tidak mengirimnya ke model bahasa Gogo/,
      /gambar itu hanya tercatat sebagai \[gambar\]/, /baru dikirim ke penyedia model kalau ada yang membalasnya/,
      /mencatat ID pengguna Discord-mu dan jumlah gambarmu sampai hari itu berakhir/, /tidak pernah prompt-nya/,
    ] },
    { says: "only what OpenAI's business terms and privacy page say about training, review and retention, for images and search only", patterns: [
      /Gambar buatan Gogo dan Pencarian web Gogo di bawah memakai OpenAI, lewat akun Codex di sebuah workspace ChatGPT Business\. Permintaan lewat ChatGPT Business, termasuk lewat Codex, mengikuti ketentuan layanan bisnis OpenAI\./,
      /secara bawaan OpenAI tidak memakai data bisnis, yaitu apa yang dikirim dan dihasilkan, untuk melatih modelnya, kecuali workspace itu memilih membagikannya/,
      /pengklasifikasi konten dan alat keamanan otomatis/, /kontraktor khusus yang terikat kerahasiaan, hanya untuk meninjau penyalahgunaan/,
      /admin workspace yang mengatur berapa lama data disimpan/, /hilang dari sistem OpenAI dalam 30 hari/,
      /OpenAI tidak menyebutkan secara khusus berapa lama permintaan lewat Codex disimpan/,
      /yang dijelaskan di atas juga berlaku untuk gambar ini/,
    ] },
    { says: "that Gogo searches the web for anyone on the server, that the chapter may limit it to members, and the caps (gdgoc-bot #266, #272)", patterns: [
      /Untuk info terbaru dari luar website ini, Gogo bisa mencari di web/,
      /Pencarian ini terbuka untuk siapa pun di server Discord GDGoC IPB, member atau bukan, termasuk peserta Tech League/,
      /GDGoC IPB bisa membatasinya hanya untuk anggota yang punya peran Member di server Discord; kalau begitu, yang lain tidak bisa memakainya dan tidak ada yang dikirim ke OpenAI/,
      /50 pencarian per orang dan 300 pencarian untuk seluruh server per hari WIB/,
    ] },
    { says: "that only the query Gogo writes goes to OpenAI through the Codex seat, and the answer and sources reach Claude", patterns: [
      /Gogo menulis kata pencarian dengan kata-katanya sendiri, lalu Hermes Agent di server GDGoC IPB mengirimnya ke OpenAI/,
      /lewat akun Codex yang sama dengan Gambar buatan Gogo, dengan persetujuan pemilik workspace itu/,
      /Yang dikirim ke OpenAI hanya kata pencarian itu/, /tidak menulis nama orang, ID Discord, atau pesan orang lain di kata pencarian/,
      /Jawaban dan tautan sumber itu dikirim ke Claude, model bahasa Gogo, sebagai hasil alat\. Claude menulis balasan Gogo dan menyebutkan sumbernya/,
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

  it("has the address Gogo's notice links to, and says a deletion request covers DMs (#929)", () => {
    expect(within(gogoSection()).getByRole("heading", { level: 3, name: "DM dengan Gogo" }).id).toBe("dm-gogo");
    expect(screen.getByRole("heading", { level: 2, name: "Mengubah atau menghapus data" }).closest("section")!.textContent).toMatch(/penghapusan data akun, kiriman, DM dengan Gogo/);
  });

  it("no longer says Gogo answers without the internet", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/tanpa membuka internet/);
    expect(text).not.toMatch(/Lewat Hermes, Gogo tidak mencari di web/);
  });

  it("no longer names GPT as the usual model, OpenAI's terms for the chat, or Claude as a temporary switch (#923)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/Biasanya, keputusan dan jawaban Gogo dibuat oleh GPT/);
    expect(text).not.toMatch(/gpt-6\.2-sol/);
    expect(text).not.toMatch(/GPT, model bahasa Gogo/);
    expect(text).not.toMatch(/baik untuk obrolan Gogo maupun/);
    expect(text).not.toMatch(/dipindahkan ke Claude|ke Claude dari Anthropic/);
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
