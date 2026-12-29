import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { costLabel, GogoActivity, sumCounts } from "./activity";
import type { Permission } from "@/lib/permissions";
import { ViewerContext, type DashboardViewer } from "../viewer";
import { auditActor, auditSentence, GogoAudit } from "./audit";

let results: Record<string, unknown> = {};
const queried: unknown[] = [];
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => { queried.push(args); return results[getFunctionName(ref)]; },
  usePaginatedQuery: (ref: FunctionReference<"query">, args: unknown) => { queried.push(args); return { results: results[getFunctionName(ref)] ?? [], status: "Exhausted", loadMore: () => {} }; },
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
  window.history.replaceState(null, "", "/dashboard/gogo/riwayat");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); results = {}; queried.length = 0; });

const counts = { answers: 4, chimeIns: 1, reactions: 2, requests: 9, limited: 1, learned: 1, costMicroUsd: 1250 };
const limit = (used: number, cap: number) => ({ used, cap });
const activity = {
  days: [
    { day: "2026-11-22", limits: null, channels: [{ channelId: "1571107405788618853", ...counts }] },
    { day: "2026-11-23", limits: { answers: limit(300, 300), chimeIns: limit(6, 30), digests: limit(4, 12), triage: limit(41, 600) }, channels: [{ channelId: "1571107405788618853", ...counts, answers: 10 }, { channelId: "dm", ...counts, answers: 2, costMicroUsd: 750 }] },
  ],
  channels: [{ channelId: "1571107405788618853", name: "ngobrol" }, { channelId: "dm", name: null }],
};

describe("Aktivitas", () => {
  it("adds counts and writes the cost in dollars", () => {
    expect(sumCounts([counts, counts])).toEqual({ answers: 8, chimeIns: 2, reactions: 4, requests: 18, limited: 2, learned: 2, costMicroUsd: 2500 });
    expect(costLabel(31_250)).toBe("$0.0313");
    expect(costLabel(0)).toBe("$0.00");
  });

  it("totals the range, lists days newest first with limit use, and channels by activity", async () => {
    results = { "gogo:activity": activity };
    const { container } = render(<GogoActivity />);
    const stats = container.querySelector("dl.dash-stats")!;
    expect(stats.textContent).toContain("Jawaban16");
    expect(stats.textContent).toContain("Biaya$0.0033");
    const days = within(screen.getByRole("region", { name: "Aktivitas per hari" })).getAllByRole("row").slice(1);
    expect(days[0].querySelector("th")?.textContent).toBe("Sen, 23 Nov");
    expect(days[0].querySelector("[data-full]")?.textContent).toBe("Jawaban 300/300");
    expect(days[1].textContent).toContain("—");
    const channels = within(screen.getByRole("region", { name: "Aktivitas per channel" })).getAllByRole("row").slice(1);
    expect(channels.map((row) => row.querySelector("th")?.textContent)).toEqual(["#ngobrol", "DM"]);
    await accessible(container);
  });

  it("asks for another range, and says when there's nothing yet", async () => {
    results = { "gogo:activity": { days: [], channels: [] } };
    render(<GogoActivity />);
    expect(screen.getByRole("heading", { name: "Belum ada aktivitas dalam 7 hari ini." })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Rentang/ }));
    await userEvent.click(await screen.findByRole("option", { name: "30 hari" }));
    expect(queried.at(-1)).toEqual({ days: 30 });
  });
});

const entry = { via: "dashboard", action: "factAdded", target: "f1", detail: "fact", subject: "Nongkrong tiap Jumat", actor: "Nadia", discord: null } as const;

