import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference, type FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import { instagramChangedLabel } from "@/lib/profile-edit";
import { dateLabel } from "../appreciation/shared";
import { MemberDetail } from "./member-detail";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

type Member = NonNullable<FunctionReturnType<typeof api.dashboard.member>>;
const instagramChangedAt = Date.UTC(2026, 10, 12, 3);
const member: Member = {
  ownerId: "u1", fullName: "Rania Putri", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "rania", instagramChangedAt, institutionKind: "campus", revision: 4,
  email: "rania@example.com", role: "member", active: true, joinedAt: Date.UTC(2026, 8, 1), memberType: "member", division: null, roles: [], permissions: [], protected: false,
  tagConfirmed: false, card: null, photo: null, photoUploaded: false, accessUpdatedBy: null, submissions: [], appreciations: [], drafts: 0, reviewing: [], discord: null, joinedVia: null,
  discordRoleSync: { configured: true, problem: null },
};
const mocks = vi.hoisted(() => ({ member: null as unknown, correct: vi.fn(), resync: vi.fn() }));
vi.mock("convex/react", () => ({
  useQuery: (query: FunctionReference<"query">) => getFunctionName(query) === "dashboard:member" ? mocks.member : undefined,
  useMutation: (mutation: FunctionReference<"mutation">) => ({ "dashboard:correctProfile": mocks.correct, "discordRoles:resync": mocks.resync })[getFunctionName(mutation)] ?? vi.fn(async () => null),
  usePaginatedQuery: () => ({ status: "Exhausted", results: [], loadMore: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/dashboard/anggota/u1", useSearchParams: () => new URLSearchParams() }));
beforeEach(() => {
  mocks.member = member;
  mocks.correct = vi.fn(async ({ revision }: { revision: number }) => ({ revision: revision + 1 }));
  mocks.resync = vi.fn(async () => ({ started: true, message: "Sinkronisasi dimulai. Hasilnya muncul di sini dalam beberapa detik." }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const viewer = (role: DashboardViewer["role"], id = "me"): DashboardViewer => ({
  id: id as DashboardViewer["id"], name: "Saya", email: "me@example.com", role, active: true, onboarded: true, permissions: keysFor(role === "owner" ? "owner" : role === "admin" ? "admin" : "member"), roles: role === "admin" ? ["Admin"] : [], memberType: null, division: null, tagConfirmed: false,
  campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false,
});
const show = (role: DashboardViewer["role"] = "admin", id = "me") => render(<ViewerContext.Provider value={viewer(role, id)}><MemberDetail ownerId="u1" /></ViewerContext.Provider>);
const correction = () => screen.queryByRole("region", { name: "Koreksi profil" });

describe("Koreksi profil on the member page (#235)", () => {
  it("lets an admin correct a member's answers with the profile form, then closes it with a note", async () => {
    const user = userEvent.setup();
    const { container } = show();
    await user.click(within(correction()!).getByRole("button", { name: "Koreksi profil" }));
    const form = within(correction()!);
    const name = form.getByRole("textbox", { name: /^Nama/ }) as HTMLInputElement;
    expect(name.value).toBe("Rania Putri");
    expect((form.getByRole("radio", { name: "Mahasiswa" }) as HTMLInputElement).checked).toBe(true);
    expect((form.getByRole("combobox", { name: /^Kampus/ }) as HTMLInputElement).value).toBe("IPB University");
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
    await user.clear(name);
    await user.type(name, "Rania  Putri Lestari");
    await user.click(form.getByRole("button", { name: "Simpan koreksi" }));
    await waitFor(() => expect(within(correction()!).getByRole("status").textContent).toBe("Profil Rania Putri sudah dikoreksi."));
    expect(mocks.correct).toHaveBeenCalledWith({ ownerId: "u1", revision: 4, values: { fullName: "Rania Putri Lestari", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "rania" } });
    expect(within(correction()!).queryByRole("textbox")).toBeNull();
  });

  it("keeps the form open with the reason when the server refuses, and closes on Batal", async () => {
    mocks.correct = vi.fn(async () => { throw Object.assign(new Error("refused"), { data: "Hanya pemilik yang bisa mengelola akun admin." }); });
    const user = userEvent.setup();
    show();
    await user.click(within(correction()!).getByRole("button", { name: "Koreksi profil" }));
    await user.click(within(correction()!).getByRole("button", { name: "Simpan koreksi" }));
    expect((await within(correction()!).findByRole("alert")).textContent).toBe("Hanya pemilik yang bisa mengelola akun admin.");
    await user.click(within(correction()!).getByRole("button", { name: "Batal" }));
    expect(within(correction()!).queryByRole("textbox")).toBeNull();
    expect(within(correction()!).getByRole("status").textContent).toBe("");
  });

  // A protected member holds a role that changes other people's access, such as Admin (#702).
  it.each([
    { who: "an admin on a member", viewer: "admin", role: "member", protect: false, id: "me", offered: "offered" },
    { who: "an admin on a protected member", viewer: "admin", role: "member", protect: true, id: "me", offered: "not offered" },
    { who: "an owner on a protected member", viewer: "owner", role: "member", protect: true, id: "me", offered: "offered" },
    { who: "an owner on an owner", viewer: "owner", role: "owner", protect: false, id: "me", offered: "not offered" },
    { who: "an admin on their own page", viewer: "admin", role: "member", protect: false, id: "u1", offered: "not offered" },
  ] as const)("is $offered to $who, as the server allows", ({ viewer, role, protect, id, offered }) => {
    mocks.member = { ...member, role, protected: protect };
    show(viewer, id);
    expect(correction() ? "offered" : "not offered").toBe(offered);
  });

  it("says when the member last changed their Instagram username", () => {
    show();
    const label = screen.getByText(instagramChangedLabel(instagramChangedAt));
    expect(label.closest("dd")?.textContent).toBe(`@rania${instagramChangedLabel(instagramChangedAt)}`);
    cleanup();
    mocks.member = { ...member, instagramChangedAt: null };
    show();
    expect(screen.queryByText(/^Instagram diubah/)).toBeNull();
  });
});

describe("Discord on the member page (#242)", () => {
  const fact = () => screen.getByText("Discord", { selector: "dt" }).parentElement!;
  it("says when a member hasn't linked Discord", () => {
    show();
    expect(within(fact()).getByRole("definition").textContent).toBe("Belum terhubung");
  });

  it("shows the username, the link date and the server join, with why it failed", () => {
    mocks.member = { ...member, discord: { username: "raniaputri", linkedAt: Date.UTC(2026, 10, 12, 3), joinStatus: "failed", lastError: "Akun Discord ini diblokir dari server GDGoC IPB. Hubungi pengurus.", roles: null, rolesSyncedAt: null, roleError: null } };
    show();
    expect(within(fact()).getByText("raniaputri")).toBeTruthy();
    expect(within(fact()).getByText("Terhubung 12 November 2026")).toBeTruthy();
    expect(within(fact()).getByText("Belum masuk server")).toBeTruthy();
    expect(within(fact()).getByText(/diblokir dari server/)).toBeTruthy();
  });
});

describe("Discord roles on the member page (#243)", () => {
  const fact = () => screen.getByText("Discord", { selector: "dt" }).parentElement!;
  const syncedAt = Date.UTC(2026, 10, 29, 7, 5);
  const linked = { username: "raniaputri", linkedAt: Date.UTC(2026, 10, 12, 3), joinStatus: "joined" as const, lastError: null, roles: ["member", "core", "technical"], rolesSyncedAt: syncedAt, roleError: null };

  it("shows the managed roles, the last sync and why it failed, with no button for admins", () => {
    mocks.member = { ...member, discord: { ...linked, roleError: "Peran Technical tidak ada di server Discord. Periksa DISCORD_ROLE_IDS." } };
    show();
    expect(within(fact()).getByText(/^Peran:/).textContent).toBe(`Peran: Member · Core Team · Technical · sinkron ${dateLabel(syncedAt)}`);
    expect(within(fact()).getByText(/Peran Technical tidak ada/)).toBeTruthy();
    expect(within(fact()).queryByRole("button")).toBeNull();
  });

  it("says when a member holds no managed role yet, or was never synced", () => {
    mocks.member = { ...member, discord: { ...linked, roles: [] } };
    show();
    expect(within(fact()).getByText(/^Peran:/).textContent).toBe(`Peran: tidak ada · sinkron ${dateLabel(syncedAt)}`);
    cleanup();
    mocks.member = { ...member, discord: { ...linked, roles: null, rolesSyncedAt: null } };
    show();
    expect(within(fact()).getByText(/^Peran:/).textContent).toBe("Peran: belum disinkronkan");
  });

  it("gives owners Sinkronkan ulang and says what happened", async () => {
    mocks.member = { ...member, discord: linked };
    show("owner");
    await userEvent.click(within(fact()).getByRole("button", { name: "Sinkronkan ulang" }));
    expect(mocks.resync).toHaveBeenCalledWith({ ownerId: "u1" });
    expect(await within(fact()).findByText("Sinkronisasi dimulai. Hasilnya muncul di sini dalam beberapa detik.")).toBeTruthy();
  });

  it("shows nothing about roles before the member is in the server, or while the sync is off, except why it is off", () => {
    mocks.member = { ...member, discord: { ...linked, joinStatus: "pending" as const, roles: null, rolesSyncedAt: null } };
    show("owner");
    expect(within(fact()).queryByText(/^Peran:/)).toBeNull();
    expect(within(fact()).queryByRole("button")).toBeNull();
    cleanup();
    mocks.member = { ...member, discordRoleSync: { configured: false, problem: null }, discord: linked };
    show("owner");
    expect(within(fact()).queryByText(/^Peran:/)).toBeNull();
    cleanup();
    mocks.member = { ...member, discordRoleSync: { configured: false, problem: "DISCORD_ROLE_IDS tidak valid: peran core disebut dua kali." }, discord: linked };
    show();
    expect(within(fact()).getByText("DISCORD_ROLE_IDS tidak valid: peran core disebut dua kali.")).toBeTruthy();
  });
});
