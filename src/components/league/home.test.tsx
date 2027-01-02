import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { techLeague } from "@/lib/tech-league";
import { LeagueTeamHome } from "./home";

// The team's steps in Dashboard Peserta (#459, #512) against a fake backend, on a fixed clock: Status Tim and Pendaftaran
// are rendered together, each in its own wrapper, as the two pages the menu opens.
const register = vi.fn(async () => null);
const queries: Record<string, unknown> = {};
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => getFunctionName(ref) === "league:register" ? register : vi.fn(async () => null),
}));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const team = {
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null,
  members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")],
};
const mine = (extra: object = {}) => ({ eligible: true as const, openEarly: false, member: false, profile, team, ...extra });
const early = { wave: "early", price: null, payBy: Date.parse("2026-12-12T23:59:59.999+07:00"), lockedAt: Date.parse("2026-12-07T14:30:00+07:00") };
function show(data: ReturnType<typeof mine>, forming: "upcoming" | "open" | "closed" = "open") {
  queries["league:mine"] = data;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const steps = (section: "status" | "pendaftaran") => <div data-section={section}><LeagueTeamHome mine={data as any} forming={forming} onInvite={() => {}} section={section} /></div>;
  return render(<>{steps("status")}{steps("pendaftaran")}</>);
}
const next = () => screen.getByRole("region", { name: screen.getByText("LANGKAH BERIKUTNYA").nextElementSibling!.textContent! });
const section = (name: "status" | "pendaftaran") => document.querySelector<HTMLElement>(`[data-section="${name}"]`)!;
/** A step where its body is: Pendaftaran on its own page, the others on Status Tim. */
const step = (title: string) => within(section(title === "Pendaftaran" ? "pendaftaran" : "status")).getByRole("heading", { level: 2, name: title }).closest("li")!;
/** The illustration beside an element's words, by file name. */
const art = (element: Element) => element.querySelector("img.league-peserta-art")?.getAttribute("src")?.replace("/league/art/", "") ?? null;
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.parse("2026-12-07T14:30:00+07:00")); });
afterEach(() => { cleanup(); vi.useRealTimers(); register.mockClear(); });

// The tests set the guidebooks they need; each starts from none set, whatever the season's are.
const seasonBooks = { ...techLeague.guidebooks };
beforeEach(() => { Object.assign(techLeague.guidebooks, { general: null, software: null, uiux: null, business: null }); });
afterEach(() => { Object.assign(techLeague.guidebooks, seasonBooks); });

