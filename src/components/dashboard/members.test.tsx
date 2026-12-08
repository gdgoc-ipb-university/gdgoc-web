import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useEffect, useReducer } from "react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { compareMembers, matchesFilters, noFilters, pageSlice, type MemberFilters, type MemberSort } from "@/lib/member-table";
import { instagramChangedLabel } from "@/lib/profile-edit";
import { filterChips } from "./member-filters";
import { MembersPage } from "./members";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor, roleFor, type TestViewer } from "./viewer.testing";

// The members page against a fake Convex: the list is cut and sorted the way `dashboard.members` does it.
type Row = { ownerId: string; fullName: string; email: string; campus: string; studyProgram: string; role: "owner" | "member"; active: boolean; joinedAt: number; memberType: "member" | "core" | "bod" | null; division: string | null; roles: string[]; permissions: string[]; protected: boolean; tagConfirmed: boolean; card?: { number: string; revoked: boolean } | null; photo?: string | null; photoUploaded?: boolean; instagramChangedAt?: number | null; discord?: { username: string | null; linkedAt: number; joinStatus: "pending" | "joined" | "failed"; lastError: string | null } | null; joinedVia?: "league" | null };
const names = ["Adi", "Bima", "Citra", "Dewi", "Eka", "Fajar", "Gita", "Hana", "Indra", "Joko", "Kiki", "Lina", "Mira", "Nadia", "Oki", "Putri", "Qori", "Rania", "Sari", "Tono", "Umar", "Vina", "Wati", "Xena", "Yusuf", "Zahra", "Agus", "Bayu", "Cahya", "Dina"];
const rows: Row[] = names.map((fullName, index) => ({
  ownerId: `u${index}`, fullName, email: `${fullName.toLowerCase()}@example.com`, campus: "IPB University", studyProgram: "Ilmu Komputer",
  role: "member", active: true, joinedAt: Date.UTC(2026, 8, 1) + index * 86_400_000, memberType: "member", division: null, roles: [], permissions: [], protected: false, tagConfirmed: false,
}));
rows[1] = { ...rows[1], memberType: "core", division: "Technical" };
rows[2] = { ...rows[2], active: false };
rows[29] = { ...rows[29], card: { number: "2627-0030", revoked: false } };
rows[28] = { ...rows[28], photo: "https://example.convex.cloud/api/storage/cahya", photoUploaded: true };
const instagramChangedAt = Date.UTC(2026, 10, 12, 3);
rows[27] = { ...rows[27], instagramChangedAt };
rows[26] = { ...rows[26], discord: { username: "agus.dev", linkedAt: instagramChangedAt, joinStatus: "joined", lastError: null } };
rows[25] = { ...rows[25], joinedVia: "league" };
rows[22] = { ...rows[22], roles: ["Moderator Discord"], permissions: ["gogo.manage", "gogo.teachers.manage"] };

