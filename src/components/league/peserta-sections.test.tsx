import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { techLeague } from "@/lib/tech-league";
import { PesertaShell } from "./peserta";
import { PesertaDocuments, PesertaHelp, PesertaWorks } from "./peserta-sections";

// Dashboard Peserta's sections that are not built yet (#512), against a fake Convex on 7 December 2026: each says what
// it will hold and when it opens, and offers nothing that does nothing.
let pathname = "/league/peserta/dokumen";
const queries: Record<string, unknown> = {};
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: () => vi.fn(async () => null),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false,
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const paid = { amount: 69000, paidAt: Date.parse("2026-12-10T10:00:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
const mine = (extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team, ...extra });
function show(section: "dokumen" | "karya" | "bantuan", data = mine()) {
  pathname = `/league/peserta/${section}`;
  queries["league:mine"] = data;
  const Section = { dokumen: PesertaDocuments, karya: PesertaWorks, bantuan: PesertaHelp }[section];
  return render(<PesertaShell><Section /></PesertaShell>);
}
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-07T09:30:00+07:00")); });
afterEach(() => { cleanup(); vi.useRealTimers(); for (const key of Object.keys(queries)) delete queries[key]; });

describe("Dashboard Peserta's menu", () => {
  it("lists the five sections in the guidebooks' order and marks the one in view", () => {
    show("karya");
    const links = within(screen.getByRole("navigation", { name: "Menu Dashboard Peserta" })).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")])).toEqual([
      ["Status Tim", "/league/peserta", null], ["Pendaftaran", "/league/peserta/pendaftaran", null], ["Dokumen", "/league/peserta/dokumen", null],
      ["Karya", "/league/peserta/karya", "page"], ["Bantuan", "/league/peserta/bantuan", null],
    ]);
  });
});

describe("Dokumen", () => {
  it("says the upload is not open yet, lists the three documents, and who uploads them", async () => {
    const { container } = show("dokumen");
    const section = screen.getByRole("region", { name: "Dokumen pendaftaran" });
    expect(section.textContent).toContain("Belum dibuka");
    expect(section.querySelector("img")?.getAttribute("src")).toBe("/league/art/object-clipboard.png");
    expect(within(section).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Bukti pelajar atau mahasiswa aktif: kartu pelajar, KTM, atau surat keterangan aktif.",
      "Bukti mengikuti Instagram @gdgoc.ipb.",
      "Bukti unggahan twibbon Tech League di Instagram masing-masing, dengan menandai @gdgoc.ipb.",
    ]);
    expect(section.textContent).toContain("Tim Hujan berisi 2 anggota. Kapten mengunggah dokumen semua anggota di sini begitu unggahan dibuka.");
    expect(section.textContent).toContain("Daftar dan pembayaran tidak menunggu dokumen");
    // Nothing to press until the upload exists (#520).
    expect(within(section).queryByRole("button")).toBeNull();
    expect(section.querySelector("input")).toBeNull();
    await accessible(container);
  });

  it("sends a participant without a team to Status Tim", () => {
    show("dokumen", mine({ team: null }));
    const link = within(screen.getByRole("region", { name: "Dokumen pendaftaran" })).getByRole("link", { name: "Bentuk atau gabung ke tim di Status Tim" });
    expect(link.getAttribute("href")).toBe("/league/peserta");
  });
});

describe("Karya", () => {
  it("says when uploads open and close from the season's settings, with a countdown", async () => {
    expect(techLeague.submission.closesAt).toBe(techLeague.timeline.find((item) => item.label === "Batas pengumpulan karya dan poster")?.start);
    const { container } = show("karya");
    const section = screen.getByRole("region", { name: "Pengumpulan karya" });
    expect(section.textContent).toContain("Dibuka 21 Desember 2026");
    expect([section.querySelector("img")?.getAttribute("src"), section.querySelector("img")?.getAttribute("alt")]).toEqual(["/league/art/object-rocket.png", ""]);
    expect(section.textContent).toContain("Unggahan ditutup Rabu, 6 Januari 2027, 23.59 WIB.");
    expect(section.textContent).toContain("Dibuka Senin, 21 Desember 2026, 00.00 WIB");
    expect(section.textContent).toContain("13 hari 14 jam lagi");
    const registration = within(section).getByRole("link", { name: "menu Pendaftaran" });
    expect(registration.getAttribute("href")).toBe("/league/peserta/pendaftaran");
    expect(registration.closest("p")?.textContent).toBe("Selesaikan pendaftaran Tim Hujan di menu Pendaftaran sebelum Senin, 4 Januari 2027, 23.59 WIB.");
    expect(within(section).queryByRole("button")).toBeNull();
    await accessible(container);
  });

  it("tells a paid team to get on with its work, and a participant without a team to form one", () => {
    show("karya", mine({ team: { ...team, paid } }));
    expect(screen.getByRole("region", { name: "Pengumpulan karya" }).textContent).toContain("Tim Hujan sudah terdaftar. Sambil menunggu, kerjakan karya Software Development timmu.");
    cleanup();
    show("karya", mine({ team: null }));
    expect(screen.getByRole("link", { name: "Bentuk atau gabung ke tim di Status Tim" })).toBeTruthy();
  });

  it("stops promising the opening day once it has come, and says when it closed", () => {
    vi.setSystemTime(Date.parse("2026-12-21T08:00:00+07:00"));
    show("karya");
    const open = screen.getByRole("region", { name: "Pengumpulan karya" });
    expect(open.textContent).toContain("Sedang disiapkan");
    expect(open.querySelector("img")?.getAttribute("src")).toBe("/league/art/object-hourglass.png");
    expect(open.textContent).toContain("Batasnya tetap Rabu, 6 Januari 2027, 23.59 WIB");
    expect(open.textContent).not.toContain("Dibuka Senin");
    cleanup();
    vi.setSystemTime(Date.parse("2027-01-07T08:00:00+07:00"));
    show("karya");
    expect(screen.getByRole("region", { name: "Pengumpulan karya" }).textContent).toContain("Pengumpulan karya dan poster ditutup Rabu, 6 Januari 2027, 23.59 WIB.");
  });
});

describe("Bantuan", () => {
  it("links the questions page and says where reports and the category's contact will be, with no phone number", async () => {
    const { container } = show("bantuan");
    const section = screen.getByRole("region", { name: "Bantuan" });
    expect(within(section).getByRole("link", { name: /^Buka Tanya jawab/ }).getAttribute("href")).toBe("/league/faq");
    expect(within(section).getByRole("link", { name: "Instagram @gdgoc.ipb" }).getAttribute("href")).toMatch(/^https:\/\/www\.instagram\.com\//);
    expect(section.textContent).toContain("Narahubung Software Development untuk Tim Hujan ditampilkan di sini setelah ditetapkan panitia.");
    expect(section.textContent).not.toMatch(/\d{8,}/);
    expect(section.querySelector("img")?.getAttribute("src")).toBe("/league/art/gogo-megaphone.png");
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
