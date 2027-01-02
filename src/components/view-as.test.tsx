import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ViewAsLayer, useViewAs, type ViewAs } from "./view-as";
import { DiscordPanel } from "./dashboard/discord-panel";
import { PesertaFrame } from "./league/peserta-frame";

/** "Lihat sebagai" in the browser (#804): the bar, the dimmed write controls, and the notice when a view ends. */
const mocks = vi.hoisted(() => ({ view: null as unknown, stop: vi.fn(), linkSocial: vi.fn() }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (query: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined
    : ({ "viewAs:current": mocks.view, "discord:mine": { configured: true, serverUrl: null, link: null }, "auth:viewer": { email: "rania@example.com" } })[getFunctionName(query)],
  useMutation: () => (...args: unknown[]) => mocks.stop(...args),
}));
// The Better Auth session stays the viewer's own during a view.
vi.mock("@/lib/auth-client", () => ({ authClient: { linkSocial: mocks.linkSocial, useSession: () => ({ data: { user: { email: "pengurus@example.com", image: "https://example.com/pengurus.png" } } }) } }));

const now = Date.UTC(2026, 11, 8, 7);
const member: ViewAs = { mode: "user", kind: "member", name: "Rania Putri", reason: "Tiket #12: pembayaran gagal", startedAt: now, expiresAt: now + 30 * 60_000, allowed: true };
const tip = "Hanya baca: kamu sedang melihat sebagai Rania Putri.";

/** A page as a member has it: a form that saves, a button that pays, a file picker, a filter, and a close button. */
function Page({ onSave, onPay, onFilter, onClose }: Record<"onSave" | "onPay" | "onFilter" | "onClose", () => void>) {
  const [more, setMore] = useState(false);
  return <main>
    <form onSubmit={(event) => { event.preventDefault(); onSave(); }}><label>Nama <input defaultValue="Rania" /></label><button>Simpan</button></form>
    <button type="button" data-write onClick={onPay}>Bayar</button>
    <input id="berkas" type="file" hidden /><label htmlFor="berkas">Unggah berkas</label>
    <form data-read onSubmit={(event) => { event.preventDefault(); onFilter(); }}><button>Terapkan filter</button></form>
    <button type="button" onClick={onClose}>Tutup</button>
    <button type="button" onClick={() => setMore(true)}>Tampilkan lagi</button>
    {more && <form onSubmit={(event) => event.preventDefault()}><button type="submit">Kirim tugas</button></form>}
  </main>;
}

const handlers = () => ({ onSave: vi.fn(), onPay: vi.fn(), onFilter: vi.fn(), onClose: vi.fn() });
const show = (view: ViewAs | null, page = handlers()) => {
  mocks.view = view;
  const result = render(<ViewAsLayer><Page {...page} /></ViewAsLayer>);
  return { ...result, page, again: (next: ViewAs | null) => { mocks.view = next; result.rerender(<ViewAsLayer><Page {...page} /></ViewAsLayer>); } };
};

const bar = () => screen.getByRole("region", { name: "Mode lihat sebagai" });

class NoResize { observe() {} disconnect() {} }
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now + 61_000);
  vi.stubGlobal("ResizeObserver", NoResize);
  mocks.stop = vi.fn(async () => null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); document.querySelector("[data-view-as-root]")?.remove(); });

