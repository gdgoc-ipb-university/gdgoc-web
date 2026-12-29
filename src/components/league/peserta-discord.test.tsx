import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { PesertaDiscord } from "./peserta-discord";

// Hubungkan Discord on Dashboard Peserta (#630), against a fake backend, on the league's own host.
const mocks = vi.hoisted(() => ({ state: undefined as unknown, unlink: vi.fn(), retry: vi.fn(), linkSocial: vi.fn() }));
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (query: FunctionReference<"query">) => getFunctionName(query) === "discord:mine" ? mocks.state : undefined,
  useMutation: (mutation: FunctionReference<"mutation">) => (...args: unknown[]) => (getFunctionName(mutation) === "discord:unlink" ? mocks.unlink : mocks.retry)(...args),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { linkSocial: (...args: unknown[]) => mocks.linkSocial(...args) } }));
vi.mock("@/lib/league", async (original) => ({ ...await original<typeof import("@/lib/league")>(), leagueUrl: window.location.origin }));

const serverUrl = "https://discord.com/channels/900000000000000001";
const linkedAt = Date.UTC(2026, 11, 7, 3);
const link = (overrides: object = {}) => ({ username: "temanuji", linkedAt, joinStatus: "joined", lastSyncedAt: linkedAt, lastError: null, ...overrides });
const card = (trackName: string | null = "Software Development") => { render(<PesertaDiscord trackName={trackName} />); return screen.getByRole("region", { name: "Discord" }); };
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

beforeEach(() => {
  mocks.unlink = vi.fn(async () => null);
  mocks.retry = vi.fn(async () => null);
  mocks.linkSocial = vi.fn(async () => ({ data: { url: "https://discord.com/oauth2/authorize", redirect: true }, error: null }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 0; });
  window.history.replaceState(null, "", "/peserta");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Discord on Dashboard Peserta", () => {
  it("nudges an unlinked participant, and sends Discord back to the league host", async () => {
    mocks.state = { configured: true, serverUrl, leagueRoles: true, link: null };
    const section = card();
    expect(section.textContent).toContain("Hubungkan Discord supaya kamu masuk kanal cabang lombamu.");
    await accessible(section);
    await userEvent.click(within(section).getByRole("button", { name: "Hubungkan Discord" }));
    const here = window.location.origin;
    expect(mocks.linkSocial).toHaveBeenCalledWith({ provider: "discord", callbackURL: `${here}/peserta?discord=terhubung`, errorCallbackURL: `${here}/peserta?discord=gagal` });
  });

  it("says when Discord isn't set up, and offers nothing", () => {
    mocks.state = { configured: false, serverUrl: null, leagueRoles: false, link: null };
    const section = card();
    expect(section.textContent).toContain("Discord belum disiapkan panitia.");
    expect(within(section).queryByRole("button")).toBeNull();
  });

  it("shows the linked account, the category's channels once the site gives the roles, and Buka server", async () => {
    mocks.state = { configured: true, serverUrl, leagueRoles: true, link: link() };
    const section = card();
    expect(within(section).getByText("temanuji")).toBeTruthy();
    expect(within(section).getByText("Sudah di server")).toBeTruthy();
    expect(section.textContent).toContain("Kanal Software Development sudah terbuka untukmu di server.");
    expect(within(section).getByRole("link", { name: /Buka server/ }).getAttribute("href")).toBe(serverUrl);
    await accessible(section);
    cleanup();
    card(null);
    expect(screen.getByRole("region", { name: "Discord" }).textContent).toContain("Kanal cabang lomba terbuka setelah kamu bergabung ke tim.");
    cleanup();
    // Until `league` is in DISCORD_ROLE_IDS, nothing promises the channels.
    mocks.state = { configured: true, serverUrl, leagueRoles: false, link: link() };
    expect(card().textContent).not.toContain("Kanal");
  });

  it("offers Coba lagi with the reason when the join failed", async () => {
    mocks.state = { configured: true, serverUrl, leagueRoles: true, link: link({ joinStatus: "failed", lastError: "Akun Discord ini diblokir dari server GDGoC IPB. Hubungi pengurus." }) };
    const section = card();
    expect(section.textContent).toContain("Akun Discord ini diblokir dari server GDGoC IPB.");
    expect(section.textContent).toContain("Kanal Software Development terbuka begitu kamu masuk server.");
    expect(within(section).queryByRole("link", { name: /Buka server/ })).toBeNull();
    await userEvent.click(within(section).getByRole("button", { name: "Coba lagi" }));
    expect(mocks.retry).toHaveBeenCalledTimes(1);
  });

  it("asks once more before Putuskan, and Batal changes nothing", async () => {
    mocks.state = { configured: true, serverUrl, leagueRoles: true, link: link() };
    const section = card();
    await userEvent.click(within(section).getByRole("button", { name: "Putuskan" }));
    expect(within(section).getByRole("group", { name: /^Putuskan Discord\?/ })).toBeTruthy();
    await accessible(section);
    await userEvent.click(within(section).getByRole("button", { name: "Batal" }));
    expect(mocks.unlink).not.toHaveBeenCalled();
    await userEvent.click(within(section).getByRole("button", { name: "Putuskan" }));
    await userEvent.click(within(section).getByRole("button", { name: "Ya, putuskan" }));
    expect(mocks.unlink).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(section).getByRole("status").textContent).toBe("Discord diputus. Kamu tetap di server sampai keluar sendiri."));
  });
});
