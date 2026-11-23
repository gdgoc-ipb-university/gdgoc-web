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
  it("says where Gogo reads, and how it weighs a message without a mention (gdgoc-bot #92)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/channel yang dipilih GDGoC IPB untuknya beserta thread di dalamnya/);
    expect(text).toMatch(/DM jika fitur itu dinyalakan/);
    expect(text).toMatch(/membaca semua pesan, termasuk yang tidak me-mention atau membalasnya/);
    expect(text).not.toMatch(/10 menit setelah terakhir bicara/);
    expect(text).toMatch(/Untuk hampir setiap pesan di channel itu yang tidak me-mention atau membalasnya, Gogo menimbang apakah pesan itu untuknya, lalu menjawab, memberi satu reaksi emoji, atau diam/);
    expect(text).toMatch(/Yang tidak ditimbang: pesan dari bot lain, pesan yang me-mention orang lain, sebuah role, atau @everyone, dan balasan ke pesan orang lain/);
    expect(text).toMatch(/bisa mematikan fitur membaca channel ini/);
  });

  it("says Gogo sometimes joins in unasked, how often, and how to pause it (gdgoc-bot #119)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/Sesekali Gogo juga ikut menimpali pesan yang bukan untuknya, misalnya pertanyaan untuk semua orang yang belum dijawab, paling sering sekali dalam 10 menit di setiap channel/);
    expect(text).toMatch(/Tulis "gogo diam dulu" kalau kamu ingin Gogo tidak ikut menimpali di channel itu selama satu jam/);
  });

  it("describes the community memory: what it learns and from where, what it never keeps, retention and removal (gdgoc-bot #118)", () => {
    const section = gogoSection();
    expect(within(section).getByRole("heading", { level: 3, name: "Ingatan komunitas Gogo" })).toBeTruthy();
    const text = section.textContent!;
    expect(text).toMatch(/Gogo mempelajarinya dari pesan publik di channel yang dibacanya: saat menjawab, dan dari membaca ulang pesan terakhir di sebuah channel beberapa kali sehari, yang dikirim ke Anthropic tanpa nama penulisnya/);
    expect(text).toMatch(/Gogo tidak belajar dari DM/);
    expect(text).toMatch(/fakta dari member disampaikan sebagai kabar yang belum pasti, dan info resmi GDGoC IPB tetap hanya diambil dari website ini/);
    expect(text).toMatch(/Gogo tidak menyimpan siapa yang mengatakan sebuah fakta, hanya apakah fakta itu dari pengurus atau dari member/);
    expect(text).toMatch(/Gogo tidak menyimpan hal tentang orang tertentu, seperti sekolah, nilai, kontak, kesehatan, atau hubungannya; email, nomor telepon, kode, flag, atau jawaban tugas; dan perintah tentang cara Gogo bersikap/);
    expect(text).toMatch(/paling banyak 300 fakta, disimpan di server Gogo, dan ikut dikirim ke Anthropic setiap kali Gogo menjawab/);
    expect(text).toMatch(/Sebuah fakta dihapus 90 hari setelah terakhir dipakai Gogo, kecuali disematkan pengurus/);
    expect(text).toMatch(/Pengurus bisa melihat, menambah, menyematkan, dan menghapus fakta lewat \/ingatan/);
    expect(text).toMatch(/Pengurus, dan member yang diizinkan Administrator server lewat \/ingatan izinkan, juga bisa mengajari Gogo aturan dan candaan/);
    expect(text).toMatch(/Gogo menyimpan ID pengguna Discord member yang diizinkan, serta siapa yang mengajarkan setiap aturan, sampai izinnya dicabut atau aturannya dihapus/);
    expect(text).toMatch(/Aturan tidak pernah bisa membuat Gogo membagikan data pribadi, mengejek orang tertentu dengan serius/);
    expect(text).toMatch(/Gogo bisa ikut menimpali tanpa di-mention, paling sering sekali sehari untuk setiap aturan/);
    const link = within(section).getAllByRole("link", { name: "@gdgoc.ipb" }).find((anchor) => anchor.closest("p")?.textContent?.includes("fakta yang ingin kamu hapus"));
    expect(link?.getAttribute("href")).toBe(communityLinks.instagram);
  });

  it("says staff see learned facts, who taught each rule and per-channel counts on the dashboard, never members' notes (#406)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/Ingatan komunitas, daftar pengajar, dan pengaturan channel Gogo juga disimpan di website ini/);
    expect(text).toMatch(/Pemilik dan admin GDGoC IPB bisa melihat semua fakta dan aturan di sana, beserta siapa yang mengajarkan setiap aturan dan siapa yang diizinkan mengajar/);
    expect(text).toMatch(/hitungan per hari untuk setiap channel: berapa kali Gogo menjawab, ikut menimpali, memberi reaksi, tidak menjawab karena batas harian, dan biaya jawabannya/);
    expect(text).toMatch(/Website tidak menerima isi pesan, siapa yang dijawab atau ditimpali Gogo, atau siapa yang mengatakan sebuah fakta yang dipelajari Gogo/);
    expect(text).toMatch(/dicatat beserta siapa yang mengubah dan kapan, tanpa isi faktanya, dan catatan itu disimpan setahun/);
    expect(text).toMatch(/Catatan Memori Gogo milik member tetap hanya di server Gogo dan tidak pernah dikirim ke website, juga tidak bisa dilihat pengurus/);
    expect(text).toMatch(/lewat \/ingatan atau di dashboard website ini/);
    // The read key stays read-only; what Gogo sends goes through a key of its own.
    expect(text).not.toMatch(/dan tidak pernah mengubah apa pun di website/);
    expect(text).toMatch(/lewat kunci terpisah, Gogo tidak pernah mengubah apa pun di website/);
  });

  it("says Gogo answers general questions too, and where those answers come from (gdgoc-bot #107)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/siap bantu menjawab pertanyaan umum, misalnya soal belajar, teknologi, atau pemrograman, juga pertanyaan seputar program, acara, dan tugas GDGoC IPB/);
    expect(text).toMatch(/jawaban di luar itu berasal dari pengetahuan Claude sendiri, tanpa membuka internet, jadi bisa keliru atau tidak terbaru/);
  });

  it("says which images go to Anthropic, that videos don't, that none are kept, and that masking can't reach them (gdgoc-bot #110)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/Gambar, stiker, dan GIF juga ikut dikirim ke Anthropic sebagai gambar, tapi hanya yang ada di pesan yang sedang dijawab Gogo dan di pesan yang dibalasnya, paling banyak empat/);
    expect(text).toMatch(/Video tidak pernah dikirim\. Gambar tidak disimpan/);
    expect(text).toMatch(/Penyamaran email, nomor telepon, dan kode tidak bisa menjangkau isi gambar, jadi jangan kirim gambar yang memperlihatkan data pribadi/);
  });

  it("says what it keeps, where and for how long", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/30 pesan terakhir dari 24 jam terakhir di setiap channel atau thread/);
    expect(text).toMatch(/hanya ada di memori Gogo/);
    expect(text).toMatch(/Tanya jawab dengan Gogo di channel, thread, dan DM disimpan di server Gogo paling lama 24 jam/);
  });

  it("says it re-reads a channel once after a restart, and that the typing signal stays in memory (gdgoc-bot #92)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/semuanya terlupa saat Gogo dimulai ulang/);
    expect(text).toMatch(/membaca ulang dari Discord hingga 20 pesan sebelumnya dari 24 jam terakhir, sekali, dan menyimpannya di memori dengan cara yang sama/);
    expect(text).toMatch(/tanda sedang mengetik dari Discord di channel tersebut, dan di DM saat fitur DM dinyalakan/);
    expect(text).toMatch(/Tanda itu hanya ada di memori, paling lama 30 detik, tidak disimpan, dan tidak dikirim ke Anthropic/);
  });

  it("keeps the Discord user ID on Gogo's server only, never sends it, and never keeps usernames, roles or profiles", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/ID pengguna Discord hanya disimpan di server Gogo sendiri, paling lama 24 jam kecuali kamu menyalakan Memori Gogo, supaya Gogo tahu siapa mengatakan apa, dan tidak pernah dikirim ke Anthropic/);
    expect(text).not.toMatch(/tidak pernah menyimpan[^.]*ID pengguna/);
    expect(text).toMatch(/Nama tampilan diambil dari Discord setiap kali Gogo menjawab dan tidak disimpan/);
    expect(text).toMatch(/tidak pernah menyimpan atau mengirim username, peran, atau profil Discord/);
    expect(text).toMatch(/Email, nomor telepon, kode undangan Tech League, dan teks yang mirip flag disamarkan, termasuk di nama tampilan/);
  });

  it("names Anthropic's Claude, and what reaches it and when, for weighing and for answering (gdgoc-bot #86, #92)", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/Keputusan dan jawaban Gogo dibuat oleh Claude, model bahasa dari Anthropic, perusahaan di Amerika Serikat/);
    expect(text).toMatch(/nama tampilan penulisnya: nickname di server, nama tampilan Discord, atau label seperti Orang 1/);
    expect(text).toMatch(/Untuk menimbang pesan yang tidak me-mention-nya, Gogo mengirim ke Anthropic pesan itu beserta hingga 10 pesan sebelumnya di channel atau thread itu, tanpa info dari website/);
    expect(text).toMatch(/pesan dari orang yang belum pernah mengobrol dengan Gogo juga ikut terkirim/);
    expect(text).toMatch(/Untuk menjawab, Gogo mengirim pesan itu beserta instruksi Gogo, info publik dari website, dan obrolan terbaru/);
    expect(text).toMatch(/hingga 12 tanya jawab terakhir dengan Gogo, dan di channel yang dibacanya juga hingga 30 pesan terakhir, semuanya dari 24 jam terakhir/);
    expect(text).toMatch(/Kalau pesanmu membalas pesan lain, pesan yang kamu balas itu juga ikut dikirim, berapa pun umurnya/);
  });

  it("describes Memori Gogo: opt-in modes, what a note holds and never holds, where it goes, retention and control (gdgoc-bot #100)", () => {
    const section = gogoSection();
    expect(within(section).getByRole("heading", { level: 3, name: "Memori Gogo" })).toBeTruthy();
    const text = section.textContent!;
    expect(text).toMatch(/Memori Gogo bersifat opsional dan secara bawaan mati/);
    expect(text).toMatch(/mode manual, yaitu Gogo hanya mencatat kalau kamu minta/);
    expect(text).toMatch(/mode otomatis, yaitu Gogo juga mencatat sendiri/);
    expect(text).toMatch(/saat memori mati, memori langsung menyala dalam mode manual dan tetap begitu sampai kamu mematikannya/);
    expect(text).toMatch(/paling panjang 600 karakter, berisi hal seperti track, proyek, nama tim Tech League/);
    expect(text).toMatch(/Sebelum menyimpan, Gogo menyamarkan email, nomor telepon, angka panjang, kode Tech League, dan teks yang mirip flag, dan membuang baris yang memuatnya/);
    expect(text).toMatch(/Gogo juga diarahkan untuk tidak mencatat alamat, lokasi, kesehatan, agama, politik, keuangan, nilai, jawaban tugas, atau apa pun tentang orang lain/);
    expect(text).toMatch(/ikut dikirim ke Anthropic hanya saat Gogo menjawab pesanmu sendiri, tidak pernah saat Gogo menjawab atau menimbang pesan orang lain/);
    expect(text).toMatch(/Hal yang kamu ceritakan lewat DM ditandai, dan tidak ikut dikirim saat Gogo menjawabmu di channel umum/);
    expect(text).toMatch(/Catatan dihapus 90 hari setelah kamu terakhir mengobrol dengan Gogo, atau paling lambat sehari setelah kamu keluar dari server\. Tidak ada perintah pengurus yang bisa membacanya/);
    expect(text).toMatch(/\/memori lihat, menghapusnya dengan \/memori hapus, atau mematikan memori sekaligus menghapus catatannya dengan \/memori mati/);
  });

  it("says how long Anthropic keeps messages, that it doesn't train on them by default, and the flagged exception", () => {
    const text = gogoSection().textContent!;
    expect(text).toMatch(/Anthropic menghapus pesan yang diterimanya beserta jawabannya dalam 30 hari, dan secara bawaan tidak memakainya untuk melatih model/);
    expect(text).toMatch(/pesan yang ditandai sistem keamanan Anthropic karena melanggar kebijakan penggunaannya dapat disimpan hingga 2 tahun/);
    expect(text).toMatch(/jangan tulis atau kirim gambar berisi data pribadi atau hal rahasia di channel Gogo maupun di DM dengannya/);
    expect(text).toMatch(/\/event dan \/tugas dijawab langsung dari info publik itu, tanpa lewat Anthropic/);
  });

  it("no longer names OpenRouter or its free models (gdgoc-bot #86)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/OpenRouter|Baidu|ERNIE|Gemma/);
  });

  it("no longer describes the Gemini free tier (#300)", () => {
    const text = gogoSection().textContent!;
    expect(text).not.toMatch(/Gemini/);
    expect(text).not.toMatch(/Google dapat memakai/);
    expect(text).not.toMatch(/paket gratis/);
    expect(text).not.toMatch(/peninjau manusia/);
  });

  it("points questions and deletion requests to the page's Instagram contact, without offering an opt-out", () => {
    const section = gogoSection();
    const text = section.textContent!;
    expect(text).toMatch(/Punya pertanyaan soal Gogo, atau ingin obrolan yang disimpannya dihapus sebelum 24 jam\? Hubungi @gdgoc\.ipb/);
    expect(text).toMatch(/Kalau tidak ingin pesanmu dibaca Gogo, ngobrol saja di channel lain, yang tidak dibaca Gogo/);
    expect(text).not.toMatch(/tidak ingin pesanmu ikut dibaca/);
    // Every contact link in the section, the community memory's included, is the page's Instagram.
    for (const link of within(section).getAllByRole("link", { name: "@gdgoc.ipb" })) {
      expect(link.getAttribute("href")).toBe(communityLinks.instagram);
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noreferrer");
    }
  });

  it("follows the copywriting rules: no em dash, and no full stop at the end of a paragraph", () => {
    const paragraphs = Array.from(gogoSection().querySelectorAll("p"), (p) => p.textContent!.trim());
    expect(paragraphs.length).toBeGreaterThan(0);
    for (const paragraph of paragraphs) {
      expect(paragraph).not.toMatch(/—/);
      expect(paragraph).not.toMatch(/\.$/);
    }
  });

  it("is mentioned in the page's intro and from the Discord section", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/papan skor Bogor Run, dan bot Discord Gogo/)).toBeTruthy();
    const discord = screen.getByRole("heading", { level: 2, name: "Discord" }).closest("section")!;
    expect(discord.textContent).toMatch(/Pesan yang dibaca bot Gogo dijelaskan di bagian berikutnya/);
  });
});
