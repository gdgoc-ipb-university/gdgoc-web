import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { DashboardViewer } from "./viewer";
import { ViewerContext } from "./viewer";
import { keysFor, roleFor, type TestViewer } from "./viewer.testing";
import { AccessLogPage } from "./access-log";

let rows: unknown[] = [];
const queried: unknown[] = [];
vi.mock("@/lib/backend/hooks", () => ({
  usePaginatedQuery: (_: unknown, args: unknown) => { queried.push(args); return { results: rows, status: "Exhausted", loadMore: () => {} }; },
}));
// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
beforeEach(() => {
  window.history.replaceState(null, "", "/dashboard/anggota/riwayat");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); rows = []; queried.length = 0; });

const viewer = (role: TestViewer): DashboardViewer => ({
  id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: roleFor(role), active: true, onboarded: true, permissions: keysFor(role), roles: role === "admin" ? ["Admin"] : [], memberType: null, division: null, tagConfirmed: false,
  campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false,
});
const show = (role: TestViewer = "owner") => render(<ViewerContext.Provider value={viewer(role)}><AccessLogPage /></ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

describe("Riwayat akses (#685)", () => {
  it("keeps its area tab in the URL and asks the server for that area", async () => {
    window.history.replaceState(null, "", "/dashboard/anggota/riwayat?area=programs");
    const { container } = show();
    const tab = (name: string) => screen.getByRole("button", { name });
    expect(tab("Program").getAttribute("aria-pressed")).toBe("true");
    expect(queried.at(-1)).toEqual({ area: "programs" });
    expect(screen.getByRole("heading", { name: "Belum ada perubahan di Program." })).toBeTruthy();
    await accessible(container);

    await userEvent.click(tab("Tech League"));
    expect(window.location.search).toBe("?area=league");
    expect(queried.at(-1)).toEqual({ area: "league" });
    await userEvent.click(tab("Semua"));
    expect(window.location.search).toBe("");
    expect(queried.at(-1)).toEqual({ area: "all" });
    expect(screen.getByRole("heading", { name: "Belum ada perubahan akses yang tercatat." })).toBeTruthy();
  });

  it("shows each change as a sentence with links to what it is about", async () => {
    rows = [{ _id: "l1", at: Date.parse("2026-12-07T10:00:00+07:00"), change: "roleAssigned", from: "", to: "Admin", detail: null, actorId: "a", targetId: "u1", actor: "Pemilik", target: "Rania Putri", targetMember: true, targetTeamCode: null, cohort: null, gathering: null, assignment: null }];
    const { container } = show();
    const entry = container.querySelector<HTMLElement>(".dash-access-log li")!;
    expect(entry.textContent).toContain("Pemilik memberi Rania Putri peran “Admin”.");
    expect(within(entry).getByRole("link", { name: "Anggota" }).getAttribute("href")).toBe("/dashboard/anggota/u1");
    await accessible(container);
  });

  it("links a participant who is not a member to their team's page, and someone on neither page nowhere (#818)", async () => {
    const at = Date.parse("2026-12-07T10:00:00+07:00");
    const row = { at, change: "viewAsStarted", from: "15", to: "Cek", detail: "user", actorId: "a", actor: "Pemilik", cohort: null, gathering: null, assignment: null };
    rows = [
      { ...row, _id: "l1", targetId: "p1", target: "Bima Peserta", targetMember: false, targetTeamCode: "CONTOH" },
      { ...row, _id: "l2", targetId: "p2", target: "Sari Peserta", targetMember: false, targetTeamCode: null },
      { ...row, _id: "l3", targetId: "u1", target: "Rania Putri", targetMember: true, targetTeamCode: null },
    ];
    const { container } = show();
    const [seated, teamless, member] = [...container.querySelectorAll<HTMLElement>(".dash-access-log li")];
    expect(within(seated).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Tim", "/dashboard/tech-league/dokumen/CONTOH"]]);
    expect(within(teamless).queryAllByRole("link")).toEqual([]);
    expect(within(member).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Anggota", "/dashboard/anggota/u1"]]);
    await accessible(container);
  });

  it("shows no tabs and asks nothing without the key", () => {
    show("member");
    expect(screen.getByRole("heading", { name: "Belum ada akses ke halaman ini." })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Bagian riwayat" })).toBeNull();
    expect(queried).toEqual([]);
  });
});
