import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { categoryHref, leagueCategories, whatsapp, type LeagueJudging } from "gdgoc-api/packages/shared/src/lib/league-categories";
import { guidebookFor } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";
import CategoryPage, { generateMetadata } from "./page";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));
const notFound = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }));
vi.mock("next/navigation", () => ({ notFound, usePathname: () => "/" }));

afterEach(cleanup);

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const jsonLd = (container: HTMLElement) => Array.from(container.querySelectorAll("script[type='application/ld+json']"), (script) => JSON.parse(script.textContent ?? "null"));

describe("a category's page (#549)", () => {
  it("is a 404 for a slug that is not a category", async () => {
    await expect(CategoryPage(params("data-ai"))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(generateMetadata(params("data-ai"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  // Each guidebook's "Tautan Penting", in its order, at Program & Development's short links (#656).
  it.each([
    { slug: "software-development", templates: [["Template Surat Pernyataan Orisinalitas", "https://ipb.link/orisinalitas-tech-league"], ["Template Cover Proposal", "https://ipb.link/cover-proposal-tech-league"]] },
    { slug: "ui-ux-design", templates: [["Template Surat Pernyataan Orisinalitas", "https://ipb.link/orisinalitas-tech-league"], ["Template Cover Proposal", "https://ipb.link/cover-proposal-tech-league"], ["Template Proposal UIUX", "https://ipb.link/proposal-uiux-tech-league"]] },
    { slug: "business-plan", templates: [["Template Surat Pernyataan Orisinalitas", "https://ipb.link/orisinalitas-tech-league"], ["Template Cover Proposal", "https://ipb.link/cover-proposal-tech-league"], ["Template Proposal BPC", "https://ipb.link/proposal-bpc-tech-league"], ["Template Business Model Canvas", "https://ipb.link/bmc-tech-league"], ["Template Model Keuangan", "https://ipb.link/modeluang-tech-league"]] },
  ])("lists $slug's templates under Narahubung dan template, each opening in a new tab", async ({ slug, templates }) => {
    const { container } = render(await CategoryPage(params(slug)));
    const help = container.querySelector<HTMLElement>("[aria-labelledby='league-category-help']")!;
    const links = within(help.querySelector("ul")!).getAllByRole("link");
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute("href")])).toEqual(templates);
    for (const link of links) expect(link.getAttribute("target")).toBe("_blank");
  });

  it.each(leagueCategories)("weighs $name's judging to 100 in each part (#559)", (category) => {
    for (const part of [...category.criteria.preliminary.parts, ...category.criteria.final.parts]) expect(part.items.reduce((sum, item) => sum + item.weight, 0)).toBe(100);
  });

  it.each(leagueCategories)("shows $name, leads to the other two and to its contact on WhatsApp, and has its own canonical inside the season's event", async (category) => {
    const { container } = render(await CategoryPage(params(category.slug)));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(category.name);
    const others = container.querySelector<HTMLElement>("[aria-labelledby='league-category-others']")!;
    expect(within(others).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(leagueCategories.filter((other) => other !== category).map(categoryHref));
    expect(screen.getByRole("link", { name: new RegExp(category.contact.name) }).getAttribute("href")).toBe(whatsapp(category.contact.phone));
    const [event] = jsonLd(container);
    expect(event.superEvent).toEqual({ "@id": `${techLeague.url}#event` });
    expect(event.url).toMatch(new RegExp(`/kategori/${category.slug}$`));
    const metadata = await generateMetadata(params(category.slug));
    expect(metadata.alternates?.canonical).toBe(event.url);
    expect(metadata.title).toBe(`${category.name} — Tech League GDGoC IPB`);
    expect(metadata.openGraph).toMatchObject({ title: metadata.title, url: event.url, images: [{ url: event.image }] });
    expect(event.image).toContain(`/brand/share/${category.slug}.jpg`);
  });

  it.each(leagueCategories)("gives $name's theme and AI-agent criteria as its guidebook does, and its guidebook to open and download", async (category) => {
    const { container } = render(await CategoryPage(params(category.slug)));
    const theme = container.querySelector<HTMLElement>("[aria-labelledby='league-category-themes']")!;
    expect(theme.textContent).toContain(category.theme);
    expect(within(theme).getAllByRole("listitem").map((item) => item.querySelector("strong")?.textContent)).toEqual(category.agentRules.map((rule) => rule.title));
    const book = guidebookFor(category.track);
    if (book) expect(screen.getByRole("link", { name: `Unduh guidebook ${category.name}` }).getAttribute("href")).toBe(book);
  });

  it.each(leagueCategories)("gives $name's final and each judging note as its guidebook words them (#656)", async (category) => {
    const { container } = render(await CategoryPage(params(category.slug)));
    const text = (id: string) => container.querySelector<HTMLElement>(`[aria-labelledby='${id}']`)!.textContent;
    expect(text("league-category-work")).toContain(category.final);
    const stages: LeagueJudging[] = [category.criteria.preliminary, category.criteria.final];
    const notes = [...stages.map((stage) => stage.note), "note" in category.criteria ? category.criteria.note : undefined].filter(Boolean);
    for (const note of notes) expect(text("league-category-judging")).toContain(note);
  });
});
