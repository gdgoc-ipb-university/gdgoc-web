import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { getFunctionName, makeFunctionReference, type FunctionReference } from "convex/server";
import { LoadedQueryScope, useLoadedQuery, useReloadLoaded } from "./loaded-query";

// A fake client: each load answers with how many loads came before, or fails while `failing` is set.
let loads = 0;
let failing = false;
const queried = vi.fn();
const client = {
  query: async (ref: FunctionReference<"query">, args: unknown) => {
    queried(getFunctionName(ref), args);
    if (failing) throw new Error("Server menolak.");
    return ++loads;
  },
};
vi.mock("@/lib/backend/hooks", () => ({ useBackend: () => client }));

const list = makeFunctionReference<"query", { page: number }, number>("example:list");

function Shown({ page, skip = false, everyMs }: { page: number; skip?: boolean; everyMs?: number }) {
  const value = useLoadedQuery(list, skip ? "skip" : { page }, { everyMs });
  const reload = useReloadLoaded();
  return <><p>{value === undefined ? "memuat" : `muatan ${value}`}</p><button type="button" onClick={reload}>Muat ulang</button></>;
}
class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  render() { return this.state.error ?? this.props.children; }
}

afterEach(() => { cleanup(); loads = 0; failing = false; queried.mockClear(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("useLoadedQuery (#471)", () => {
  it("loads once per change of arguments, and not while skipped", async () => {
    const { rerender } = render(<Shown page={1} skip />);
    expect(screen.getByText("memuat")).toBeTruthy();
    rerender(<Shown page={1} />);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    rerender(<Shown page={1} />);
    rerender(<Shown page={2} />);
    expect(await screen.findByText("muatan 2")).toBeTruthy();
    expect(queried.mock.calls).toEqual([["example:list", { page: 1 }], ["example:list", { page: 2 }]]);
  });

  it("loads every list in its scope again on reload, and nothing outside a scope", async () => {
    render(<LoadedQueryScope><Shown page={1} /></LoadedQueryScope>);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "Muat ulang" }).click());
    expect(await screen.findByText("muatan 2")).toBeTruthy();
    cleanup();
    render(<Shown page={1} />);
    expect(await screen.findByText("muatan 3")).toBeTruthy();
    act(() => screen.getByRole("button", { name: "Muat ulang" }).click());
    expect(queried).toHaveBeenCalledTimes(3);
  });

  it("loads again on its timer while the tab is in view", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Shown page={1} everyMs={60_000} />);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(await screen.findByText("muatan 2")).toBeTruthy();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(queried).toHaveBeenCalledTimes(2);
  });

  it("throws a failed load to the error boundary, as useQuery does", async () => {
    failing = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Boundary><Shown page={1} /></Boundary>);
    expect(await screen.findByText("Server menolak.")).toBeTruthy();
  });

  it("throws a failed first load in a scope too, as it has nothing to keep", async () => {
    failing = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Boundary><LoadedQueryScope><Shown page={1} /></LoadedQueryScope></Boundary>);
    expect(await screen.findByText("Server menolak.")).toBeTruthy();
  });

  it("throws a failed reload outside a scope, as before", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Boundary><Shown page={1} everyMs={60_000} /></Boundary>);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    failing = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(await screen.findByText("Server menolak.")).toBeTruthy();
  });

  it("keeps what a scope shows when a reload fails, and offers to try again until it loads (#686)", async () => {
    render(<Boundary><LoadedQueryScope><Shown page={1} /></LoadedQueryScope></Boundary>);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    failing = true;
    act(() => screen.getByRole("button", { name: "Muat ulang" }).click());
    const notice = await screen.findByRole("status");
    expect(notice.textContent).toMatch(/^Belum bisa memuat data terbaru\. Yang tampil dimuat pukul \d{2}\.\d{2} WIB\./);
    expect(screen.getByText("muatan 1")).toBeTruthy();

    // A retry that fails again settles back to "Coba lagi"; one that loads takes the notice away.
    act(() => screen.getByRole("button", { name: "Coba lagi" }).click());
    expect(screen.getByRole("button", { name: "Memuat ulang…" })).toHaveProperty("disabled", true);
    expect(await screen.findByRole("button", { name: "Coba lagi" })).toHaveProperty("disabled", false);
    expect(queried).toHaveBeenCalledTimes(3);
    failing = false;
    act(() => screen.getByRole("button", { name: "Coba lagi" }).click());
    expect(await screen.findByText("muatan 2")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("takes the notice away when the list that failed goes", async () => {
    const { rerender } = render(<LoadedQueryScope><Shown page={1} /></LoadedQueryScope>);
    expect(await screen.findByText("muatan 1")).toBeTruthy();
    failing = true;
    act(() => screen.getByRole("button", { name: "Muat ulang" }).click());
    expect(await screen.findByRole("status")).toBeTruthy();
    rerender(<LoadedQueryScope><p>Tab lain</p></LoadedQueryScope>);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
