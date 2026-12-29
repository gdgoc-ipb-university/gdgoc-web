import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import type { LeagueLinkUrls } from "gdgoc-api/packages/shared/src/lib/league-status";
import { leagueFaq, techLeagueFaq } from "gdgoc-api/packages/shared/src/lib/league-faq";
import { LeagueQuestions } from "./content";
import { LeagueLanding } from "./landing";
import { GuidebookLinks, LeagueGuidebooks, LeagueLinks } from "./links";

// A guest, so the main button stays the one the page renders.
vi.mock("@/components/header", () => ({ useNavViewer: () => null }));

// The landing reads the date: before team registration opens.
beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const books = { general: null, software: null, uiux: null, business: null };
const none: LeagueLinkUrls = { guidebooks: books, rubricUrl: null, helpdeskUrl: null };
const drive = "https://drive.google.com/file/d/1AbC-d_9xYz/view?usp=sharing";
const all = { guidebooks: { ...books, software: "https://example.com/software.pdf", uiux: drive }, rubricUrl: "https://example.com/rubrik", helpdeskUrl: "https://example.com/helpdesk" };
// Without a helpdesk, other questions go to Bantuan in Dashboard Peserta, each category's contact and Instagram (#559).
const withoutHelpdesk = expect.arrayContaining(["/league/peserta/bantuan", communityLinks.instagram]);
const answerLinks = (urls: LeagueLinkUrls, question: string) => leagueFaq(urls).find((item) => item.question === question)!.answer.flatMap((part) => typeof part === "string" ? [] : [part.href]);

describe("league landing (#460)", () => {
  it.each([
    { name: "none set", urls: none, buttons: [], rules: [], help: withoutHelpdesk },
    { name: "the rubric alone", urls: { ...none, rubricUrl: all.rubricUrl }, buttons: [all.rubricUrl], rules: [all.rubricUrl], help: withoutHelpdesk },
    { name: "all three", urls: all, buttons: [all.rubricUrl, all.helpdeskUrl], rules: [all.guidebooks.software, drive, all.rubricUrl], help: [all.helpdeskUrl] },
  ])("links the guidebooks, rubric and helpdesk wherever they are set, the helpdesk in place of Bantuan and the contacts ($name)", ({ urls, buttons, rules, help }) => {
    render(<div><LeagueLinks urls={urls} /></div>);
    expect(screen.queryAllByRole("link").map((link) => [link.getAttribute("href"), link.getAttribute("target")])).toEqual(buttons.map((href) => [href, "_blank"]));
    expect(answerLinks(urls, "Di mana aturan lengkapnya?")).toEqual(rules);
    expect(answerLinks(urls, "Saya punya pertanyaan lain.")).toEqual(help);
  });
});

