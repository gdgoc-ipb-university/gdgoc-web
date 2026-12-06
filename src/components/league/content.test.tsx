import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { communityLinks } from "@/lib/community";
import { faqText } from "@/lib/faq";
import type { LeagueLinkUrls } from "@/lib/league-status";
import { techLeague } from "@/lib/tech-league";
import { leagueFaq, techLeagueFaq } from "@/lib/league-faq";
import { LeagueQuestions } from "./content";
import { LeagueLanding } from "./landing";
import { LeagueLinks } from "./links";

// A guest, so the main button stays the one the page renders.
vi.mock("@/components/header", () => ({ useNavViewer: () => null }));

// The landing reads the date: before team registration opens.
beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const none: LeagueLinkUrls = { guidebookUrl: null, rubricUrl: null, helpdeskUrl: null };
const all = { guidebookUrl: "https://example.com/guidebook", rubricUrl: "https://example.com/rubrik", helpdeskUrl: "https://example.com/helpdesk" };
const answer = (urls: LeagueLinkUrls, question: string) => leagueFaq(urls).find((item) => item.question === question)!.answer;

describe("league landing (#460)", () => {
  it("says who can enter, with no member-only wording and no registration form", () => {
    expect(techLeague).not.toHaveProperty("registrationUrl");
    const { container } = render(<LeagueLanding />);
    const text = container.textContent ?? "";
    // Who may enter is the guidebooks' rule, not "anyone"; membership in the chapter is not required.
    expect(text).toContain("Terbuka untuk siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1 di Indonesia, dalam tim 2 sampai 4 orang. Tidak harus member GDGoC IPB.");
    expect(text).not.toMatch(/siapa saja|siapa pun/);
    expect(text).not.toMatch(/sebagai member|Form pendaftaran/);
    expect(screen.getByRole("link", { name: /^Daftar/ }).getAttribute("href")).toBe("/league/daftar");
    // Every link is still null, so none of their buttons shows.
    for (const name of [/guidebook/i, /rubrik/i, /helpdesk/i]) expect(screen.queryByRole("link", { name })).toBeNull();
  });

  it("shows each of the guidebook, rubric and helpdesk once it is set, opening in a new tab", () => {
    const { container, rerender } = render(<div><LeagueLinks urls={none} /></div>);
    expect(container.querySelectorAll("a")).toHaveLength(0);
    rerender(<div><LeagueLinks urls={{ ...none, rubricUrl: all.rubricUrl }} /></div>);
    expect(screen.getAllByRole("link").map((link) => link.textContent?.trim())).toEqual(["Lihat rubrik penilaian"]);
    rerender(<div><LeagueLinks urls={all} /></div>);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute("href"), link.getAttribute("target")])).toEqual([
      ["Baca guidebook", all.guidebookUrl, "_blank"], ["Lihat rubrik penilaian", all.rubricUrl, "_blank"], ["Tanya helpdesk", all.helpdeskUrl, "_blank"],
    ]);
  });

  it("walks through the steps in the FAQ and adds the links once set, the helpdesk in place of Instagram", () => {
    expect(techLeagueFaq).toEqual(leagueFaq(none));
    // The guidebooks' rule, as the home states it, not "anyone".
    expect(faqText(answer(none, "Siapa yang bisa ikut?"))).toContain("Siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1 di Indonesia, dalam tim 2 sampai 4 orang. Tidak harus member GDGoC IPB");
    expect(faqText(answer(none, "Bagaimana cara mendaftar?"))).toBe("Pilih Daftar, masuk dengan akun Google, lalu lengkapi profil peserta. Mulai Senin, 7 Desember 2026, 00.00 WIB, bentuk tim atau bergabung dengan kode atau tautan undangan dari kaptenmu. Setelah tim berisi 2 sampai 4 orang dan profil semua anggota lengkap, kapten mendaftarkan tim, lalu membayar biaya pendaftaran di Dashboard Peserta.");
    expect(faqText(answer(none, "Di mana aturan lengkapnya?"))).toMatch(/^Di guidebook tiap kategori, yang ditautkan di halaman ini setelah terbit\./);
    // Without a helpdesk: Bantuan in Dashboard Peserta, each category's contact on WhatsApp, and Instagram (#559).
    expect(answer(none, "Saya punya pertanyaan lain.").filter((part) => typeof part !== "string").map((part) => typeof part === "string" ? part : part.href)).toEqual([
      "/league/peserta/bantuan", "https://wa.me/6281221939403", "https://wa.me/6282226234351", "https://wa.me/628211899027", communityLinks.instagram,
    ]);

    expect(answer(all, "Di mana aturan lengkapnya?")).toEqual([
      "Di ", { text: "guidebook Tech League", href: all.guidebookUrl }, ".", " Karya dinilai dengan ", { text: "rubrik penilaian", href: all.rubricUrl }, ".",
    ]);
    expect(answer({ ...none, rubricUrl: all.rubricUrl }, "Di mana aturan lengkapnya?")).toContainEqual({ text: "rubrik penilaian", href: all.rubricUrl });
    expect(answer(all, "Saya punya pertanyaan lain.")).toEqual(["Tanyakan lewat ", { text: "helpdesk Tech League", href: all.helpdeskUrl }, "."]);
    for (const urls of [none, all]) for (const item of leagueFaq(urls)) expect(faqText(item.answer)).not.toMatch(/siapa saja|sebagai member|perkenalan singkat|form pendaftaran/i);
  });
});

