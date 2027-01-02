import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { apiError } from "@/lib/backend/api-error.stub";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ViewAsButton, ViewAsDialog } from "./view-as-picker";
import { ViewerContext, type DashboardViewer } from "./viewer";
import { keysFor } from "./viewer.testing";

// Starting "Lihat sebagai" (#805) against a fake backend: the picker, the member's and role's buttons, and the reason.
const rania = { ownerId: "u1", name: "Rania Putri", email: "rania@example.com", kind: "member", refusal: null };
const bima = { ownerId: "u2", name: "Bima Siswa", email: "bima@example.com", kind: "participant", refusal: null };
const admin = { ownerId: "u3", name: "Raka Admin", email: "raka@example.com", kind: "member", refusal: "Kamu tidak bisa melihat sebagai Raka Admin: ia memegang izin yang tidak kamu pegang: “Kelola anggota”." };
const roles = [
  { roleId: null, name: "Member tanpa peran", keys: 0, refusal: null },
  { roleId: "r1", name: "Admin", keys: 18, refusal: "Kamu tidak bisa melihat sebagai peran “Admin”: peran ini membawa izin yang tidak kamu pegang: “Kelola anggota”." },
  { roleId: "r2", name: "Humas Tech League", keys: 2, refusal: null },
];
const mocks = vi.hoisted(() => ({ searched: [] as string[], results: new Map<string, unknown>(), start: vi.fn(), view: null as unknown }));
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref);
    // The same result for the same search, as the query cache gives it.
    if (name === "viewAs:targets") {
      const { search } = args as { search: string };
      if (!mocks.results.has(search)) { mocks.searched.push(search); mocks.results.set(search, [rania, bima, admin].filter((row) => row.name.toLowerCase().includes(search.toLowerCase()))); }
      return mocks.results.get(search);
    }
    return { "viewAs:target": rania, "viewAs:roles": roles, "viewAs:current": mocks.view }[name];
  },
  useMutation: () => (...args: unknown[]) => mocks.start(...args),
}));

const viewer: DashboardViewer = {
  id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "member", active: true, onboarded: true, permissions: keysFor("member", ["impersonate.view", "members.view"]), roles: ["Dukungan"],
  memberType: null, division: null, tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false,
};
const show = (node: React.ReactNode, extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}>{node}</ViewerContext.Provider>);
const dialog = () => screen.getByRole("dialog", { name: "Lihat sebagai" });
const assign = vi.fn();

