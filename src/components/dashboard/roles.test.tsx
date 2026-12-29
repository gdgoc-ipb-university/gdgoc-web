import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { apiError } from "@/lib/backend/api-error.stub";
import { getFunctionName, type FunctionReference } from "convex/server";
import { permissions, roleLimits, type Permission } from "@/lib/permissions";
import { MemberRoles, NewRolePage, RolePage, RolesPage } from "./roles";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// The Peran pages (#701) against a fake backend.
const roleRow = (id: string, name: string, extra: Partial<{ description: string; permissions: Permission[]; tagDivision: string | null; system: boolean; members: number }> = {}) =>
  ({ id, name, description: "", permissions: [] as Permission[], tagDivision: null as string | null, system: false, members: 0, updatedAt: 1, ...extra });
const listed = [
  roleRow("r1", "Admin", { description: "Semua halaman pengurus.", permissions: keysFor("admin"), system: true, members: 3 }),
  roleRow("r2", "Humas Tech League", { permissions: ["league.view", "league.manage"] }),
  roleRow("r3", "Tim Teknis", { permissions: ["gogo.manage"], tagDivision: "Technical", members: 4 }),
];
const editing = {
  ...roleRow("r2", "Humas Tech League", { description: "Kontak sekolah.", permissions: ["league.view", "league.manage"] }),
  members: [{ ownerId: "u1", name: "Rania Putri", active: true, since: 1 }, { ownerId: "u2", name: "Bima Sakti", active: true, since: 2 }],
  byTag: [],
};
const found = [{ ownerId: "u3", name: "Sari Wulandari", tag: "Core Team · Technical" }];
const held = (role: ReturnType<typeof roleRow>, how: "hand" | "tag" | null, since: number | null = null) => ({ ...role, held: how, since });
const memberRoles = { owner: false, active: true, roles: [
  held(listed[0], "hand", Date.parse("2026-11-02T10:00:00+07:00")), held(listed[1], null), held(listed[2], "tag"),
  held(roleRow("r4", "Pengunduh data", { permissions: ["members.view", "members.export"] }), null),
] };
const data: Record<string, unknown> = { "roles:list": listed, "roles:get": editing, "roles:candidates": found, "roles:memberRoles": memberRoles };
const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "roles:create": vi.fn(async () => "r9"),
  "roles:update": vi.fn(async () => null),
  "roles:assign": vi.fn(async () => null),
  "roles:unassign": vi.fn(async () => null),
  "roles:remove": vi.fn(async () => null),
};
const push = vi.fn();
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : data[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
}));
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/peran");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});

const owner: DashboardViewer = {
  id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "owner", active: true, onboarded: true, permissions: keysFor("owner"), roles: [],
  memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false,
};
/** A member whose roles give Admin's keys and `roles.manage`, so the keys Admin lacks stay locked. */
const manager: Partial<DashboardViewer> = { role: "member", permissions: keysFor("admin", ["roles.manage"]) };
const show = (node: React.ReactNode, extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...owner, ...extra }}>{node}</ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
const key = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) }) as HTMLInputElement;
const summary = () => screen.getByText(/izin dipilih|Belum ada izin/).textContent;

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); push.mockClear(); Object.values(mutations).forEach((fn) => fn.mockClear());
  data["roles:list"] = listed; data["roles:get"] = editing; data["roles:memberRoles"] = memberRoles;
});

