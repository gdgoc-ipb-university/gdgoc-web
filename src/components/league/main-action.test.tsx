import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import type { NavViewer } from "@/lib/nav-viewer";
import { LeagueActions } from "./main-action";

// The landing's actions against a fake session check and a fake backend: what `league.mine` answers decides the button.
let viewer: NavViewer | null | undefined = null;
let mine: unknown;
const asked: string[] = [];
vi.mock("@/components/header", () => ({ useNavViewer: () => viewer }));
vi.mock("@/components/member-provider", () => ({ MemberProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => { if (args !== "skip") asked.push(getFunctionName(ref)); return mine; },
}));

const at = (iso: string) => Date.parse(iso);
const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" };
const team = { _id: "t", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: null, trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true }, standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, members: [] };
const participant = (fields: object) => ({ eligible: true, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team: null, ...fields });
const renderActions = () => render(<LeagueActions at={Date.now()}><a href="https://example.com/ig">Pantau info di Instagram</a></LeagueActions>);
const main = () => screen.getAllByRole("link")[0];
/** Waits for the signed-in chunk to load and show this button. */
const button = (name: string) => screen.findByRole("link", { name: new RegExp(`^${name}`) });

beforeEach(() => { vi.useFakeTimers({ now: at("2026-12-08T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); viewer = null; mine = undefined; asked.length = 0; });

describe("the league landing's main button (#460)", () => {
  it("says when registration opens, as text and not a control, until 14.00 WIB, then turns into Daftar Sekarang on its own", async () => {
    vi.setSystemTime(at("2026-12-07T13:59:59+07:00"));
    const { container } = render(<LeagueActions at={Date.now()} signInLabel="Daftar Sekarang" />);
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByText("Dibuka 14.00 WIB").tagName).toBe("SPAN");
    expect(screen.getByText("Pendaftaran dibuka Senin, 7 Desember 2026, 14.00 WIB.")).toBeTruthy();
    expect(container.querySelectorAll("[tabindex], a, button")).toHaveLength(0);
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
    // The page's clock, checked each second, opens it at 14.00.00 without a reload.
    vi.setSystemTime(at("2026-12-07T14:00:00+07:00"));
    const link = await vi.waitFor(() => screen.getByRole("link", { name: /^Daftar Sekarang/ }), { timeout: 2500 });
    expect(link.getAttribute("href")).toBe("/league/daftar");
    expect(screen.queryByText("Dibuka 14.00 WIB")).toBeNull();
  });

  it("shows a guest the static Daftar without asking the backend, and nothing once registration closes", () => {
    renderActions();
    expect(main().textContent?.trim()).toBe("Daftar");
    expect(main().getAttribute("href")).toBe("/league/daftar");
    expect(asked).toEqual([]);
    cleanup();
    vi.setSystemTime(at("2027-01-07T00:00:00+07:00"));
    renderActions();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Pantau info di Instagram"]);
  });

  it("keeps Daftar while a signed-in visitor's state loads, then asks for the profile", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    const { rerender } = renderActions();
    await vi.waitFor(() => expect(asked).toContain("league:mine"));
    expect(main().textContent?.trim()).toBe("Daftar");
    mine = { eligible: false, reason: "profile", prefill: null, teamName: null };
    rerender(<LeagueActions at={Date.now()} />);
    expect(await button("Lengkapi profil")).toBeTruthy();
  });

  it("tells a registered team its wave and price are locked until payment opens, then asks it to pay by its deadline", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    // Registered where the deployment opens teams early, before payment opened on 7 December.
    const lock = { wave: "early", price: null, payBy: at("2026-12-12T23:59:59.999+07:00"), lockedAt: at("2026-12-06T09:30:00+07:00") };
    mine = participant({ team: { ...team, lock } });
    vi.setSystemTime(at("2026-12-06T10:00:00+07:00"));
    const { container } = renderActions();
    expect(await button("Buka Dashboard Peserta")).toBe(main());
    expect(screen.getByText(/mulai Senin, 7 Desember 2026, 00\.00 WIB/)).toBeTruthy();
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
    cleanup();
    vi.setSystemTime(at("2026-12-11T10:00:00+07:00"));
    renderActions();
    expect(await button("Bayar pendaftaran")).toBe(main());
    expect(screen.getByText(/Sabtu, 12 Desember 2026, 23\.59 WIB/)).toBeTruthy();
  });

  it("leaves Daftar for an account the league refuses", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    mine = { eligible: false, reason: "deactivated" };
    renderActions();
    await vi.waitFor(() => expect(asked).toContain("league:mine"));
    expect(main().textContent?.trim()).toBe("Daftar");
  });
});