const setActive = vi.fn(async () => null);
const setCardRevoked = vi.fn(async () => null);
const removePhoto = vi.fn(async () => null);
const setOprec = vi.fn(async () => null);
const mutations: Record<string, ReturnType<typeof vi.fn>> = { "dashboard:setActive": setActive, "cards:setRevoked": setCardRevoked, "photos:removeFor": removePhoto, "memberOprec:set": setOprec };
// Like Convex, the same arguments return the same object, so results can be compared by reference.
const results = new Map<string, unknown>();
// Filtered and name-sorted views load once through the client rather than subscribing (#471); `loads` counts those reads.
const loads = vi.fn();
const client = { query: async (ref: FunctionReference<"query">, args: Args) => { loads(getFunctionName(ref), args); return list(getFunctionName(ref), args); } };
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: Args | "skip") => {
    if (args === "skip") return undefined;
    const key = `${getFunctionName(ref)}${JSON.stringify(args)}`;
    if (!results.has(key)) results.set(key, list(getFunctionName(ref), args));
    return results.get(key);
  },
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
  useConvex: () => client,
}));
type Args = { search: string; filters: Partial<MemberFilters>; sort?: MemberSort; page: number; pageSize: number };
const healthy = { configured: true, problem: null as string | null, failing: 0, failingMembers: [] as { ownerId: string; name: string }[], removals: 0, removalError: null as string | null };
let health = healthy;
// The member oprec (#464): closed, as on a fresh deployment, until a test changes it.
let oprec = { open: false, message: null as string | null, updatedAt: null as number | null, updatedBy: null as string | null };
const roleIds: Record<string, string> = { "Moderator Discord": "k1moderatordiscordrole0000000000" };
function list(name: string, args: Args) {
  if (name === "discordRoles:health") return health;
  if (name === "memberOprec:status") return { open: oprec.open, message: oprec.message, leagueOpenEarly: false };
  if (name === "memberOprec:panel") return oprec;
  if (name === "dashboard:stats") return { members: 30, owners: 0, withRoles: 1, roles: [{ id: "k1moderatordiscordrole0000000000", name: "Moderator Discord", members: 1 }], core: 1, bod: 0, deactivated: 1, unconfirmed: 1, league: 1, divisions: { Technical: 1 } };
  const filters = { ...noFilters, ...args.filters };
  const matching = rows.filter((row) => matchesFilters({ ...row, owner: row.role === "owner", roles: row.roles.map((name) => roleIds[name] ?? name), league: row.joinedVia === "league" }, filters) && row.fullName.toLowerCase().includes(args.search.toLowerCase()));
  matching.sort(compareMembers(args.sort ?? "joined-desc"));
  const slice = pageSlice(matching.length, args.page, args.pageSize);
  return { rows: matching.slice(slice.start, slice.end), total: matching.length, page: slice.page, pageSize: slice.pageSize, pageCount: slice.pageCount };
}
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/anggota",
  useRouter: () => ({ push }),
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));

const viewer = (role: TestViewer): DashboardViewer => ({ id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: roleFor(role), active: true, onboarded: true, permissions: keysFor(role), roles: role === "admin" ? ["Admin"] : [], memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false });
function show(role: TestViewer = "owner") {
  return render(<ViewerContext.Provider value={viewer(role)}><MembersPage /></ViewerContext.Provider>);
}
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const search = () => window.location.search;

beforeEach(() => {
  health = healthy;
  oprec = { open: false, message: null, updatedAt: null, updatedBy: null };
  results.clear();
  window.history.replaceState(null, "", "/dashboard/anggota");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); setActive.mockClear(); push.mockClear(); loads.mockClear(); sessionStorage.clear(); });