describe("the roles list", () => {
  it("shows owners first, then each role with what it opens and who holds it", async () => {
    const { container } = show(<RolesPage />);
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("heading").textContent)).toEqual(["Pemilik", "Admin", "Humas Tech League", "Tim Teknis"]);
    expect(rows[0].textContent).toContain(`Semua ${permissions.length} izin`);
    expect(within(rows[0]).queryByRole("link")).toBeNull();
    expect(rows[1].textContent).toContain("Bawaan");
    expect(rows[1].textContent).toContain("Semua halaman pengurus.");
    expect(rows[1].textContent).toContain(`${keysFor("admin").length} izin`);
    expect(rows[1].textContent).toContain("3 anggota");
    expect(rows[2].textContent).toContain("2 izin1 membuka data pribadiBelum diberikan");
    expect(rows[3].textContent).toContain("Otomatis · Technical");
    expect(rows[3].textContent).toContain("4 anggota lewat tag");
    expect(screen.getByRole("link", { name: "Humas Tech League" }).getAttribute("href")).toBe("/dashboard/peran/r2");
    expect(screen.getByRole("link", { name: "Buat peran" }).getAttribute("href")).toBe("/dashboard/peran/baru");
    await accessible(container);
  });

  it("stops offering a new role at the limit", () => {
    data["roles:list"] = Array.from({ length: roleLimits.roles }, (_, index) => roleRow(`r${index}`, `Peran ${index}`));
    show(<RolesPage />);
    expect(screen.queryByRole("link", { name: "Buat peran" })).toBeNull();
    expect(screen.getByText(/^Sudah ada/, { selector: "[role=status]" }).textContent).toContain(`Sudah ada ${roleLimits.roles} peran`);
  });

  it("pages the roles in the browser, owners on every page, and follows a page past the end back (#787)", async () => {
    data["roles:list"] = Array.from({ length: 30 }, (_, index) => roleRow(`r${index}`, `Peran ${index + 1}`));
    window.history.replaceState(null, "", "/dashboard/peran?size=10&page=8");
    show(<RolesPage />);
    await waitFor(() => expect(window.location.search).toBe("?page=3&size=10"));
    const headings = () => [...document.querySelectorAll(".dash-roles-item h2")].map((heading) => heading.textContent);
    expect(headings()).toEqual(["Pemilik", ...Array.from({ length: 10 }, (_, index) => `Peran ${index + 21}`)]);
    expect(screen.getByText(/^Menampilkan/).textContent).toBe("Menampilkan 21–30 dari 30 peran");
    await userEvent.click(within(screen.getByRole("navigation", { name: "Halaman peran" })).getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?size=10");
    expect(headings()[1]).toBe("Peran 1");
  });

  it("explains how to seed the system roles when there are none", () => {
    data["roles:list"] = [];
    show(<RolesPage />);
    expect(screen.getByRole("heading", { name: "Peran bawaan belum dibuat." })).toBeTruthy();
    expect(screen.getByText("Pilih “Buat peran” untuk mengatur izin anggota.")).toBeTruthy();
  });
});