describe("the league's questions (#548)", () => {
  it("answers the fee, what is online and what each category hands in from the league's data", () => {
    expect(faqText(answer(none, "Berapa biaya pendaftarannya?"))).toBe("Rp69.000 per tim untuk gelombang awal (7–9 Desember 2026) dan Rp79.000 per tim untuk gelombang reguler (10 Desember 2026 – 4 Januari 2027). Harganya mengikuti gelombang saat kapten mendaftarkan tim, lalu kapten membayarnya di Dashboard Peserta. Biaya yang sudah dibayar tidak dapat dikembalikan, termasuk bila tim mengundurkan diri atau didiskualifikasi.");
    expect(faqText(answer(none, "Apakah lombanya daring?"))).toBe("Ya. Dari pendaftaran sampai final pada 17 Januari 2027, yang berlangsung lewat Zoom, semuanya daring. Hanya awarding dan talk show pada 30 Januari 2027 yang luring; tempatnya diumumkan kemudian.");
    // What each category hands in is Karya's own list (`leagueWorks`, #559), mid-sentence, its required items only.
    expect(faqText(answer(none, "Apa yang dikumpulkan?"))).toBe("Tergantung kategorinya. Software Development: proposal teknis, poster karya, surat pernyataan orisinalitas, tautan repositori kode, tautan aplikasi berjalan, dan tautan video demonstrasi. UI/UX Design: proposal, tautan rancangan UI/UX, bukti riwayat pengerjaan terakhir, poster karya, dan surat pernyataan orisinalitas. Business Plan: proposal, Business Model Canvas, model keuangan, poster karya, dan surat pernyataan orisinalitas. Semuanya diunggah di Dashboard Peserta paling lambat 6 Januari 2027, pukul 23.59 WIB, lalu finalis menambahkan pitch deck.");
    expect(faqText(answer(none, "Masalah apa yang bisa diangkat?"))).toContain("sesuai tema “Agentic Era: Human-AI Collaboration in the Digital Economy”, misalnya di bidang pendidikan, kesehatan, pertanian, lingkungan, atau ekonomi.");
    // Each category in the answer leads to its page (#549).
    expect(answer(none, "Apa saja kategorinya?").filter((part) => typeof part !== "string")).toEqual([
      { text: "Software Development", href: "/league/kategori/software-development" }, { text: "UI/UX Design", href: "/league/kategori/ui-ux-design" }, { text: "Business Plan", href: "/league/kategori/business-plan" },
    ]);
    expect(faqText(answer(none, "Apa saja kategorinya?"))).toMatch(/^Ada tiga: Software Development, UI\/UX Design, dan Business Plan\. /);
  });

  it("puts every question under a topic, and marks the five the home answers", () => {
    const items = leagueFaq(none);
    expect(new Set(items.map((item) => item.topic))).toEqual(new Set(["pendaftaran", "lomba", "lainnya"]));
    expect(items.filter((item) => item.home).map((item) => item.question)).toEqual(["Siapa yang bisa ikut?", "Bagaimana cara mendaftar?", "Berapa biaya pendaftarannya?", "Apa yang dikumpulkan?", "Apakah lombanya daring?"]);
  });

  it("shows the home's questions as cards that open one at a time, the first open, and leads on to the rest and the full timeline", () => {
    const { container } = render(<LeagueLanding />);
    const screenOf = container.querySelector("#faq")!;
    expect(within(screenOf as HTMLElement).getByRole("heading", { level: 2 }).textContent).toBe("Tanya jawab");
    const cards = [...screenOf.querySelectorAll("details")];
    expect(cards.map((card) => card.querySelector(".league-ask-q")!.textContent)).toEqual(techLeagueFaq.filter((item) => item.home).map((item) => item.question));
    expect(cards.map((card) => card.getAttribute("name"))).toEqual(Array(5).fill("league-home-faq"));
    expect(cards.map((card) => card.open)).toEqual([true, false, false, false, false]);
    // Every answer is in the page, open or not.
    expect(cards[4].querySelector(".league-ask-a")!.textContent).toContain("awarding dan talk show");
    expect(screen.getByRole("link", { name: `Semua ${techLeagueFaq.length} pertanyaan` }).getAttribute("href")).toBe("/league/faq");
    expect(screen.getByRole("link", { name: "Jadwal lengkap" }).getAttribute("href")).toBe("/league/jadwal");
  });

  it("numbers the Tanya jawab page's cards on across its topics, which the header links to", () => {
    const { container } = render(<LeagueQuestions />);
    const nav = screen.getByRole("navigation", { name: "Topik pertanyaan" });
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["#pendaftaran", "#lomba", "#lainnya"]);
    expect([...container.querySelectorAll(".league-ask-no")].map((number) => number.textContent)).toEqual(techLeagueFaq.map((_, index) => String(index + 1).padStart(2, "0")));
    expect([...container.querySelectorAll("details")].filter((card) => card.open)).toHaveLength(1);
    // An answer's link to Instagram opens in a new tab.
    expect(within(container.querySelector("#lomba") as HTMLElement).getByRole("link", { name: "Instagram @gdgoc.ipb" }).getAttribute("target")).toBe("_blank");
  });
});