beforeEach(() => {
  mocks.searched = []; mocks.results.clear(); mocks.view = null;
  mocks.start = vi.fn(async () => ({ expiresAt: Date.now() + 1_800_000, home: "dashboard" }));
  vi.stubGlobal("location", { ...window.location, assign });
  assign.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the picker (#805)", () => {
  it("finds accounts by name once two letters are typed, and says which can't be viewed", async () => {
    const user = userEvent.setup();
    show(<ViewAsDialog open onClose={vi.fn()} />);
    within(dialog()).getByText(/Ketik paling sedikit dua huruf nama/);
    await user.type(within(dialog()).getByRole("searchbox", { name: "Cari nama, atau email lengkap" }), "ra");
    const options = await within(dialog()).findByRole("list", { name: "Akun yang cocok" });
    expect(within(options).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Rania PutriAnggota · rania@example.com", "Raka AdminAnggota · raka@example.comTidak bisa",
    ]);
    expect(mocks.searched).not.toContain("r");
  });

  it("asks for a length and a reason, then starts the view and opens the dashboard", async () => {
    const user = userEvent.setup();
    show(<ViewAsDialog open onClose={vi.fn()} />);
    await user.type(within(dialog()).getByRole("searchbox"), "Rania");
    await user.click(await within(dialog()).findByRole("button", { name: /Rania Putri/ }));
    within(dialog()).getByText(/Hanya baca\./);
    within(dialog()).getByText(/Rania Putri tidak diberi tahu\./);
    // 30 minutes unless another length is chosen; the terms follow the choice.
    const lengths = within(dialog()).getByRole("group", { name: "Lama" });
    expect(within(lengths).getAllByRole("radio").map((radio) => [radio.parentElement!.textContent, (radio as HTMLInputElement).checked])).toEqual([["15 menit", false], ["30 menit", true], ["60 menit", false]]);
    within(dialog()).getByText("30 menit.");
    await user.click(within(lengths).getByRole("radio", { name: "60 menit" }));
    within(dialog()).getByText("60 menit.");
    await user.click(within(dialog()).getByRole("button", { name: "Mulai melihat" }));
    expect(within(dialog()).getByText(/paling sedikit 10 karakter/)).toBeTruthy();
    expect(mocks.start).not.toHaveBeenCalled();
    await user.type(within(dialog()).getByRole("textbox", { name: "Alasan" }), "Tiket #12: pembayaran gagal");
    await user.click(within(dialog()).getByRole("button", { name: "Mulai melihat" }));
    expect(mocks.start).toHaveBeenCalledWith({ target: { kind: "user", ownerId: "u1" }, reason: "Tiket #12: pembayaran gagal", minutes: 60 });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard"));
  });

  it("opens Dashboard Peserta for a participant who isn't a member", async () => {
    const user = userEvent.setup();
    mocks.start = vi.fn(async () => ({ expiresAt: Date.now() + 1_800_000, home: "league" }));
    show(<ViewAsDialog open onClose={vi.fn()} />);
    await user.type(within(dialog()).getByRole("searchbox"), "Bima");
    await user.click(await within(dialog()).findByRole("button", { name: /Bima Siswa/ }));
    await user.type(within(dialog()).getByRole("textbox", { name: "Alasan" }), "Tidak bisa masuk Dashboard Peserta");
    await user.click(within(dialog()).getByRole("button", { name: "Mulai melihat" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/league/peserta"));
  });

  it("shows why an account can't be viewed, with no way to start", async () => {
    const user = userEvent.setup();
    show(<ViewAsDialog open onClose={vi.fn()} />);
    await user.type(within(dialog()).getByRole("searchbox"), "Raka");
    await user.click(await within(dialog()).findByRole("button", { name: /Raka Admin/ }));
    expect(within(dialog()).getByRole("alert").textContent).toBe(admin.refusal);
    expect(within(dialog()).queryByRole("button", { name: "Mulai melihat" })).toBeNull();
    await user.click(within(dialog()).getByRole("button", { name: "Kembali" }));
    within(dialog()).getByRole("list", { name: "Akun yang cocok" });
  });

  it("lists roles after a member without one, and keeps the server's refusal on screen", async () => {
    const user = userEvent.setup();
    show(<ViewAsDialog open onClose={vi.fn()} />);
    await user.click(within(dialog()).getByRole("button", { name: "Peran" }));
    const options = within(dialog()).getByRole("list", { name: "Peran" });
    expect(within(options).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Member tanpa peranAkunmu tanpa izin staf", "AdminPeran · 18 izinTidak bisa", "Humas Tech LeaguePeran · 2 izin",
    ]);
    await user.click(within(options).getByRole("button", { name: /Humas Tech League/ }));
    within(dialog()).getByText(/persis seperti pemegang peran Humas Tech League/);
    mocks.start = vi.fn(async () => { throw apiError({ code: "FORBIDDEN", message: "Peran ini baru saja diubah." }); });
    await user.type(within(dialog()).getByRole("textbox", { name: "Alasan" }), "Cek menu Tech League untuk humas");
    await user.click(within(dialog()).getByRole("button", { name: "Mulai melihat" }));
    expect((await within(dialog()).findByRole("alert")).textContent).toBe("Peran ini baru saja diubah.");
    expect(assign).not.toHaveBeenCalled();
  });

  it("passes an accessibility check", async () => {
    const user = userEvent.setup();
    show(<ViewAsDialog open onClose={vi.fn()} />);
    await user.type(within(dialog()).getByRole("searchbox"), "ra");
    await within(dialog()).findByRole("list", { name: "Akun yang cocok" });
    const { violations } = await axe.run(dialog());
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(", ")}`)).toEqual([]);
  });
});

describe("Lihat sebagai on a member's and a role's page (#805)", () => {
  it("goes straight to the reason for that member", async () => {
    const user = userEvent.setup();
    show(<ViewAsButton target={{ kind: "user", ownerId: "u1" }} />);
    await user.click(screen.getByRole("button", { name: "Lihat sebagai" }));
    within(dialog()).getByText("Rania Putri");
    within(dialog()).getByRole("textbox", { name: "Alasan" });
    expect(within(dialog()).queryByRole("searchbox")).toBeNull();
    await user.click(within(dialog()).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes straight to the reason for that role", async () => {
    const user = userEvent.setup();
    show(<ViewAsButton target={{ kind: "role", roleId: "r1" as never }} label="Lihat sebagai peran ini" />);
    await user.click(screen.getByRole("button", { name: "Lihat sebagai peran ini" }));
    expect(within(dialog()).getByRole("alert").textContent).toBe(roles[1].refusal);
  });

  it("is not there without the key", () => {
    show(<ViewAsButton target={{ kind: "user", ownerId: "u1" }} />, { permissions: keysFor("admin") });
    expect(screen.queryByRole("button", { name: "Lihat sebagai" })).toBeNull();
  });
});