describe("members table", () => {
  // The axe audit walks the whole 25-row table, which took 7 s on a busy CI runner.
  it("is an accessible table with numbered pages", async () => {
    const { container } = show();
    expect(bodyRows()).toHaveLength(25);
    expect(screen.getByRole("status", { name: "" }).textContent).toBe("Menampilkan 1–25 dari 30 anggota");
    // On a phone each row is a card, its cells named (#686).
    expect([...bodyRows()[0].querySelectorAll("td[data-label]")].map((cell) => cell.getAttribute("data-label"))).toEqual(["Sekolah/\u200bkampus", "Akses & status", "Komunitas", "Bergabung"]);
    const pages = screen.getByRole("navigation", { name: "Halaman anggota" });
    expect(within(pages).getByRole("button", { name: "Halaman 1" }).getAttribute("aria-current")).toBe("page");
    expect((within(pages).getByRole("button", { name: "Halaman sebelumnya" }) as HTMLButtonElement).disabled).toBe(true);
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
  }, 20_000);

  it("keeps the page, sort, filter, and page size in the URL", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
    expect(search()).toBe("?page=2");
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Halaman 2" }).getAttribute("aria-current")).toBe("page");

    await user.click(screen.getByRole("button", { name: "Anggota" }));
    expect(search()).toBe("?sort=name-asc");
    expect(screen.getByRole("columnheader", { name: "Anggota" }).getAttribute("aria-sort")).toBe("ascending");
    expect(within(bodyRows()[0]).getByRole("rowheader").textContent).toContain("Adi");

    await user.click(screen.getByRole("button", { name: /Baris per halaman/ }));
    await user.click(await screen.findByRole("option", { name: "10" }));
    expect(search()).toBe("?sort=name-asc&size=10");
    expect(screen.getByRole("button", { name: "Halaman 3" })).toBeTruthy();
  });

  it("filters in a dialog that previews the count, then shows removable chips", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Filter anggota" });
    // The content scrolls on its own; the page's smooth scrolling must not take the wheel.
    expect(dialog.querySelector(".dash-dialog-content")?.hasAttribute("data-lenis-prevent")).toBe(true);
    await user.click(within(dialog).getByRole("radio", { name: /Nonaktif/ }));
    expect(search()).toBe("");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Core Team/ }));
    expect(within(dialog).getByRole("button", { name: "Tidak ada yang cocok" })).toBeTruthy();
    await user.click(within(dialog).getByRole("checkbox", { name: /^Core Team/ }));
    await user.click(within(dialog).getByRole("button", { name: "Tampilkan 1 anggota" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(search()).toBe("?status=deactivated");
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Filter, 1 aktif" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Halaman anggota" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Hapus filter Status: Nonaktif" }));
    expect(search()).toBe("");
    expect(bodyRows()).toHaveLength(25);
  });

  it("filters by the roles given by hand, owners, or no role, with their counts (#702)", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Filter anggota" });
    const group = within(dialog).getByRole("group", { name: /^Peran(?! komunitas)/ });
    expect(within(group).getAllByRole("checkbox").map((box) => box.closest("label")?.textContent)).toEqual(["Pemilik0", "Moderator Discord1", "Tanpa peran29"]);
    await user.click(within(group).getByRole("checkbox", { name: /Moderator Discord/ }));
    await user.click(within(dialog).getByRole("button", { name: "Tampilkan 1 anggota" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(search()).toBe("?role=k1moderatordiscordrole0000000000");
    expect(bodyRows().map((row) => within(row).getByRole("rowheader").textContent)).toEqual([expect.stringContaining("Wati")]);
    expect(screen.getByRole("button", { name: "Hapus filter Peran: Moderator Discord" })).toBeTruthy();
  });

  it("names the roles it knows in the chip and counts the rest, as on the print page that has no names (#702)", () => {
    const admin = "k17adminrole000000000000000000", humas = "k17humasrole000000000000000000";
    const label = (roles: string[], known: { id: string; name: string }[] = []) => filterChips({ ...noFilters, roles }, known).map((chip) => chip.label);
    expect(label(["owner", admin, humas], [{ id: admin, name: "Admin" }])).toEqual(["Peran: Pemilik, Admin, 1 peran lain"]);
    expect(label([admin, humas])).toEqual(["Peran: 2 peran"]);
    expect(label(["none"])).toEqual(["Peran: Tanpa peran"]);
  });

  it("prints everyone matching the filters, or members ticked across pages (#159)", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/dashboard/anggota?community=core&page=1&sort=name-asc");
    show("admin");
    await user.click(screen.getByRole("button", { name: "Cetak kartu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Semua yang cocok (1)" }));
    expect(push).toHaveBeenLastCalledWith("/dashboard/anggota/cetak?community=core");

    window.history.replaceState(null, "", "/dashboard/anggota");
    expect(screen.queryByRole("checkbox", { name: /untuk dicetak/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cetak kartu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Pilih anggota" }));
    const bar = screen.getByRole("region", { name: "Anggota dipilih untuk dicetak" });
    expect(within(bar).getByRole("button", { name: /Cetak yang dipilih/ }).hasAttribute("disabled")).toBe(true);
    await user.click(screen.getByRole("checkbox", { name: "Pilih Dina untuk dicetak" }));
    await user.click(screen.getByRole("checkbox", { name: "Pilih Cahya untuk dicetak" }));
    await user.click(screen.getByRole("button", { name: "Halaman berikutnya" }));
    await user.click(within(bar).getByRole("button", { name: "Pilih semua di halaman ini" }));
    expect(within(bar).getByRole("status").textContent).toBe("7 anggota dipilih");
    await user.click(screen.getByRole("checkbox", { name: "Pilih Adi untuk dicetak" }));
    expect(within(bar).getByRole("status").textContent).toBe("6 anggota dipilih");
    expect(JSON.parse(sessionStorage.getItem("dashboard:anggota:cetak")!)).toEqual(["u29", "u28", "u4", "u3", "u2", "u1"]);
    await user.click(within(bar).getByRole("button", { name: /Cetak yang dipilih/ }));
    expect(push).toHaveBeenLastCalledWith("/dashboard/anggota/cetak?pilihan=1");
    await user.click(within(bar).getByRole("button", { name: "Hapus pilihan" }));
    expect(sessionStorage.getItem("dashboard:anggota:cetak")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /untuk dicetak/ })).toBeNull();
  });

  it("waits for typing to stop before searching, and replaces the history entry", async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Cari nama anggota"), "rania");
    expect(search()).toBe("");
    await waitFor(() => expect(search()).toBe("?q=rania"));
    expect(window.history.pushState).not.toHaveBeenCalled();
    expect(bodyRows()).toHaveLength(1);
  });

  it("groups owner actions in a menu and asks before deactivating", async () => {
    const user = userEvent.setup();
    show("owner");
    await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
    const menu = screen.getByRole("menu", { name: "Kelola Dina" });
    expect(within(within(menu).getByRole("group", { name: "Akses" })).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Atur peran"]);
    await user.click(within(within(menu).getByRole("group", { name: "Status" })).getByRole("menuitem", { name: "Nonaktifkan" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Nonaktifkan?" });
    expect(dialog.textContent).toContain("Nonaktifkan Dina?");
    await user.click(within(dialog).getByRole("button", { name: "Ya, nonaktifkan" }));
    expect(setActive).toHaveBeenCalledWith({ ownerId: "u29", active: false });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  // Roles are given on the member's page now (#701); the menu only leads there.
  it("leads owners from the menu to the member's roles, and badges a Moderator Discord (#673)", async () => {
    const user = userEvent.setup();
    show("owner");
    expect(within(screen.getByRole("row", { name: /Wati/ })).getByText("Moderator Discord")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
    await user.click(screen.getByRole("menuitem", { name: "Atur peran" }));
    expect(push).toHaveBeenCalledWith("/dashboard/anggota/u29#peran");
  });

  it("badges the roles given by hand, and leaves tag roles to the community tag (#702)", async () => {
    // Yusuf's Technical Core Team tag is confirmed by staff, so he handles Tech Support by its tag role; Xena chose hers
    // and is not yet confirmed. Neither was given a role by hand. Rania was given two.
    const [yusuf, xena, rania] = [rows[24], rows[23], rows[17]];
    rows[24] = { ...yusuf, memberType: "core", division: "Technical", tagConfirmed: true, permissions: ["techSupport.handle"] };
    rows[23] = { ...xena, memberType: "core", division: "Technical" };
    rows[17] = { ...rania, roles: ["Admin", "Humas Tech League"], permissions: ["members.view", "members.manage"], protected: true };
    try {
      const user = userEvent.setup();
      show("owner");
      const row = (name: string) => bodyRows().find((item) => within(item).queryByText(name))!;
      const badges = (name: string) => [...row(name).querySelectorAll(".dash-badges > .dash-badges > .dash-role")].map((badge) => badge.textContent);
      expect(badges("Yusuf")).toEqual(["Member"]);
      expect(badges("Xena")).toEqual(["Member"]);
      expect(badges("Rania")).toEqual(["Admin", "Humas Tech League"]);
      await user.click(screen.getByRole("button", { name: "Kelola Yusuf" }));
      const menu = screen.getByRole("menu", { name: "Kelola Yusuf" });
      expect(within(within(menu).getByRole("group", { name: "Akses" })).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Atur peran"]);
      await user.keyboard("{Escape}");
      // Confirming a self-declared Technical tag says what it opens.
      await user.click(screen.getByRole("button", { name: "Kelola Xena" }));
      await user.click(screen.getByRole("menuitem", { name: "Konfirmasi peran komunitas" }));
      expect((await screen.findByRole("alertdialog")).textContent).toContain("antrean Tech Support");
    } finally { rows[24] = yusuf; rows[23] = xena; rows[17] = rania; }
  });

  it("blocks a member's card from the status group, after asking", async () => {
    const user = userEvent.setup();
    show("admin");
    await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
    const status = within(screen.getByRole("menu", { name: "Kelola Dina" })).getByRole("group", { name: "Status" });
    expect(within(status).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Nonaktifkan", "Blokir kartu"]);
    await user.click(within(status).getByRole("menuitem", { name: "Blokir kartu" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Blokir kartu?" });
    await user.click(within(dialog).getByRole("button", { name: "Ya, blokir kartu" }));
    expect(setCardRevoked).toHaveBeenCalledWith({ ownerId: "u29", revoked: true });
    // A member who has not opened their card has nothing to block.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Kelola Cahya" }));
    expect(within(screen.getByRole("menu", { name: "Kelola Cahya" })).queryByRole("menuitem", { name: "Blokir kartu" })).toBeNull();
  });

  it("shows a member's photo in their row and lets staff remove an uploaded one, after asking", async () => {
    const user = userEvent.setup();
    show("admin");
    const row = screen.getByRole("link", { name: "Cahya" }).closest("tr") as HTMLElement;
    expect(row.querySelector("img.account-avatar")?.getAttribute("src")).toBe("https://example.convex.cloud/api/storage/cahya");
    await user.click(screen.getByRole("button", { name: "Kelola Cahya" }));
    await user.click(screen.getByRole("menuitem", { name: "Hapus foto profil" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Hapus foto profil?" });
    await user.click(within(dialog).getByRole("button", { name: "Ya, hapus foto profil" }));
    expect(removePhoto).toHaveBeenCalledWith({ ownerId: "u28" });
    // A member who never uploaded one has nothing to remove.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
    expect(within(screen.getByRole("menu", { name: "Kelola Dina" })).queryByRole("menuitem", { name: "Hapus foto profil" })).toBeNull();
  });

  it("marks members who changed their Instagram username, with the day (#235)", () => {
    show("admin");
    const changed = bodyRows().find((row) => within(row).queryByRole("link", { name: "Bayu" }))!;
    const label = within(changed).getByText(instagramChangedLabel(instagramChangedAt));
    expect(label.getAttribute("title")).toBe("12 Nov 2026, 10.00 WIB");
    expect(bodyRows().filter((row) => within(row).queryByText(/^Instagram diubah/))).toHaveLength(1);
  });

  it("shows the Discord account of members who linked one (#242)", () => {
    show("admin");
    const linked = bodyRows().find((row) => within(row).queryByRole("link", { name: "Agus" }))!;
    const handle = within(linked).getByText("agus.dev");
    expect(handle.textContent).toBe("Discord: agus.dev");
    expect(handle.getAttribute("title")).toBe("Discord: agus.dev");
    expect(bodyRows().filter((row) => within(row).queryByTitle(/^Discord/))).toHaveLength(1);
  });

  it("tells staff whose Discord roles aren't in sync, and why the sync is off (#243)", () => {
    show("admin");
    expect(screen.queryByText(/Peran Discord/)).toBeNull();
    cleanup();
    health = { ...healthy, failing: 7, failingMembers: ["Adi", "Bima", "Citra", "Dewi", "Eka"].map((name, index) => ({ ownerId: `u${index}`, name })), removals: 1, removalError: "Bot belum boleh mengatur peran Member." };
    results.clear();
    show("admin");
    const notice = screen.getByText(/^Peran Discord 7 anggota belum tersinkron/).closest(".app-notice")! as HTMLElement;
    expect(within(notice).getByText(/^Peran Discord 7 anggota/).textContent).toContain("Adi, Bima, Citra, Dewi, Eka dan 2 lainnya");
    expect(within(notice).getByRole("link", { name: "Bima" }).getAttribute("href")).toBe("/dashboard/anggota/u1");
    expect(within(notice).getByText(/belum tercabut dari 1 akun Discord/).textContent).toContain("Bot belum boleh mengatur peran Member.");
    cleanup();
    health = { ...healthy, configured: false, problem: "DISCORD_ROLE_IDS tidak valid: peran core disebut dua kali." };
    results.clear();
    show("admin");
    expect(screen.getByText(/^Sinkronisasi peran Discord mati\./).textContent).toBe("Sinkronisasi peran Discord mati. DISCORD_ROLE_IDS tidak valid: peran core disebut dua kali.");
  });

  it("offers admins, who don't manage roles, no access changes, and links every row to the member's page", async () => {
    const user = userEvent.setup();
    show("admin");
    expect(screen.getByRole("link", { name: "Lihat detail Dina" }).getAttribute("href")).toBe("/dashboard/anggota/u29");
    await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
    const menu = screen.getByRole("menu", { name: "Kelola Dina" });
    expect(within(menu).queryByRole("group", { name: "Akses" })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Nonaktifkan" })).toBeTruthy();
    await act(async () => { await user.keyboard("{Escape}"); });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("leaves accounts whose roles change other people's access to owners (#702)", async () => {
    const [dina] = [rows[29]];
    rows[29] = { ...dina, roles: ["Admin"], permissions: ["members.view", "members.manage"], protected: true };
    try {
      const user = userEvent.setup();
      show("admin");
      await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
      expect(within(screen.getByRole("menu", { name: "Kelola Dina" })).queryByRole("group", { name: "Status" })).toBeNull();
      cleanup(); results.clear();
      show("owner");
      await user.click(screen.getByRole("button", { name: "Kelola Dina" }));
      const status = within(screen.getByRole("menu", { name: "Kelola Dina" })).getByRole("group", { name: "Status" });
      expect(within(status).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Blokir kartu"]);
    } finally { rows[29] = dina; }
  });

  it("marks members who joined through Tech League, and filters to them (#464)", async () => {
    window.history.replaceState(null, "", "/dashboard/anggota?league=1");
    show("admin");
    await screen.findByRole("table");
    expect(bodyRows().map((row) => within(row).getByRole("rowheader").textContent)).toEqual([expect.stringContaining("Zahra")]);
    expect(within(bodyRows()[0]).getByText("via Tech League")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Filter aktif" }).textContent).toContain("Lewat Tech League");
    await userEvent.setup().click(screen.getByRole("button", { name: "Filter, 1 aktif" }));
    expect(screen.getByRole("radio", { name: /Lewat Tech League/ })).toHaveProperty("checked", true);
  });
});

describe("whole-list views load once (#471)", () => {
  it("subscribes to the plain list, and loads a filtered one once, again after a change and on return to the tab", async () => {
    const user = userEvent.setup();
    show("admin");
    expect(bodyRows()).toHaveLength(25);
    expect(loads).not.toHaveBeenCalled();

    window.history.pushState(null, "", "/dashboard/anggota?status=deactivated");
    await waitFor(() => expect(bodyRows().map((row) => within(row).getByRole("rowheader").textContent)).toEqual([expect.stringContaining("Citra")]));
    expect(loads).toHaveBeenCalledTimes(1);
    expect(loads).toHaveBeenLastCalledWith("dashboard:members", expect.objectContaining({ filters: expect.objectContaining({ status: "deactivated" }) }));

    await user.click(screen.getByRole("button", { name: "Kelola Citra" }));
    await user.click(await screen.findByRole("menuitem", { name: "Aktifkan kembali" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Aktifkan kembali?" })).getByRole("button", { name: "Ya, aktifkan kembali" }));
    expect(setActive).toHaveBeenCalledWith({ ownerId: "u2", active: true });
    await waitFor(() => expect(loads).toHaveBeenCalledTimes(2));

    // Back in the tab right after a load: not again. Later: again.
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(loads).toHaveBeenCalledTimes(2);
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(loads).toHaveBeenCalledTimes(3));
  });

  it("sorts by name from a load, not a subscription", async () => {
    window.history.replaceState(null, "", "/dashboard/anggota?sort=name-asc");
    show("admin");
    await screen.findByRole("table");
    expect(within(bodyRows()[0]).getByRole("rowheader").textContent).toContain("Adi");
    expect(loads).toHaveBeenCalledTimes(1);
  });
});

describe("member oprec on Anggota (#464)", () => {
  it("shows admins where it stands, without the switch", () => {
    show("admin");
    expect(screen.getByText(/Oprec member sedang ditutup/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Buka oprec" })).toBeNull();
  });

  it("lets owners open it with a message, after asking", async () => {
    const user = userEvent.setup();
    show("owner");
    const panel = screen.getByRole("region", { name: "Oprec member" });
    expect(within(panel).getByText("Ditutup")).toBeTruthy();
    expect(within(panel).getByText(/^Belum pernah diubah/)).toBeTruthy();
    await user.type(within(panel).getByRole("textbox", { name: /Pesan di halaman publik/ }), "Batch 2 dibuka sampai 28 Februari.");
    await user.click(within(panel).getByRole("button", { name: "Buka oprec" }));
    const dialog = screen.getByRole("alertdialog", { name: "Buka oprec member?" });
    expect(setOprec).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Ya, buka oprec" }));
    expect(setOprec).toHaveBeenCalledWith({ open: true, message: "Batch 2 dibuka sampai 28 Februari." });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(within(panel).getByRole("status").textContent).toBe("Oprec member dibuka.");
  });

  it("names who closed it and when, and says what the public pages will show before closing", async () => {
    oprec = { open: true, message: "Batch 2 dibuka sampai 28 Februari.", updatedAt: Date.UTC(2026, 11, 1, 3), updatedBy: "Pemilik Satu" };
    const user = userEvent.setup();
    show("owner");
    const panel = screen.getByRole("region", { name: "Oprec member" });
    expect(within(panel).getByText(/^Terakhir diubah oleh Pemilik Satu, /)).toBeTruthy();
    const field = within(panel).getByRole("textbox", { name: /Pesan di halaman publik/ });
    expect((field as HTMLTextAreaElement).value).toBe("Batch 2 dibuka sampai 28 Februari.");
    await user.clear(field);
    await user.type(field, "Batch berikutnya sekitar Juli.");
    await user.click(within(panel).getByRole("button", { name: "Tutup oprec" }));
    const dialog = screen.getByRole("alertdialog", { name: "Tutup oprec member?" });
    expect(dialog.textContent).toContain("Halaman publik akan menulis: “Batch berikutnya sekitar Juli.”");
    await user.click(within(dialog).getByRole("button", { name: "Ya, tutup oprec" }));
    expect(setOprec).toHaveBeenCalledWith({ open: false, message: "Batch berikutnya sekitar Juli." });
  });

  it("saves the message alone without asking, and refuses one over 200 characters", async () => {
    const user = userEvent.setup();
    show("owner");
    const panel = screen.getByRole("region", { name: "Oprec member" });
    const save = within(panel).getByRole("button", { name: "Simpan pesan" });
    expect(save).toHaveProperty("disabled", true);
    const field = within(panel).getByRole("textbox", { name: /Pesan di halaman publik/ });
    await user.click(field);
    await user.paste("x".repeat(201));
    expect(within(panel).getByText(/200 karakter/)).toBeTruthy();
    expect(save).toHaveProperty("disabled", true);
    expect(within(panel).getByRole("button", { name: "Buka oprec" })).toHaveProperty("disabled", true);
    await user.clear(field);
    await user.type(field, "Batch berikutnya sekitar Februari.");
    await user.click(save);
    expect(setOprec).toHaveBeenCalledWith({ open: false, message: "Batch berikutnya sekitar Februari." });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
