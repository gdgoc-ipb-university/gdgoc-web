import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { techLeague } from "@/lib/tech-league";
import { PesertaShell } from "./peserta";
import { PesertaHelp } from "./peserta-sections";

// Dashboard Peserta's section that is not built yet (#512), against a fake backend on 7 December 2026: it says what it
// will hold, and offers nothing that does nothing. Karya is `works.test.tsx` and Dokumen `documents.test.tsx`.
let pathname = "/league/peserta/bantuan";
const queries: Record<string, unknown> = {};
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), useSession: () => ({ data: { user: { email: "rania@example.com", image: null } } }) } }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, submissionsOpenEarly: false, submissionsClosesAt: Date.parse("2027-01-06T23:59:59.999+07:00"), documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), member: false, profile, team, ...extra });
function show(section: "bantuan", data = mine()) {
  pathname = `/league/peserta/${section}`;
  queries["league:mine"] = data;
  const Section = { bantuan: PesertaHelp }[section];
  return render(<PesertaShell><Section /></PesertaShell>);
}
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-07T14:30:00+07:00")); });
afterEach(() => { cleanup(); vi.useRealTimers(); for (const key of Object.keys(queries)) delete queries[key]; });

// The tests set the guidebooks they need; each starts from none set, whatever the season's are.
const seasonBooks = { ...techLeague.guidebooks };
beforeEach(() => { Object.assign(techLeague.guidebooks, { general: null, software: null, uiux: null, business: null }); });
afterEach(() => { Object.assign(techLeague.guidebooks, seasonBooks); });

describe("Bantuan", () => {
  it("shows the team's category's guidebook, or every category's before there is a team (#512)", () => {
    show("bantuan");
    expect(screen.getByRole("region", { name: "Bantuan" }).textContent).toContain("Aturan lengkap Software Development ada di guidebook-nya. Guidebook dibagikan di sini setelah terbit.");
    cleanup();
    const books = { ...techLeague.guidebooks };
    Object.assign(techLeague.guidebooks, { software: "https://example.com/software.pdf", business: "https://example.com/bp.pdf" });
    try {
      show("bantuan");
      const section = screen.getByRole("region", { name: "Bantuan" });
      expect(within(section).getByRole("link", { name: "Unduh guidebook Software Development" }).getAttribute("href")).toBe("https://example.com/software.pdf");
      expect(within(section).queryByRole("link", { name: /Business Plan/ })).toBeNull();
      cleanup();
      show("bantuan", mine({ team: null }));
      const all = screen.getByRole("region", { name: "Bantuan" });
      expect(within(all).getAllByRole("link", { name: /^Lihat guidebook/ }).map((link) => link.getAttribute("aria-label"))).toEqual(["Lihat guidebook Software Development", "Lihat guidebook Business Plan"]);
      expect(all.textContent).toContain("UI/UX Design Guidebook dibagikan di sini setelah terbit.");
    } finally {
      Object.assign(techLeague.guidebooks, books);
    }
  });

  it("says where reports and the category's contact will be, with no phone number", async () => {
    const { container } = show("bantuan");
    const section = screen.getByRole("region", { name: "Bantuan" });
    expect(within(section).getByRole("link", { name: "Instagram @gdgoc.ipb" }).getAttribute("href")).toMatch(/^https:\/\/www\.instagram\.com\//);
    expect(section.textContent).toContain("Narahubung Software Development untuk Tim Hujan ditampilkan di sini setelah ditetapkan panitia.");
    expect(section.textContent).not.toMatch(/\d{8,}/);
    expect(within(section).queryByRole("link", { name: /^Tanya helpdesk/ })).toBeNull();
    await accessible(container);
  });

  it("links Program & Development's form once it is set, and stops sending reports to Instagram", () => {
    const url = techLeague.helpdeskUrl;
    Object.assign(techLeague, { helpdeskUrl: "https://example.com/helpdesk" });
    try {
      show("bantuan", mine({ team: null }));
      const section = screen.getByRole("region", { name: "Bantuan" });
      expect(within(section).getByRole("link", { name: /^Tanya helpdesk/ }).getAttribute("href")).toBe("https://example.com/helpdesk");
      expect(within(section).queryByRole("link", { name: "Instagram @gdgoc.ipb" })).toBeNull();
      expect(section.textContent).toContain("Narahubung kategori timmu ditampilkan di sini setelah kamu punya tim dan panitia menetapkannya.");
    } finally {
      Object.assign(techLeague, { helpdeskUrl: url });
    }
  });
});
