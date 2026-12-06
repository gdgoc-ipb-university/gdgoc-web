import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { partnerProposals } from "@/lib/league-partner";
import PartnerPage, { metadata } from "./page";

vi.mock("@/components/league/header", () => ({ LeagueHeader: () => null }));
vi.mock("@/components/league/footer", () => ({ LeagueFooter: () => null }));
afterEach(cleanup);

const jsonLd = (container: HTMLElement) => Array.from(container.querySelectorAll("script[type='application/ld+json']"), (script) => JSON.parse(script.textContent ?? "null"));

describe("the partner and sponsor page (#550)", () => {
  it("offers both proposals as PDFs to download, each a file in public/ under 4 MB", () => {
    render(<PartnerPage />);
    for (const proposal of Object.values(partnerProposals)) {
      const links = screen.getAllByRole("link", { name: new RegExp(`^${proposal.label}`) });
      // In the hero and in the contact.
      expect(links.length).toBeGreaterThanOrEqual(2);
      for (const link of links) expect([link.getAttribute("href"), link.hasAttribute("download")]).toEqual([proposal.href, true]);
      const file = join(process.cwd(), "public", proposal.href);
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(4 * 1024 * 1024);
    }
  });

  it("carries the proposals' content as text: the figures, the audience and the contact", () => {
    const { container } = render(<PartnerPage />);
    // The lettering is drawn for the eye; the heading's name is the plain words.
    expect(screen.getByRole("heading", { level: 1, name: "Partner dan sponsor Tech League" }).querySelector(".league-partner-title")?.getAttribute("aria-hidden")).toBe("true");
    for (const text of ["150", "714.023", "86,8%", "Partnership Team — Tech League 2027", "Annas", "+62 821-1082-6459"]) expect(container.textContent).toContain(text);
    expect(within(screen.getByRole("heading", { name: "Tentang Tech League" }).closest("section")!).getAllByRole("link", { name: /Software Development|UI\/UX Design|Business Plan/ }).map((link) => link.getAttribute("href")))
      .toEqual(["/league/kategori/software-development", "/league/kategori/ui-ux-design", "/league/kategori/business-plan"]);
  });

  it("is in search with its own title and canonical, and names the partnership team as the chapter's contact", () => {
    expect(metadata.title).toBe("Partner & Sponsor Tech League");
    expect(metadata.alternates?.canonical).toMatch(/\/partner$/);
    const { container } = render(<PartnerPage />);
    const [organization, trail] = jsonLd(container);
    expect(organization).toMatchObject({ "@type": "Organization", contactPoint: { contactType: "partnership", telephone: "+62-821-1082-6459" } });
    expect(trail.itemListElement.map((item: { name: string }) => item.name)).toEqual(["Beranda", "Tech League", "Partner & Sponsor"]);
  });
});
