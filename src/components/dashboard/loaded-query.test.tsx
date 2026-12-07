import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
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
vi.mock("convex/react", () => ({ useConvex: () => client }));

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

afterEach(() => { cleanup(); loads = 0; failing = false; queried.mockClear(); vi.useRealTimers(); });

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
});
