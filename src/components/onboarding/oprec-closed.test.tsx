import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { OnboardingPage } from "./flow";
import { authClient } from "@/lib/auth-client";
import { communityLinks } from "@/lib/community";
import { oprecClosed } from "@/lib/member-oprec";

// Onboarding while the member oprec is closed (#464), against a fake Convex and router.
type Status = { open: boolean; message: string | null; leagueOpenEarly: boolean };
let status: Status;
let owner = false;
let params = new URLSearchParams();
const saveStep = vi.fn(async (args: { step: number; revision: number; values: object }) => ({ ...args.values, _id: "p", nextStep: 2, revision: args.revision + 1 }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">) => ({
    "auth:viewer": { id: "u1", name: "Teman Baru", email: "baru@example.com", memberType: null, isAdmin: false, owner },
    "members:profile": null, "cohorts:myInvitation": null, "memberOprec:status": status,
  } as Record<string, unknown>)[getFunctionName(ref)],
  useMutation: () => saveStep,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => params }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(async () => ({ error: null })) } }));
vi.mock("../discord-link", () => ({ DiscordOnboardingCard: () => null }));

const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-01T10:00:00+07:00");
  status = { open: false, message: "Batch berikutnya dibuka sekitar Februari.", leagueOpenEarly: false };
  owner = false; params = new URLSearchParams();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const closedHeading = () => screen.queryByRole("heading", { level: 1, name: `${oprecClosed.title}.` });

describe("onboarding while the member oprec is closed", () => {
  it("shows the closed notice with the owners' message and the community links, instead of the form", async () => {
    const { container } = render(<OnboardingPage />);
    expect(closedHeading()).toBeTruthy();
    expect(screen.getByText("Batch berikutnya dibuka sekitar Februari.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Follow @gdgoc.ipb/ }).getAttribute("href")).toBe(communityLinks.instagram);
    expect(screen.getByRole("link", { name: /Gabung server Discord/ }).getAttribute("href")).toBe(communityLinks.discord);
    expect(screen.getByRole("link", { name: /Cara bergabung/ }).getAttribute("href")).toBe("/bergabung");
    expect(screen.queryByRole("button", { name: /Lanjut/ })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    // Before Tech League's team registration, it doesn't point there.
    expect(screen.queryByRole("link", { name: /Daftar lewat Tech League/ })).toBeNull();
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("says the default line when owners left no message", () => {
    status = { ...status, message: null };
    render(<OnboardingPage />);
    expect(screen.getByText(oprecClosed.fallback)).toBeTruthy();
  });

  it("keeps signing out", async () => {
    render(<OnboardingPage />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Keluar akun" }));
    expect(authClient.signOut).toHaveBeenCalledOnce();
  });

  it("points to Tech League's Daftar while its team registration is open, the one way in", () => {
    at("2026-12-10T10:00:00+07:00");
    render(<OnboardingPage />);
    expect(closedHeading()).toBeTruthy();
    expect(screen.getByRole("link", { name: /Daftar lewat Tech League/ }).getAttribute("href")).toBe("/league/daftar");
  });

  it("runs the normal flow on the league path during its window, and tells the server so on every save", async () => {
    at("2026-12-10T10:00:00+07:00");
    params = new URLSearchParams("next=league");
    render(<OnboardingPage />);
    expect(closedHeading()).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /Lanjut/ }));
    expect(saveStep).toHaveBeenCalledWith(expect.objectContaining({ step: 1, via: "league" }));
  });

  it("closes the league path outside its window, as the server does, and says when it opens or that it closed", () => {
    params = new URLSearchParams("next=league");
    render(<OnboardingPage />);
    expect(closedHeading()).toBeTruthy();
    expect(screen.getByText(/Datang dari Tech League\? Pendaftaran tim Tech League dibuka 7 Desember 2026\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Lihat Tech League/ }).getAttribute("href")).toBe("/league");
    cleanup();
    at("2027-01-07T00:00:00+07:00");
    render(<OnboardingPage />);
    expect(closedHeading()).toBeTruthy();
    expect(screen.getByText("Pendaftaran tim Tech League sudah ditutup pada 6 Januari 2027.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Tech League/ })).toBeNull();
  });

  it("says nothing about the league's dates to a visitor who didn't come from it", () => {
    render(<OnboardingPage />);
    expect(screen.queryByText(/Datang dari Tech League/)).toBeNull();
  });

  it("opens the league path early where the deployment opens team registration early (staging)", () => {
    params = new URLSearchParams("next=league");
    status = { ...status, leagueOpenEarly: true };
    render(<OnboardingPage />);
    expect(closedHeading()).toBeNull();
  });

  it("lets owners through, as the server does", () => {
    owner = true;
    render(<OnboardingPage />);
    expect(closedHeading()).toBeNull();
  });
});

describe("onboarding while the member oprec is open", () => {
  it("runs the normal flow and sends no league mark off the league path", async () => {
    status = { open: true, message: null, leagueOpenEarly: false };
    render(<OnboardingPage />);
    expect(closedHeading()).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /Lanjut/ }));
    expect(saveStep).toHaveBeenCalledWith({ step: 1, revision: 0, values: expect.any(Object) });
  });
});
