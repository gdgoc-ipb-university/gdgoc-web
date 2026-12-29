import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import type { NavViewer } from "@/lib/nav-viewer";
import { leagueTwibbonCaption } from "@/lib/league-twibbon";
import { LeagueTwibbonCaption } from "./twibbon-caption";

// The twibbon page's caption against a fake session check and a fake backend: what `league.mine` answers fills it in.
let viewer: NavViewer | null | undefined = null;
let mine: unknown;
const asked: string[] = [];
vi.mock("@/components/header", () => ({ useNavViewer: () => viewer }));
vi.mock("@/components/member-provider", () => ({ MemberProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => { if (args !== "skip") asked.push(getFunctionName(ref)); return mine; },
}));

const profile = { fullName: "Rania Putri", institutionKind: "school", campus: "SMKN 1 Bogor", studyProgram: "Rekayasa Perangkat Lunak" };
const team = { _id: "t", name: "Tim Hujan", track: "uiux", trackName: "UI/UX Design", captain: true, inviteCode: "ABCD2345", withdrawnAt: null };
const captionText = () => document.querySelector(".twibbon-caption-text")!.textContent;
const signedIn = { firstName: "Rania", initial: "R" };

afterEach(() => { cleanup(); viewer = null; mine = undefined; asked.length = 0; });

describe("the league twibbon page's caption (#654)", () => {
  it("gives a guest the league's caption and a way to sign in, without asking the backend", async () => {
    const { container } = render(<LeagueTwibbonCaption />);
    expect(captionText()).toBe(leagueTwibbonCaption());
    expect(screen.getByRole("link", { name: "Masuk" }).getAttribute("href")).toBe("/league/daftar");
    expect(asked).toEqual([]);
    const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it("shows no sign-in line while the session check is still out", () => {
    viewer = undefined;
    render(<LeagueTwibbonCaption />);
    expect(captionText()).toBe(leagueTwibbonCaption());
    expect(screen.queryByRole("link", { name: "Masuk" })).toBeNull();
  });

  it("fills in a signed-in participant's school and category once league.mine answers, and copies that", async () => {
    viewer = signedIn;
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { rerender } = render(<LeagueTwibbonCaption />);
    await vi.waitFor(() => expect(asked).toContain("league:mine"));
    expect(captionText()).toBe(leagueTwibbonCaption());
    expect(screen.queryByRole("link", { name: "Masuk" })).toBeNull();

    mine = { eligible: true, profile, team };
    rerender(<LeagueTwibbonCaption />);
    const caption = captionText()!;
    expect(caption.split("\n")[0]).toBe("Aku siswa SMK dari SMKN 1 Bogor, siap bertanding di Tech League 2026 kategori UI/UX Design!");
    expect(caption).not.toContain("ABCD2345");
    await user.click(screen.getByRole("button", { name: /Salin caption/ }));
    expect(writeText).toHaveBeenCalledWith(caption);
  });

  it("keeps the league's caption for a signed-in visitor without a participant profile", async () => {
    viewer = signedIn;
    mine = { eligible: false, reason: "profile", openEarly: false, prefill: { fromMember: true, values: { fullName: "Rania", campus: "IPB University", studyProgram: "" } }, teamName: null };
    render(<LeagueTwibbonCaption />);
    await vi.waitFor(() => expect(asked).toContain("league:mine"));
    expect(captionText()).toBe(leagueTwibbonCaption());
  });
});