describe("the bar (#804)", () => {
  it("is not there without a view, and the page is the member's own", () => {
    const { page } = show(null);
    expect(screen.queryByRole("region", { name: "Mode lihat sebagai" })).toBeNull();
    expect(screen.getByRole("button", { name: "Simpan" }).getAttribute("aria-disabled")).toBeNull();
    screen.getByRole("button", { name: "Simpan" }).click();
    expect(page.onSave).toHaveBeenCalled();
  });

  it("names the member, says read-only, and shows the reason, the time left and the other host", () => {
    show(member);
    const shown = within(bar());
    expect(bar().textContent).toContain("Melihat sebagai Rania Putri · Anggota");
    shown.getByText("Hanya baca");
    shown.getByText("28:59");
    expect(shown.getByText("Tiket #12: pembayaran gagal", { exact: false }).getAttribute("title")).toBe(member.reason);
    expect(shown.getByRole("link", { name: "Dashboard Peserta" }).getAttribute("href")).toBe("/league/peserta");
    shown.getByRole("button", { name: "Selesai" });
    // The bar is first in the body, so it is read before the page, and the page's sticky parts sit below it.
    expect(document.body.firstElementChild?.contains(bar())).toBe(true);
    expect(document.documentElement.hasAttribute("data-view-as")).toBe(true);
  });

  it("names a role, or a member without one, and a participant's kind", () => {
    const { again } = show({ ...member, mode: "role", kind: "role", name: "Admin" });
    expect(bar().textContent).toContain("Melihat sebagai peran “Admin”");
    expect(bar().textContent).not.toContain("·");
    again({ ...member, mode: "role", kind: "role", name: "Member tanpa peran" });
    expect(bar().textContent).toContain("Melihat sebagai Member tanpa peran");
    again({ ...member, kind: "participant", name: "Bima Siswa" });
    expect(bar().textContent).toContain("Bima Siswa · Peserta Tech League");
  });

  it("ends the view on Selesai, and says so when it can't", async () => {
    const user = userEvent.setup();
    show(member);
    let finish: (value: null) => void = () => {};
    mocks.stop = vi.fn(() => new Promise<null>((resolve) => { finish = resolve; }));
    await user.click(within(bar()).getByRole("button", { name: "Selesai" }));
    expect(mocks.stop).toHaveBeenCalledWith({});
    expect(within(bar()).getByRole("button", { name: "Menyelesaikan…" }).hasAttribute("disabled")).toBe(true);
    await act(async () => finish(null));

    cleanup();
    show(member);
    mocks.stop = vi.fn(async () => { throw new Error("Koneksi terputus."); });
    await user.click(within(bar()).getByRole("button", { name: "Selesai" }));
    await waitFor(() => within(bar()).getByRole("alert"));
    within(bar()).getByRole("button", { name: "Selesai" });
  });

  it("says the view stopped when the viewer's access changed", () => {
    show({ ...member, allowed: false });
    expect(bar().textContent).toContain("Berhenti melihat sebagai Rania Putri");
    within(bar()).getByText("Akses berubah");
    within(bar()).getByText("Halaman ini menampilkan akunmu sendiri. Tekan Selesai.");
    expect(within(bar()).queryByRole("link")).toBeNull();
  });

  it("says out loud when five minutes are left", () => {
    vi.setSystemTime(member.expiresAt - 4.5 * 60_000);
    show(member);
    expect(within(bar()).getByRole("status").textContent).toBe("Tinggal 5 menit melihat sebagai Rania Putri.");
  });

  it("shows once on a page with two providers", () => {
    mocks.view = member;
    render(<><ViewAsLayer><p>Satu</p></ViewAsLayer><ViewAsLayer><p>Dua</p></ViewAsLayer></>);
    expect(screen.getAllByRole("region", { name: "Mode lihat sebagai" })).toHaveLength(1);
  });

  it("passes an accessibility check", async () => {
    show(member);
    const { violations } = await axe.run(bar(), { rules: { region: { enabled: false } } });
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(", ")}`)).toEqual([]);
  });
});

describe("write controls during a view (#804)", () => {
  it("are dimmed and described, and do nothing but explain why", async () => {
    const user = userEvent.setup();
    const { page } = show(member);
    const save = screen.getByRole("button", { name: "Simpan" });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(save.hasAttribute("data-view-as-locked")).toBe(true);
    expect(document.getElementById(save.getAttribute("aria-describedby")!)?.textContent).toBe(tip);

    await user.click(save);
    await user.type(screen.getByRole("textbox", { name: "Nama" }), "{Enter}");
    await user.click(screen.getByRole("button", { name: "Bayar" }));
    await user.click(screen.getByText("Unggah berkas"));
    expect(page.onSave).not.toHaveBeenCalled();
    expect(page.onPay).not.toHaveBeenCalled();
    expect(screen.getByText("Unggah berkas").hasAttribute("data-view-as-locked")).toBe(true);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toBe(tip);
    expect(tooltip.hidden).toBe(false);
  });

  it("leave reading alone: filters, closing, and the bar itself", async () => {
    const user = userEvent.setup();
    const { page } = show(member);
    await user.click(screen.getByRole("button", { name: "Terapkan filter" }));
    await user.click(screen.getByRole("button", { name: "Tutup" }));
    expect(page.onFilter).toHaveBeenCalled();
    expect(page.onClose).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Terapkan filter" }).getAttribute("aria-disabled")).toBeNull();
    expect(within(bar()).getByRole("button", { name: "Selesai" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("include controls that appear later", async () => {
    const user = userEvent.setup();
    show(member);
    await user.click(screen.getByRole("button", { name: "Tampilkan lagi" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Kirim tugas" }).getAttribute("aria-disabled")).toBe("true"));
  });

  it("work again once the view ends, with a notice that says so", async () => {
    const user = userEvent.setup();
    const { page, again } = show(member);
    again(null);
    const save = screen.getByRole("button", { name: "Simpan" });
    expect(save.getAttribute("aria-disabled")).toBeNull();
    expect(save.hasAttribute("aria-describedby")).toBe(false);
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.click(save);
    expect(page.onSave).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Selesai melihat sebagai Rania Putri. Ini akunmu lagi.");
    expect(document.documentElement.hasAttribute("data-view-as")).toBe(false);
  });

  it("say the time ran out when it did", () => {
    const { again } = show(member);
    vi.setSystemTime(member.expiresAt);
    again(null);
    expect(screen.getByRole("status").textContent).toBe("Selesai melihat sebagai Rania Putri karena waktunya habis. Ini akunmu lagi.");
  });

  it("include linking Discord, which goes around the backend hooks and would link the viewer's own account", async () => {
    const user = userEvent.setup();
    mocks.view = member;
    render(<ViewAsLayer><DiscordPanel /></ViewAsLayer>);
    const connect = screen.getByRole("button", { name: "Hubungkan Discord" });
    expect(connect.getAttribute("aria-disabled")).toBe("true");
    connect.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await user.keyboard("{Enter}");
    expect(mocks.linkSocial).not.toHaveBeenCalled();
  });

  it("are locked once on a page with two providers", () => {
    mocks.view = member;
    render(<><ViewAsLayer><p>Satu</p></ViewAsLayer><ViewAsLayer><p>Dua</p></ViewAsLayer></>);
    expect(screen.getAllByRole("tooltip", { hidden: true })).toHaveLength(1);
  });

  it("leave the page able to say whom it shows", () => {
    mocks.view = member;
    function Name() { return <p>Halaman milik {useViewAs()?.name ?? "sendiri"}</p>; }
    render(<ViewAsLayer><Name /></ViewAsLayer>);
    screen.getByText("Halaman milik Rania Putri");
  });

  it("show the member's email in Dashboard Peserta, not the viewer's own session", () => {
    mocks.view = member;
    render(<ViewAsLayer><PesertaFrame current={null} sections account={{ name: "Rania Putri", role: null, member: true }}><p>Isi</p></PesertaFrame></ViewAsLayer>);
    screen.getAllByText("rania@example.com");
    expect(screen.queryByText("pengurus@example.com")).toBeNull();
    expect(document.querySelector('img[src*="pengurus"]')).toBeNull();
  });
});