describe("league team home", () => {
  it("on 7 December asks the captain of a ready team to register in the early wave, and registers once the terms are ticked", async () => {
    const user = userEvent.setup();
    const { container } = show(mine());
    expect(next().textContent).toContain("Daftarkan timmu");
    expect(next().textContent).toContain("Sebelum Rabu, 9 Desember 2026, 23.59 WIB");
    expect(next().textContent).toContain("2 hari 9 jam lagi");
    expect(step("Tim").textContent).toContain("Tim Hujan · Software Development · 2 dari 4 anggota");
    // Status Tim says where registration stands and links its section; the next step leads there too.
    const standing = within(section("status")).getByRole("heading", { level: 2, name: "Pendaftaran" }).closest("li")!;
    expect(standing.textContent).toContain("Belum terdaftar");
    expect(standing.querySelector(".league-step-body")).toBeNull();
    expect(within(standing).getByRole("link", { name: /^Buka Pendaftaran/ }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    expect(within(next()).getByRole("link", { name: /^Daftarkan tim/ }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    const registration = step("Pendaftaran");
    expect(registration.textContent).toContain("Belum terdaftar");
    expect(registration.textContent).toContain("Sekarang Gelombang awal, sampai Rabu, 9 Desember 2026, 23.59 WIB. Biaya pendaftaran per tim: Rp69.000, belum termasuk biaya layanan pembayaran.");
    await user.click(within(registration).getByRole("button", { name: "Daftar" }));
    expect(register).not.toHaveBeenCalled();
    expect(within(registration).getByRole("alert").textContent).toContain("Centang persetujuan");
    await user.click(within(registration).getByRole("checkbox", { name: "Kami sudah membaca Syarat Penggunaan." }));
    await user.click(within(registration).getByRole("button", { name: "Daftar" }));
    expect(register).toHaveBeenCalledWith({ accepted: true });
    await accessible(container);
  });

  it("in the break between waves names the regular opening at 10.00 WIB with a countdown, not a closed registration (#825)", async () => {
    vi.setSystemTime(Date.parse("2026-12-10T07:30:00+07:00"));
    const { container, unmount } = show(mine());
    expect(next().querySelector("h2")?.textContent).toBe("Daftarkan timmu mulai 10.00 WIB");
    expect(next().textContent).toContain("Gelombang awal sudah ditutup. Daftar lalu mengunci gelombang reguler dan harganya untuk timmu: Rp79.000 per tim, belum termasuk biaya layanan pembayaran.");
    expect(next().textContent).toContain("Dibuka Kamis, 10 Desember 2026, 10.00 WIB");
    expect(next().textContent).toContain("2 jam 30 menit lagi");
    expect(container.textContent).not.toContain("sudah ditutup pada");
    const registration = step("Pendaftaran");
    expect(registration.textContent).toContain("Gelombang awal sudah ditutup. Registrasi reguler dibuka Kamis, 10 Desember 2026, pukul 10.00 WIB. Tombol Daftar muncul di sini saat itu.");
    expect(within(registration).queryByRole("button", { name: "Daftar" })).toBeNull();
    // The last-hours banner is over by then.
    expect(screen.queryByRole("complementary")).toBeNull();
    await accessible(container);
    unmount();
    // A teammate is told the captain registers; at 10.00 the captain can.
    show(mine({ team: { ...team, captain: false } }));
    expect(next().querySelector("h2")?.textContent).toBe("Kaptenmu mendaftarkan tim mulai 10.00 WIB");
    cleanup();
    vi.setSystemTime(Date.parse("2026-12-10T10:00:00+07:00"));
    show(mine());
    expect(next().querySelector("h2")?.textContent).toBe("Daftarkan timmu");
    expect(step("Pendaftaran").textContent).toContain("Sekarang Gelombang reguler");
  });

  it("counts the early wave's last hours down for a team that has not registered, until 23.59 WIB on 9 December (#825)", () => {
    vi.setSystemTime(Date.parse("2026-12-09T20:15:00+07:00"));
    show(mine());
    const [banner] = screen.getAllByRole("complementary", { name: "Batas gelombang awal" });
    expect(banner.textContent).toContain("Gelombang awal berakhir 23.59 WIB");
    expect(banner.textContent).toContain("Rp69.000 per tim");
    expect(banner.textContent).toContain("3 jam 44 menit lagi");
    expect(within(banner).getByRole("link", { name: /^Daftarkan tim/ }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    cleanup();
    // Not for a team whose lock holds, nor the day before.
    show(mine({ team: { ...team, lock: early } }));
    expect(screen.queryByRole("complementary")).toBeNull();
    cleanup();
    vi.setSystemTime(Date.parse("2026-12-08T23:59:00+07:00"));
    show(mine());
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("shows a registered team its locked wave, price and deadline, and when payment opens", () => {
    // Registered where the deployment opens teams early, before payment opened on 7 December.
    vi.setSystemTime(Date.parse("2026-12-06T10:00:00+07:00"));
    show(mine({ team: { ...team, captain: false, lock: early } }));
    expect(next().textContent).toContain("Bayar pendaftaran");
    expect(next().textContent).toContain("Pembayaran dibuka 7 Desember 2026 di menu Pendaftaran. Kapten timmu yang membayar.");
    expect(next().textContent).toContain("Sebelum Sabtu, 12 Desember 2026, 23.59 WIB");
    const registration = step("Pendaftaran");
    expect(registration.textContent).toContain("Menunggu pembayaran");
    // The lock was made while prices were null, so it reads its wave's price as the guidebooks set it.
    expect(registration.textContent).toContain("Gelombang awal · Rp69.000 · bayar sebelum Sabtu, 12 Desember 2026, 23.59 WIB");
    expect(within(registration).queryByRole("button", { name: "Daftar" })).toBeNull();
  });

  it("gives a withdrawn team no next step, only where it stands (#589)", () => {
    show(mine({ team: { ...team, lock: early, withdrawnAt: Date.UTC(2026, 11, 20, 3) } }));
    expect(document.getElementById("league-next-title")).toBeNull();
    expect(document.querySelector(".league-team-state")?.textContent).toContain("Mengundurkan diri");
    expect(document.querySelector(".league-team-state")?.textContent).toContain("Panitia mengonfirmasi pengunduran diri tim Minggu, 20 Desember 2026, 10.00 WIB.");
  });

  it("tells a member a captain removed who did it and when, and leads to another team while teams form (#672)", async () => {
    const removal = { teamName: "Tim Hujan", captainName: "Rania Putri", at: Date.parse("2026-12-07T14:10:00+07:00") };
    const { container } = show(mine({ team: null, removal }));
    expect(within(next()).getByRole("heading").textContent).toBe("Kamu dikeluarkan dari Tim Hujan");
    expect(next().textContent).toContain("Rania Putri, kapten Tim Hujan, mengeluarkanmu dari tim Senin, 7 Desember 2026, 14.10 WIB. Dokumen pendaftaranmu di tim itu ikut terhapus.");
    expect(within(next()).getByRole("link", { name: /^Bentuk tim/ }).getAttribute("href")).toBe("#league-step-tim");
    // The forms are right there, in the open Tim step.
    expect(within(step("Tim")).getByRole("heading", { name: "Bentuk timmu." })).toBeTruthy();
    expect(within(step("Tim")).getByLabelText("Kode undangan")).toBeTruthy();
    await accessible(container);
    cleanup();

    show(mine({ team: null, removal }), "closed");
    expect(next().textContent).toContain("Pendaftaran tim sudah ditutup, jadi kamu tidak bisa bergabung ke tim lain musim ini.");
    expect(within(next()).queryByRole("link")).toBeNull();
  });

  it("lets the captain register again at the day's wave once the deadline passed unpaid", () => {
    vi.setSystemTime(Date.parse("2026-12-13T08:00:00+07:00"));
    show(mine({ team: { ...team, lock: early } }));
    expect(next().textContent).toContain("Daftarkan timmu lagi");
    const registration = step("Pendaftaran");
    expect(registration.textContent).toContain("Batas bayar lewat");
    expect(registration.textContent).toContain("Batas bayar Sabtu, 12 Desember 2026, 23.59 WIB sudah lewat tanpa pembayaran");
    expect(registration.textContent).toContain("Sekarang Gelombang reguler");
  });

  it("tells a teammate which members still need a profile, and that the captain registers", () => {
    const waiting = { ...team, captain: false, inviteCode: null, members: [member("m1", "Rania Putri", { captain: true }), member("m2", "Bima Sakti", { you: true }), member("m3", "Sari Dewi", { profile: false })] };
    show(mine({ team: waiting }));
    expect(next().textContent).toContain("Tunggu profil anggota timmu");
    expect(next().textContent).toContain("Sari Dewi belum melengkapi profil peserta.");
    const tim = step("Tim");
    expect(tim.textContent).toContain("1 profil belum lengkap");
    expect(within(tim).getAllByRole("listitem")[2].textContent).toContain("Profil peserta belum lengkap");
    expect(step("Pendaftaran").textContent).toContain("Kapten mendaftarkan tim setelah tim berisi minimal 2 orang dan semua profil peserta lengkap.");
    expect(within(step("Pendaftaran")).getByRole("link", { name: /^Buka Status Tim/ }).getAttribute("href")).toBe("/league/peserta");

    cleanup();
    show(mine({ team: { ...waiting, members: waiting.members.slice(0, 2) } }));
    expect(next().textContent).toContain("Kapten timmu yang mendaftarkan tim");
    expect(step("Pendaftaran").textContent).toContain("Kapten timmu yang mendaftarkan tim.");
  });

  it("before 7 December says when teams open, with a countdown, and lets the profile be changed", async () => {
    vi.setSystemTime(Date.parse("2026-12-04T18:00:00+07:00"));
    show(mine({ team: null }), "upcoming");
    expect(next().textContent).toContain("Bentuk tim mulai 7 Desember");
    expect(within(next()).queryByRole("link")).toBeNull();
    expect(next().textContent).toContain("Dibuka Senin, 7 Desember 2026, 14.00 WIB");
    expect(next().textContent).toContain("2 hari 20 jam lagi");
    expect(step("Tim").textContent).toContain("Dibuka 7 Desember 2026");
    const profil = step("Profil");
    expect(within(profil).queryByLabelText(/^Nama lengkap/)).toBeNull();
    await userEvent.click(within(profil).getByRole("button", { name: "Ubah profil" }));
    expect((within(profil).getByLabelText(/^Nama lengkap/) as HTMLInputElement).value).toBe("Rania Putri");
  });

  it("points a participant without a team to #cari-tim once the link is set, and only while teams can form (#462)", () => {
    const findTeam = () => screen.queryByRole("region", { name: "Belum punya tim?" });
    show(mine({ team: null }));
    expect(findTeam()).toBeNull();
    cleanup();
    Object.assign(techLeague, { cariTimUrl: "https://discord.gg/cari-tim" });
    try {
      show(mine({ team: null }));
      const card = within(step("Tim")).getByRole("region", { name: "Belum punya tim?" });
      expect(within(card).getByRole("link", { name: /^Buka #cari-tim/ }).getAttribute("href")).toBe("https://discord.gg/cari-tim");
      cleanup();

      vi.setSystemTime(Date.parse("2026-12-04T18:00:00+07:00"));
      show(mine({ team: null }), "upcoming");
      expect(findTeam()).toBeTruthy();
      cleanup();
      // A team still forming keeps the Tim step open, without the pointer.
      for (const [data, forming] of [[mine({ team: { ...team, members: team.members.slice(0, 1) } }), "open"], [mine({ team: null }), "closed"]] as const) {
        show(data, forming);
        expect(step("Tim").querySelector(".league-step-body"), forming).toBeTruthy();
        expect(findTeam(), forming).toBeNull();
        cleanup();
      }
    } finally {
      Object.assign(techLeague, { cariTimUrl: null });
    }
  });

  it("asks the captain to confirm reading their category's guidebook only once its link is set, and links it (#512)", () => {
    const books = { ...techLeague.guidebooks };
    show(mine());
    const consent = within(step("Pendaftaran")).getByRole("checkbox").closest("label")!;
    expect(within(consent).queryByRole("link", { name: /guidebook/ })).toBeNull();
    cleanup();
    try {
      // Another category's guidebook is not this team's.
      Object.assign(techLeague.guidebooks, { uiux: "https://example.com/uiux.pdf" });
      show(mine());
      expect(within(step("Pendaftaran")).queryByRole("link", { name: /guidebook/ })).toBeNull();
      cleanup();
      Object.assign(techLeague.guidebooks, { software: "https://example.com/software.pdf" });
      show(mine());
      const linked = within(step("Pendaftaran")).getByRole("checkbox", { name: "Kami sudah membaca guidebook Software Development dan Syarat Penggunaan." }).closest("label")!;
      const guidebook = within(linked).getByRole("link", { name: "guidebook Software Development" });
      expect([guidebook.getAttribute("href"), guidebook.getAttribute("target")]).toEqual(["https://example.com/software.pdf", "_blank"]);
    } finally {
      Object.assign(techLeague.guidebooks, books);
    }
  });

  it("stands Gogo beside the next step by what it asks: something to do, waiting, done, or a closed door", () => {
    const paid = { amount: 71281, price: 69000, fee: 2281, paidAt: Date.parse("2026-12-10T10:00:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
    const cases = [
      [mine(), "open", "gogo-megaphone.png", null],
      [mine({ team: { ...team, captain: false, lock: early } }), "open", "gogo-idle.png", null],
      [mine({ team: { ...team, lock: early, paid } }), "open", "gogo-thumbs-up.png", "gogo-thumbs-up.png"],
      [mine({ team: null }), "closed", "gogo-detective.png", "object-ticket.png"],
      [mine({ team: null }), "upcoming", "gogo-idle.png", "object-ticket.png"],
    ] as const;
    for (const [data, forming, gogo, registration] of cases) {
      show(data, forming);
      expect([forming, art(next()), art(step("Pendaftaran"))]).toEqual([forming, gogo, registration]);
      // Decoration: the words beside it say everything.
      expect(next().querySelector("img")?.getAttribute("alt")).toBe("");
      cleanup();
    }
  });

  it("links the rubric and helpdesk once each is set (#460)", () => {
    const urls = { rubricUrl: techLeague.rubricUrl, helpdeskUrl: techLeague.helpdeskUrl };
    const { container } = show(mine());
    expect(container.querySelector(".league-actions")).toBeNull();
    cleanup();
    Object.assign(techLeague, { rubricUrl: "https://example.com/rubrik", helpdeskUrl: "https://example.com/helpdesk" });
    try {
      show(mine());
      expect(screen.getByRole("link", { name: /^Lihat rubrik penilaian/ }).getAttribute("href")).toBe("https://example.com/rubrik");
      expect(screen.getByRole("link", { name: /^Tanya helpdesk/ }).getAttribute("href")).toBe("https://example.com/helpdesk");
      expect(screen.queryByRole("link", { name: /^Baca guidebook/ })).toBeNull();
    } finally {
      Object.assign(techLeague, urls);
    }
  });
});
