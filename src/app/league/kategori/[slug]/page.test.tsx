import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { leagueCategories, type LeagueJudging } from "@/lib/league-categories";
import { leagueWorks } from "@/lib/league-submission";
import { techLeague } from "@/lib/tech-league";
import CategoryPage, { generateMetadata, generateStaticParams } from "./page";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));
const notFound = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }));
vi.mock("next/navigation", () => ({ notFound, usePathname: () => "/" }));

// Before team registration opens: a guest's button reads "Daftar Sekarang".
beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const jsonLd = (container: HTMLElement) => Array.from(container.querySelectorAll("script[type='application/ld+json']"), (script) => JSON.parse(script.textContent ?? "null"));

describe("a category's page (#549)", () => {
  it("is built for the three categories alone", async () => {
    expect(generateStaticParams()).toEqual([{ slug: "software-development" }, { slug: "ui-ux-design" }, { slug: "business-plan" }]);
    await expect(CategoryPage(params("data-ai"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("says what the category is and what a team hands in, with the deadline, and leads to the other two", async () => {
    const category = leagueCategories[1];
    const { container } = render(await CategoryPage(params(category.slug)));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("UI/UX Design");
    expect(container.textContent).toContain(category.description);
    const work = screen.getByRole("heading", { name: "Yang dikumpulkan" }).closest("section")!;
    // The guidebook's list (#559), then what finalists do.
    // Karya's own list (`leagueWorks`), each with its format and hint.
    expect(within(work).getAllByRole("listitem").map((item) => item.querySelector("strong")?.textContent)).toEqual(leagueWorks.uiux.map((field) => field.required ? field.label : `${field.label} (opsional)`));
    expect(within(work).getAllByRole("listitem")[0].textContent).toContain("PDF, maksimal 10 MB. Memakai template proposal panitia.");
    expect(work.textContent).toContain("paling lambat 6 Januari 2027, pukul 23.59 WIB");
    expect(work.textContent).toContain(category.final);
    expect(screen.getByRole("link", { name: /^Daftar Sekarang/ }).getAttribute("href")).toBe("/league/daftar");
    const others = screen.getByRole("heading", { name: "Kategori lain" }).closest("section")!;
    expect(within(others).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/league/kategori/software-development", "/league/kategori/business-plan"]);
    // Every milestone of the season, from the configuration.
    const dates = screen.getByRole("heading", { name: "Tanggal penting" }).closest("section")!;
    expect([...dates.querySelectorAll("time")].map((time) => time.getAttribute("datetime"))).toEqual(techLeague.milestones.map((step) => step.start));
  });

  it("describes the category for search engines as an event inside the season's, with its own title and canonical", async () => {
    const { container } = render(await CategoryPage(params("business-plan")));
    const [event, trail] = jsonLd(container);
    expect(event).toMatchObject({ "@type": "Event", name: "Business Plan · Tech League GDGoC IPB 2026/27", superEvent: { "@id": `${techLeague.url}#event` } });
    expect(event.url).toMatch(/\/kategori\/business-plan$/);
    expect(trail.itemListElement.map((item: { name: string }) => item.name)).toEqual(["Beranda", "Tech League", "Business Plan"]);
    const metadata = await generateMetadata(params("business-plan"));
    expect(metadata.title).toBe("Business Plan · Tech League");
    expect(metadata.alternates?.canonical).toMatch(/\/kategori\/business-plan$/);
    expect(metadata.description).toContain("Yang dikumpulkan: proposal, Business Model Canvas, model keuangan, poster karya, surat pernyataan orisinalitas.");
  });

  it("gives the guidebook's AI-agent rules, judging weights that add up to 100 in each part, the prizes and the contact (#559)", async () => {
    for (const category of leagueCategories) {
      const parts: LeagueJudging["parts"] = [...category.criteria.preliminary.parts, ...category.criteria.final.parts];
      for (const part of parts) expect(part.items.reduce((sum, item) => sum + item.weight, 0)).toBe(100);
      const { container } = render(await CategoryPage(params(category.slug)));
      const rules = screen.getByRole("heading", { name: "Syarat agen AI" }).nextElementSibling!;
      expect(rules.querySelectorAll("li")).toHaveLength(category.agentRules.length);
      const judging = screen.getByRole("heading", { name: "Penilaian" }).closest("section")!;
      expect(judging.querySelectorAll("dt")).toHaveLength(parts.reduce((sum, part) => sum + part.items.length, 0));
      expect(within(screen.getByRole("heading", { name: "Penghargaan" }).closest("section")!).getAllByRole("listitem").map((item) => item.querySelector("strong")?.textContent)).toEqual(["Juara 1", "Juara 2", "Juara 3", "Juara Favorit"]);
      const contact = screen.getByRole("link", { name: new RegExp(category.contact.name) });
      expect(contact.getAttribute("href")).toBe(`https://wa.me/${category.contact.phone.slice(1)}`);
      expect(container.textContent).toContain("Agentic Era: Human-AI Collaboration in the Digital Economy");
      cleanup();
    }
  });
});
