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
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect([link.getAttribute("href"), link.hasAttribute("download")]).toEqual([proposal.href, true]);
      const file = join(process.cwd(), "public", proposal.href);
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(4 * 1024 * 1024);
    }
  });

  it("names its heading in plain words behind the drawn lettering, and reads a missing benefit as Tidak", () => {
    render(<PartnerPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Partner dan sponsor Tech League" }).querySelector(".league-partner-title")?.getAttribute("aria-hidden")).toBe("true");
    const table = screen.getByRole("region", { name: "Perbandingan benefit paket sponsorship" });
    expect(within(within(table).getByRole("row", { name: /Logo pada e-certificate/ })).getAllByRole("cell").map((cell) => cell.querySelector(".visually-hidden")?.textContent)).toEqual(["Tidak", "Tidak", "Ya", "Ya"]);
  });

  it("has its own canonical, and names the partnership team as the chapter's contact", () => {
    expect(metadata.alternates?.canonical).toMatch(/\/partner$/);
    const { container } = render(<PartnerPage />);
    expect(jsonLd(container)[0]).toMatchObject({ "@type": "Organization", contactPoint: { contactType: "partnership" } });
  });
});