describe("the guidebooks (#512)", () => {
  it("says they come later and links nothing while none is set", () => {
    const { container } = render(<div><LeagueGuidebooks books={books} /><GuidebookLinks url={null} name="UI/UX Design" /></div>);
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.textContent).toBe("Guidebook dibagikan di sini setelah terbit.".repeat(2));
  });

  it("offers each category's guidebook to view in a new tab and, where it can, to download", () => {
    render(<LeagueGuidebooks books={all.guidebooks} />);
    const view = screen.getByRole("link", { name: "Lihat guidebook UI/UX Design" });
    expect([view.getAttribute("href"), view.getAttribute("target")]).toEqual([drive, "_blank"]);
    expect(screen.getByRole("link", { name: "Unduh guidebook UI/UX Design" }).getAttribute("href")).toBe("https://drive.google.com/uc?export=download&id=1AbC-d_9xYz");
    expect(screen.getByRole("link", { name: "Unduh guidebook Software Development" }).getAttribute("href")).toBe("https://example.com/software.pdf");
    // Business Plan has none yet: it says so beside its name.
    expect(screen.getByText("Business Plan").parentElement!.textContent).toBe("Business Plan Guidebook dibagikan di sini setelah terbit.");
  });

  it("hides Unduh where a plain download isn't possible, and lets a general guidebook stand for categories without their own", () => {
    render(<LeagueGuidebooks books={{ ...books, general: "https://drive.google.com/drive/folders/1AbC", business: "https://example.com/bp.pdf" }} />);
    expect(screen.getAllByRole("listitem").map((item) => item.querySelector("strong")!.textContent)).toEqual(["Semua kategori", "Business Plan"]);
    expect(screen.getByRole("link", { name: "Lihat guidebook Semua kategori" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Unduh guidebook Semua kategori" })).toBeNull();
  });

  it("answers where the full rules are with each guidebook that is set", () => {
    expect(answerLinks({ ...none, guidebooks: { ...books, uiux: drive } }, "Di mana aturan lengkapnya?")).toEqual([drive]);
    const answer = leagueFaq({ ...none, guidebooks: { ...books, uiux: drive } }).find((item) => item.question === "Di mana aturan lengkapnya?")!.answer;
    expect(answer.map((part) => typeof part === "string" ? part : part.text).join("")).toBe("Di guidebook tiap kategori: Software Development (dibagikan setelah terbit), UI/UX Design, dan Business Plan (dibagikan setelah terbit). Tiap guidebook bisa dilihat atau diunduh di bagian Guidebook halaman ini.");
    expect(answerLinks({ ...none, guidebooks: { ...books, general: "https://example.com/umum.pdf" } }, "Di mana aturan lengkapnya?")).toEqual(["https://example.com/umum.pdf"]);
  });
});

describe("the twibbon in the questions (#512)", () => {
  it("leads from how to register to the twibbon maker", () => {
    expect(answerLinks(none, "Bagaimana cara mendaftar?")).toEqual(["/league/twibbon"]);
  });
});

describe("the league's questions (#548)", () => {
  it("shows the home's questions as cards that open one at a time, the first open, with every answer in the page", () => {
    const { container } = render(<LeagueLanding />);
    const cards = [...container.querySelectorAll<HTMLDetailsElement>("#faq details")];
    expect(cards.map((card) => card.querySelector(".league-ask-q")!.textContent)).toEqual(techLeagueFaq.filter((item) => item.home).map((item) => item.question));
    const names = cards.map((card) => card.getAttribute("name"));
    expect(names[0]).toBeTruthy();
    expect(new Set(names).size).toBe(1);
    expect(cards.map((card) => card.open)).toEqual(cards.map((_, index) => index === 0));
    for (const card of cards) expect(card.querySelector(".league-ask-a")!.textContent).not.toBe("");
  });

  it("says the fee leaves out the payment service fee, which is not refunded either (#611)", () => {
    const answer = leagueFaq(none).find((item) => item.question === "Berapa biaya pendaftarannya?")!.answer.join("");
    expect(answer).toContain("ditambah biaya layanan pembayaran dari penyedia pembayaran");
    expect(answer).toContain("QRIS lebih murah daripada virtual account");
    expect(answer).toContain("Biaya pendaftaran dan biaya layanan pembayaran yang sudah dibayar tidak dapat dikembalikan");
  });

  it("says who may enter without limiting it to Indonesia, in the FAQ and on the home (#799)", () => {
    const answer = leagueFaq(none).find((item) => item.question === "Siapa yang bisa ikut?")!.answer.join("");
    expect(answer).toMatch(/^Siswa aktif SMA\/SMK sederajat dan mahasiswa aktif D3, D4, atau S1, dalam tim 2 sampai 4 orang\. Tidak harus member/);
    const { container } = render(<LeagueLanding />);
    expect(container.querySelector(".league-story-line")!.textContent).toBe("Terbuka untuk siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1, dalam tim 2 sampai 4 orang. Tidak harus member GDGoC IPB.");
    expect(`${answer} ${container.textContent}`).not.toContain("di Indonesia");
  });

  it("numbers the Tanya jawab page's cards on across its topics, which the header links to", () => {
    const { container } = render(<LeagueQuestions />);
    const nav = screen.getByRole("navigation", { name: "Topik pertanyaan" });
    for (const link of within(nav).getAllByRole("link")) expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
    expect([...container.querySelectorAll(".league-ask-no")].map((number) => number.textContent)).toEqual(techLeagueFaq.map((_, index) => String(index + 1).padStart(2, "0")));
    expect([...container.querySelectorAll("details")].filter((card) => card.open)).toHaveLength(1);
    // An answer's link out of the site opens in a new tab.
    const external = [...container.querySelectorAll(".league-ask-a a[href^='http']")];
    expect(external.length).toBeGreaterThan(0);
    for (const link of external) expect(link.getAttribute("target")).toBe("_blank");
  });
});