describe("Riwayat", () => {
  it.each([
    { who: "the account that made a change", change: {}, actor: "Nadia" },
    { who: "a deleted account", change: { actor: null }, actor: "Akun yang sudah dihapus" },
    { who: "someone in Discord", change: { via: "discord", discord: { id: "123456789012345678", name: "Raka" } }, actor: "Raka di Discord" },
    { who: "someone in Discord by id when the name is unknown", change: { via: "discord", discord: { id: "123456789012345678", name: null } }, actor: "ID Discord 123456789012345678 di Discord" },
    { who: "no one for a learned fact", change: { via: "chat" }, actor: "Gogo, dari obrolan" },
  ] as const)("names $who", ({ change, actor }) => {
    expect(auditActor({ ...entry, ...change })).toBe(actor);
  });

  it.each([
    { what: "a learned fact", change: { via: "chat" }, sentence: 'mempelajari fakta (isi sekarang: "Nongkrong tiap Jumat")' },
    { what: "a pinned rule", change: { detail: "rule,pinned" }, sentence: 'menambahkan aturan yang disematkan (isi sekarang: "Nongkrong tiap Jumat")' },
    { what: "edited fields", change: { action: "factEdited", detail: "text,triggers" }, sentence: 'mengubah isi, kata pemicu sebuah ingatan (isi sekarang: "Nongkrong tiap Jumat")' },
    { what: "an expired fact", change: { action: "factDeleted", detail: "expired", subject: null }, sentence: "melupakan sebuah ingatan yang 90 hari tidak dipakai" },
    { what: "a fact dropped for room", change: { action: "factDeleted", detail: "full", subject: null }, sentence: "melupakan sebuah ingatan dari member untuk memberi ruang" },
    { what: "a fact deleted since, without its text", change: { action: "factPinned", subject: null }, sentence: "menyematkan sebuah ingatan yang kini sudah dihapus" },
    { what: "a teacher known only by id", change: { action: "teacherAllowed", target: "123456789012345678", subject: null }, sentence: "mengizinkan ID Discord 123456789012345678 mengajari Gogo" },
    { what: "a teacher who left the server", change: { via: "gogo", action: "teacherRemoved", target: "123456789012345678", subject: "Raka", detail: "left" }, sentence: "menghapus Raka dari pengajar karena keluar dari server" },
    { what: "channel settings", change: { action: "channelChanged", target: "1", subject: "ngobrol", detail: "configured,reads=off,liveliness=lively,paused=on" },
      sentence: "mengubah #ngobrol: pengaturan situs mulai berlaku, tidak dibaca, keramaian ramai, dijeda sampai dilanjutkan" },
    { what: "an import", change: { action: "imported", detail: "facts=12,teachers=2" }, sentence: "mengimpor 12 ingatan dan 2 pengajar yang sudah dimilikinya" },
  ] as const)("says what changed for $what", ({ change, sentence }) => {
    expect(auditSentence({ ...entry, ...change })).toBe(sentence);
  });

  it("lists entries newest first as the server sends them", async () => {
    results = { "gogo:auditLog": [{ ...entry, _id: "a1", at: Date.parse("2026-11-23T10:00:00+07:00") }, { ...entry, _id: "a2", at: 1, action: "channelsReset", target: "all", detail: null, subject: null }] };
    const { container } = render(<ViewerContext.Provider value={{ permissions: [] as Permission[] } as unknown as DashboardViewer}><GogoAudit /></ViewerContext.Provider>);
    const items = container.querySelectorAll("li");
    expect(items[0].textContent).toContain('Nadia menambahkan fakta (isi sekarang: "Nongkrong tiap Jumat")');
    expect(items[1].textContent).toContain("mengembalikan pilihan channel ke CHAT_CHANNEL_IDS");
    await accessible(container);
  });

  it("keeps its area in the URL and asks the server for that area (#685)", async () => {
    window.history.replaceState(null, "", "/dashboard/gogo/riwayat?area=teachers");
    const { container } = render(<ViewerContext.Provider value={{ permissions: [] as Permission[] } as unknown as DashboardViewer}><GogoAudit /></ViewerContext.Provider>);
    const area = () => screen.getByRole("button", { name: /Perubahan di/ });
    expect(area().textContent).toContain("Pengajar");
    expect(queried.at(-1)).toEqual({ area: "teachers" });
    expect(screen.getByRole("heading", { name: "Belum ada perubahan di Pengajar." })).toBeTruthy();
    await accessible(container);
    await userEvent.click(area());
    await userEvent.click(await screen.findByRole("option", { name: "Channel" }));
    expect(window.location.search).toBe("?area=channels");
    expect(queried.at(-1)).toEqual({ area: "channels" });
    await userEvent.click(area());
    await userEvent.click(await screen.findByRole("option", { name: "Semua bagian" }));
    expect(window.location.search).toBe("");
    expect(queried.at(-1)).toEqual({ area: "all" });
  });
});
