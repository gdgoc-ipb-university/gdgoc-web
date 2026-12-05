import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import type { NavViewer } from "@/lib/nav-viewer";
import { guestVisitor, leagueAction } from "@/lib/league-status";
import { LeagueActions } from "./main-action";

// The landing's actions against a fake session check and a fake Convex: what `league.mine` answers decides the button.
let viewer: NavViewer | null | undefined = null;
let mine: unknown;
const asked: string[] = [];
vi.mock("@/components/header", () => ({ useNavViewer: () => viewer }));
vi.mock("@/components/member-provider", () => ({ MemberProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => { if (args !== "skip") asked.push(getFunctionName(ref)); return mine; },
}));

const at = (iso: string) => Date.parse(iso);
const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" };
const team = { _id: "t", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: null, trackLocked: false, standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, members: [] };
const participant = (fields: object) => ({ eligible: true, openEarly: false, paymentConfigured: true, paymentTest: false, member: false, profile, team: null, ...fields });
const renderActions = () => render(<LeagueActions guest={leagueAction(guestVisitor, Date.now())}><a href="https://example.com/ig">Pantau info di Instagram</a></LeagueActions>);
const main = () => screen.getAllByRole("link")[0];
/** Waits for the signed-in chunk to load and show this button. */
const button = (name: string) => screen.findByRole("link", { name: new RegExp(`^${name}`) });

beforeEach(() => { vi.useFakeTimers({ now: at("2026-12-01T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); viewer = null; mine = undefined; asked.length = 0; });

describe("the league landing's main button (#460)", () => {
  it("shows a guest the static Daftar without asking Convex, and nothing once registration closes", () => {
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
    rerender(<LeagueActions guest={leagueAction(guestVisitor, Date.now())} />);
    expect(await button("Lengkapi profil")).toBeTruthy();
  });

  it("says when teams form before 7 December, then asks to form one", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    mine = participant({});
    const { container } = renderActions();
    expect(await button("Tim dibentuk mulai 7 Desember")).toBe(main());
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
    cleanup();
    vi.setSystemTime(at("2026-12-07T00:00:00+07:00"));
    renderActions();
    expect(await button("Bentuk tim")).toBe(main());
  });

  it("asks a team to finish registering, and before the window opens points to its team home with the day", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    mine = participant({ team });
    renderActions();
    expect(await button("Buka Dashboard Peserta")).toBe(main());
    expect(screen.getByText("Pendaftaran tim dibuka Senin, 7 Desember 2026, 00.00 WIB.")).toBeTruthy();
    cleanup();
    vi.setSystemTime(at("2026-12-08T09:00:00+07:00"));
    renderActions();
    expect(await button("Selesaikan pendaftaran")).toBe(main());
  });

  it("tells a registered team its wave and price are locked until payment opens, then asks it to pay by its deadline", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    const lock = { wave: "early", price: null, payBy: at("2026-12-12T23:59:59.999+07:00"), lockedAt: at("2026-12-08T09:30:00+07:00") };
    mine = participant({ team: { ...team, lock } });
    vi.setSystemTime(at("2026-12-08T10:00:00+07:00"));
    const { container } = renderActions();
    expect(await button("Buka Dashboard Peserta")).toBe(main());
    expect(screen.getByText("Gelombang dan harga timmu sudah terkunci. Pembayaran dibuka di Dashboard Peserta mulai Kamis, 10 Desember 2026, 00.00 WIB.")).toBeTruthy();
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
    cleanup();
    vi.setSystemTime(at("2026-12-11T10:00:00+07:00"));
    renderActions();
    expect(await button("Bayar pendaftaran")).toBe(main());
    expect(screen.getByText("Bayar sebelum Sabtu, 12 Desember 2026, 23.59 WIB.")).toBeTruthy();
  });

  it("leaves Daftar for an account the league refuses", async () => {
    viewer = { firstName: "Rania", initial: "R" };
    mine = { eligible: false, reason: "deactivated" };
    renderActions();
    await vi.waitFor(() => expect(asked).toContain("league:mine"));
    expect(main().textContent?.trim()).toBe("Daftar");
  });
});
