import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { communityLinks } from "@/lib/community";
import type { LeagueLinkUrls } from "@/lib/league-status";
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
// Without a helpdesk, other questions go to Bantuan in Dashboard Peserta, each category's contact and Instagram (#559).
const withoutHelpdesk = expect.arrayContaining(["/league/peserta/bantuan", communityLinks.instagram]);
const answerLinks = (urls: LeagueLinkUrls, question: string) => leagueFaq(urls).find((item) => item.question === question)!.answer.flatMap((part) => typeof part === "string" ? [] : [part.href]);

describe("league landing (#460)", () => {
  it.each([
    { name: "none set", urls: none, buttons: [], rules: [], help: withoutHelpdesk },
    { name: "the rubric alone", urls: { ...none, rubricUrl: all.rubricUrl }, buttons: [all.rubricUrl], rules: [all.rubricUrl], help: withoutHelpdesk },
    { name: "all three", urls: all, buttons: [all.guidebookUrl, all.rubricUrl, all.helpdeskUrl], rules: [all.guidebookUrl, all.rubricUrl], help: [all.helpdeskUrl] },
  ])("links the guidebook, rubric and helpdesk wherever they are set, the helpdesk in place of Bantuan and the contacts ($name)", ({ urls, buttons, rules, help }) => {
    render(<div><LeagueLinks urls={urls} /></div>);
    expect(screen.queryAllByRole("link").map((link) => [link.getAttribute("href"), link.getAttribute("target")])).toEqual(buttons.map((href) => [href, "_blank"]));
    expect(answerLinks(urls, "Di mana aturan lengkapnya?")).toEqual(rules);
    expect(answerLinks(urls, "Saya punya pertanyaan lain.")).toEqual(help);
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