describe("a new role", () => {
  it("ticks the keys a chosen key needs along with it, counts what opens personal data, and creates the role", async () => {
    const { container } = show(<NewRolePage />);
    expect(summary()).toBe("Belum ada izin: peran ini tidak membuka halaman pengurus mana pun.");
    await userEvent.click(key("Kelola anggota"));
    expect(key("Lihat anggota").checked).toBe(true);
    expect(key("Lihat anggota").disabled).toBe(true);
    expect(key("Lihat anggota").closest("label")?.textContent).toContain("Ikut dengan “Kelola anggota”.");
    expect(summary()).toBe("2 izin dipilih, 1 membuka data pribadi.");
    expect(screen.getByRole("group", { name: /^Anggota/ }).querySelector("legend span")?.textContent).toBe("2 dari 5");

    await userEvent.click(key("Kelola anggota"));
    expect(key("Lihat anggota").checked).toBe(false);
    expect(key("Lihat anggota").disabled).toBe(false);
    await userEvent.click(key("Kelola anggota"));

    await userEvent.type(screen.getByLabelText(/Nama peran/), "Pendamping anggota");
    await userEvent.type(screen.getByLabelText(/Deskripsi/), "Membantu data anggota.");
    await accessible(container);
    await userEvent.click(screen.getByRole("button", { name: "Buat peran" }));
    expect(mutations["roles:create"]).toHaveBeenCalledWith({ name: "Pendamping anggota", description: "Membantu data anggota.", permissions: ["members.view", "members.manage"], tagDivision: null });
    expect(push).toHaveBeenCalledWith("/dashboard/peran/r9");
  });

  it("asks for a name before saving", async () => {
    show(<NewRolePage />);
    await userEvent.click(screen.getByRole("button", { name: "Buat peran" }));
    expect(screen.getByText("Isi nama peran.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/Nama peran/));
    expect(mutations["roles:create"]).not.toHaveBeenCalled();
  });

  it("locks the keys the viewer does not hold", () => {
    show(<NewRolePage />, manager);
    expect(key("Unduh data pribadi").disabled).toBe(true);
    expect(key("Unduh data pribadi").closest("label")?.getAttribute("data-kind")).toBe("locked");
    expect(key("Unduh data pribadi").closest("label")?.textContent).toContain("Kamu tidak memegang izin ini");
    expect(key("Kelola peran").disabled).toBe(false);
    expect(key("Kelola anggota").disabled).toBe(false);
  });

  it("toggles a key from the keyboard", async () => {
    show(<NewRolePage />);
    key("Kelola Gogo").focus();
    await userEvent.keyboard(" ");
    expect(key("Kelola Gogo").checked).toBe(true);
    await userEvent.keyboard(" ");
    expect(key("Kelola Gogo").checked).toBe(false);
  });

  it("makes a role given by tag", async () => {
    show(<NewRolePage />);
    await userEvent.type(screen.getByLabelText(/Nama peran/), "Tim Teknis");
    await userEvent.click(key("Kelola Gogo"));
    await userEvent.click(screen.getByRole("button", { name: /Otomatis untuk tag/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Core Team & BoD Technical" }));
    await userEvent.click(screen.getByRole("button", { name: "Buat peran" }));
    expect(mutations["roles:create"]).toHaveBeenCalledWith({ name: "Tim Teknis", description: "", permissions: ["gogo.manage"], tagDivision: "Technical" });
  });
});

describe("a role's page", () => {
  it("edits the role and says the change is live", async () => {
    const { container } = show(<RolePage id="r2" />);
    expect(screen.getByRole("heading", { level: 1, name: "Humas Tech League" })).toBeTruthy();
    expect((screen.getByLabelText(/Nama peran/) as HTMLInputElement).value).toBe("Humas Tech League");
    expect(key("Kelola Tech League").checked).toBe(true);
    expect(key("Lihat Tech League").disabled).toBe(true);
    await accessible(container);

    await userEvent.clear(screen.getByLabelText(/Nama peran/));
    await userEvent.type(screen.getByLabelText(/Nama peran/), "Humas TL");
    await userEvent.click(key("Periksa dokumen Tech League"));
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    expect(mutations["roles:update"]).toHaveBeenCalledWith({
      id: "r2", name: "Humas TL", description: "Kontak sekolah.", permissions: ["league.view", "league.manage", "league.documents.review"], tagDivision: null,
    });
    // Said in the bar by the button, where the eye is after saving a long form.
    expect(await screen.findByText("Tersimpan dan sudah berlaku.")).toBeTruthy();
    expect(screen.getByText("Tersimpan dan sudah berlaku.").parentElement?.textContent).toBe("Tersimpan dan sudah berlaku.3 izin dipilih, 2 membuka data pribadi.");
    await userEvent.type(screen.getByLabelText(/Deskripsi/), "!");
    expect(screen.queryByText("Tersimpan dan sudah berlaku.")).toBeNull();
  });

  it("keeps a role given by hand off the tag rule", () => {
    show(<RolePage id="r2" />);
    const trigger = screen.getByRole("button", { name: /Otomatis untuk tag/ });
    expect(trigger.hasAttribute("disabled") || trigger.getAttribute("data-disabled") === "true").toBe(true);
    expect(screen.getByText(/sudah diberikan langsung ke 2 anggota/)).toBeTruthy();
  });

  it("locks the tag rule when the role carries a key the viewer lacks", () => {
    data["roles:get"] = { ...editing, permissions: ["members.view", "members.export"], members: [] };
    show(<RolePage id="r2" />, manager);
    const trigger = screen.getByRole("button", { name: /Otomatis untuk tag/ });
    expect(trigger.hasAttribute("disabled") || trigger.getAttribute("data-disabled") === "true").toBe(true);
    expect(screen.getByText(/butuh semua izin peran ini/)).toBeTruthy();
    expect(key("Unduh data pribadi").checked).toBe(true);
    expect(key("Unduh data pribadi").disabled).toBe(true);
  });

  it("shows what the server refused", async () => {
    mutations["roles:update"].mockRejectedValueOnce(apiError({ code: "ROLE_NAME_TAKEN", message: "Sudah ada peran bernama “Admin”." }));
    show(<RolePage id="r2" />);
    await userEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Sudah ada peran bernama “Admin”.");
    expect(alert.closest(".dash-role-savebar")).toBeTruthy();
    expect(screen.queryByText("Tersimpan dan sudah berlaku.")).toBeNull();
  });

  it("lists who holds the role, gives it to a member found by name, and takes it back", async () => {
    const { container } = show(<RolePage id="r2" />);
    const holders = screen.getByRole("region", { name: "Pemegang" });
    expect(within(holders).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Rania PutriSejak 1 Jan 1970/), expect.stringMatching(/^Bima SaktiSejak 1 Jan 1970/),
    ]);
    expect(within(holders).getByRole("link", { name: "Rania Putri" }).getAttribute("href")).toBe("/dashboard/anggota/u1");
    await accessible(container);

    await userEvent.click(screen.getByRole("button", { name: "Beri peran" }));
    expect(screen.getByText("Cari lalu pilih anggota yang akan diberi peran ini.")).toBeTruthy();
    await userEvent.type(screen.getByRole("combobox", { name: "Beri ke anggota" }), "Sar");
    await userEvent.click(await screen.findByRole("option", { name: /Sari Wulandari/ }));
    await userEvent.click(screen.getByRole("button", { name: "Beri peran" }));
    expect(mutations["roles:assign"]).toHaveBeenCalledWith({ roleId: "r2", ownerId: "u3" });
    expect(await within(holders).findByText("Peran diberikan ke Sari Wulandari.")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Cabut peran dari Rania Putri" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cabut peran" }));
    expect(mutations["roles:unassign"]).toHaveBeenCalledWith({ roleId: "r2", ownerId: "u1" });
    expect(await within(holders).findByText("Peran dicabut dari Rania Putri.")).toBeTruthy();
  });

  it("lists a tag role's holders apart, and gives or takes it only by tag", () => {
    data["roles:get"] = { ...editing, tagDivision: "Technical", members: [], byTag: [{ ownerId: "u4", name: "Dimas Teknis" }] };
    show(<RolePage id="r2" />);
    const holders = screen.getByRole("region", { name: "Pemegang" });
    expect(holders.textContent).toContain("Otomatis untuk Core Team dan BoD Technical");
    expect(within(holders).getByRole("link", { name: "Dimas Teknis" })).toBeTruthy();
    expect(within(holders).queryByRole("combobox")).toBeNull();
    // Nothing gives or takes it here; the only button is the pager's rows per page.
    expect(within(holders).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([expect.stringMatching(/^25/)]);
  });

  it("pages a role's holders in the browser, with the page in the URL (#787)", async () => {
    data["roles:get"] = { ...editing, members: Array.from({ length: 12 }, (_, index) => ({ ownerId: `u${index}`, name: `Pemegang ${String(index + 1).padStart(2, "0")}`, active: true, since: 1 })) };
    window.history.replaceState(null, "", "/dashboard/peran/r2?size=10");
    show(<RolePage id="r2" />);
    const holders = screen.getByRole("region", { name: "Pemegang" });
    const names = () => within(holders).getAllByRole("button", { name: /^Cabut peran dari/ }).map((button) => button.getAttribute("aria-label"));
    expect(names()).toHaveLength(10);
    expect(holders.textContent).toContain("12 anggota memegang peran ini.");
    await userEvent.click(within(holders).getByRole("button", { name: "Halaman berikutnya" }));
    expect(window.location.search).toBe("?page=2&size=10");
    expect(names()).toEqual(["Cabut peran dari Pemegang 11", "Cabut peran dari Pemegang 12"]);
    expect(within(holders).getByText(/^Menampilkan/).textContent).toBe("Menampilkan 11–12 dari 12 pemegang");
  });

  it("locks giving, taking and deleting a role whose keys the viewer lacks", () => {
    data["roles:get"] = { ...editing, permissions: ["members.view", "members.export"] };
    show(<RolePage id="r2" />, manager);
    const holders = screen.getByRole("region", { name: "Pemegang" });
    expect(holders.textContent).toContain("kamu tidak memegang “Unduh data pribadi”");
    expect(within(holders).queryByRole("combobox")).toBeNull();
    expect(within(holders).queryByRole("button", { name: /Cabut/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hapus peran/ })).toBeNull();
  });

  it("deletes a custom role after asking, and never offers it for a system role", async () => {
    show(<RolePage id="r2" />);
    await userEvent.click(screen.getByRole("button", { name: "Hapus peran Humas Tech League" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("2 anggota langsung kehilangan izinnya.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Hapus peran" }));
    expect(mutations["roles:remove"]).toHaveBeenCalledWith({ id: "r2" });
    expect(push).toHaveBeenCalledWith("/dashboard/peran");
    cleanup();
    data["roles:get"] = { ...editing, system: true };
    show(<RolePage id="r2" />);
    expect(screen.queryByRole("region", { name: "Hapus peran" })).toBeNull();
  });

  it("says when the role is gone", () => {
    data["roles:get"] = null;
    show(<RolePage id="r404" />);
    expect(screen.getByRole("heading", { name: "Peran tidak ditemukan." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Semua peran" }).getAttribute("href")).toBe("/dashboard/peran");
  });
});

describe("a member's roles (#701)", () => {
  it("lists the roles they hold, gives one the viewer holds every key of, and takes one back after asking", async () => {
    const { container } = show(<MemberRoles ownerId="u9" name="Dina" />);
    const section = screen.getByRole("region", { name: "Peran" });
    expect(within(section).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "AdminSejak 2 Nov 2026Cabut", "Tim TeknisOtomatis lewat tag Technical",
    ]);
    expect(within(section).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/dashboard/peran/r1");
    await accessible(container);

    await userEvent.click(within(section).getByRole("button", { name: /Pilih peran/ }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Humas Tech League", "Pengunduh data"]);
    await userEvent.click(screen.getByRole("option", { name: "Humas Tech League" }));
    await userEvent.click(within(section).getByRole("button", { name: "Beri peran" }));
    expect(mutations["roles:assign"]).toHaveBeenCalledWith({ roleId: "r2", ownerId: "u9" });
    expect(await within(section).findByText("Humas Tech League diberikan ke Dina.")).toBeTruthy();

    await userEvent.click(within(section).getByRole("button", { name: "Cabut Admin" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cabut peran" }));
    expect(mutations["roles:unassign"]).toHaveBeenCalledWith({ roleId: "r1", ownerId: "u9" });
    expect(await within(section).findByText("Admin dicabut dari Dina.")).toBeTruthy();
  });

  it("offers only roles whose keys the viewer holds", async () => {
    show(<MemberRoles ownerId="u9" name="Dina" />, manager);
    await userEvent.click(screen.getByRole("button", { name: /Pilih peran/ }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Humas Tech League"]);
  });

  it("says an owner holds every key, and a deactivated account's roles are on hold", () => {
    data["roles:memberRoles"] = { owner: true, active: true, roles: [] };
    show(<MemberRoles ownerId="u1" name="Pemilik" />);
    expect(screen.getByText(/Pemilik memegang semua izin/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Beri peran/ })).toBeNull();
    cleanup();
    data["roles:memberRoles"] = { ...memberRoles, active: false };
    show(<MemberRoles ownerId="u9" name="Dina" />);
    expect(screen.getByText(/semua perannya ditangguhkan/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Beri peran/ })).toBeNull();
  });

  it("shows nothing to a viewer who doesn't manage roles", () => {
    const { container } = show(<MemberRoles ownerId="u9" name="Dina" />, { role: "member", permissions: keysFor("admin") });
    expect(container.textContent).toBe("");
  });
});
