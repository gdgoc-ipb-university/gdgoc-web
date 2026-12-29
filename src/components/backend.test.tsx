import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemberProvider } from "./member-provider";
import { api } from "@/lib/backend/api";
import { useBackend, useMutation, usePaginatedQuery, useQuery } from "@/lib/backend/hooks";
import { useLoadedQuery } from "./dashboard/loaded-query";
import { useAttachment, usePhoto } from "@/lib/backend/uploads";
import { memberOprecStatus } from "@/lib/member-oprec-status";
import { issueRun, signedIn } from "@/lib/bogor-run/online";

const auth = vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test");
  return { user: "one", getSession: vi.fn() };
});
vi.mock("@/lib/auth-client", () => ({ authClient: {
  useSession: () => ({ data: auth.user ? { user: { id: auth.user }, session: { id: auth.user } } : null }),
  getSession: auth.getSession,
} }));
const put = vi.hoisted(() => vi.fn());
vi.mock("@/lib/upload", () => ({ putFile: put }));
const requests: { path: string; body: object; init: RequestInit }[] = [];
let reply: (path: string) => unknown;
const wrapper = MemberProvider;
const socket = { close: vi.fn(), send: vi.fn(), onopen: () => {}, onmessage: vi.fn<(event: { data: string }) => void>() };
beforeEach(() => {
  auth.user = "one";
  requests.length = 0;
  vi.stubGlobal("WebSocket", class { constructor() { return socket; } });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push({ path, body: JSON.parse(String(init.body)), init });
    return Response.json(path === "/viewAs/current" ? null : await reply(path));
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("isolates sessions, skips reads, keys by arguments and refreshes after writes", async () => {
  let value = 1;
  reply = (path) => path === "/memberOprec/set" ? ++value : { name: auth.user, value };
  const hook = renderHook((id: string) => ({
    row: useQuery(api.assignments.get, id ? { id } : "skip"),
    change: useMutation(api.memberOprec.set),
    client: useBackend(),
  }), { wrapper, initialProps: "" });
  expect(hook.result.current.row).toBeUndefined();
  expect(requests.some(({ path }) => path === "/assignments/get")).toBe(false);
  hook.rerender("first");
  await waitFor(() => expect(hook.result.current.row).toMatchObject({ name: "one", value: 1 }));
  await act(() => hook.result.current.change({ open: true, message: "" }));
  await waitFor(() => expect(hook.result.current.row).toMatchObject({ value: 2 }));
  hook.rerender("second");
  expect(hook.result.current.row).toBeUndefined();
  await waitFor(() => expect(hook.result.current.row).toBeDefined());
  auth.user = "two";
  hook.rerender("second");
  expect(hook.result.current.row).toBeUndefined();
  await waitFor(() => expect(hook.result.current.row).toMatchObject({ name: "two" }));
  await expect(hook.result.current.client.query(api.auth.viewer, {})).resolves.toMatchObject({ name: "two" });
});

it("does not replay a privileged staff query after switching to a read-only role", async () => {
  let viewed = false;
  reply = (path) => {
    if (path === "/viewAs/start") { viewed = true; return { home: "member" }; }
    return { allowed: !viewed };
  };
  const hook = renderHook(() => ({
    stats: useQuery(api.dashboard.stats, {}),
    start: useMutation(api.viewAs.start),
  }), { wrapper });
  await waitFor(() => expect(hook.result.current.stats).toMatchObject({ allowed: true }));
  await act(() => hook.result.current.start({ target: { kind: "role", roleId: null }, reason: "Check access for members", minutes: 15 }));
  expect(requests.filter(({ path }) => path === "/dashboard/stats")).toHaveLength(1);
  expect(requests.filter(({ path }) => path === "/viewAs/current")).toHaveLength(2);
});
it("appends cursor pages once and resets when a list is skipped", async () => {
  let page = 0;
  reply = () => ({ page: [{ id: String(++page) }], isDone: page === 2, continueCursor: "next" });
  const hook = renderHook((skip: boolean) => usePaginatedQuery(api.appreciations.mine, skip ? "skip" : {}, { initialNumItems: 3 }), { wrapper, initialProps: false });
  await waitFor(() => expect(hook.result.current.status).toBe("CanLoadMore"));
  act(() => { hook.result.current.loadMore(2); hook.result.current.loadMore(2); });
  await waitFor(() => expect(hook.result.current.status).toBe("Exhausted"));
  expect(hook.result.current.results.map((row) => row._id)).toEqual(["1", "2"]);
  expect(requests.at(-1)?.body).toEqual({ paginationOpts: { cursor: "next", numItems: 2 } });
  hook.rerender(true);
  expect(hook.result.current.results).toEqual([]);
});

it("subscribes loaded staff lists, refetches only notified lists and closes on sign-out", async () => {
  let version = 1;
  reply = () => ({ version });
  const hook = renderHook(() => ({
    documents: useLoadedQuery(api.leagueDocuments.reviewTeams, { search: "", track: "all", state: "all", page: 1, pageSize: 10 }),
    withdrawals: useLoadedQuery(api.leagueWithdrawals.staffList, { search: "", state: "all", page: 1, pageSize: 10 }),
  }), { wrapper });
  await waitFor(() => expect(hook.result.current.documents).toMatchObject({ version: 1 }));
  socket.onopen();
  for (const topic of ["staff:documents", "staff:withdrawals"]) {
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: "subscribe", topic }));
    act(() => socket.onmessage({ data: JSON.stringify({ type: "subscribed", topic }) }));
  }
  await waitFor(() => expect(requests.filter(({ path }) => path === "/leagueWithdrawals/staffList")).toHaveLength(2));
  version++;
  act(() => socket.onmessage({ data: JSON.stringify({ topic: "staff:documents", queries: ["leagueDocuments.reviewTeams"] }) }));
  await waitFor(() => expect(hook.result.current).toMatchObject({ documents: { version: 2 }, withdrawals: { version: 1 } }));
  act(() => socket.onmessage({ data: JSON.stringify({ topic: "staff:withdrawals", queries: ["leagueWithdrawals.staffList"] }) }));
  await waitFor(() => expect(hook.result.current.withdrawals).toMatchObject({ version: 2 }));
  auth.user = "";
  hook.rerender();
  expect(socket.close).toHaveBeenCalled();
});

it("uses the API for public server, league and ticket reads without cookies", async () => {
  reply = (path) => path === "/memberOprec/status" ? { open: true, message: null } : { seed: 3, issuedAt: 5, token: "ticket" };
  auth.getSession.mockResolvedValue({ data: { user: { id: "one" } } });
  expect(await signedIn(true)).toBe(true);
  expect(await memberOprecStatus()).toEqual({ open: true, message: null });
  expect(requests[0].init.next?.revalidate).toBe(60);
  expect(await issueRun()).toMatchObject({ seed: 3 });
  expect(requests.map(({ init }) => init.credentials)).toEqual(["omit", "omit"]);
});

it("uses the signed PUT requirements and returns action results", async () => {
  reply = (path) => path.endsWith("Url") ? { url: "signed", key: "photo", storageId: "file" } : { fileId: "saved" };
  const { result } = renderHook(() => ({ photo: usePhoto(), attach: useAttachment() }), { wrapper });
  const file = new File(["data"], "sample.jpg", { type: "image/jpeg" });
  const opts = { file, signal: new AbortController().signal, onProgress: vi.fn() };
  await act(async () => {
    await result.current.photo(opts);
    expect(await result.current.attach({ ...opts, assignmentId: "task" as import("../../convex/_generated/dataModel").Id<"assignments"> })).toEqual({ fileId: "saved" });
  });
  expect(requests.find(({ path }) => path === "/photos/set")?.body).toEqual({ key: "photo" });
  expect(requests.find(({ path }) => path === "/assignments/generateUploadUrl")?.body).toEqual({ assignmentId: "task", size: 4, contentType: file.type });
  expect(put).toHaveBeenLastCalledWith("signed", file, file.type, opts.onProgress, opts.signal, true);
});

it("refuses every write during a view except ending it and opening a file (#804, #810), and writes again after", async () => {
  let viewing = true;
  const view = { mode: "user", kind: "member", name: "Rania Putri", startedAt: 1, expiresAt: Date.now() + 60_000, reason: "Tiket #12", allowed: true };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    requests.push({ path, body: JSON.parse(String(init.body)), init });
    if (path === "/viewAs/stop") viewing = false;
    return Response.json(path === "/viewAs/current" && viewing ? view : null);
  });
  const hook = renderHook(() => ({
    ensure: useMutation(api.cards.ensure), request: useMutation(api.leagueUploads.request), stop: useMutation(api.viewAs.stop),
    document: useMutation(api.leagueDocuments.download), upload: useMutation(api.leagueUploads.download), statement: useMutation(api.leagueWithdrawals.download),
  }), { wrapper });
  const sent = (path: string) => requests.filter((request) => request.path === path).length;
  await waitFor(() => expect(document.querySelector("[data-view-as-root]")?.textContent).toContain("Rania Putri"));
  const refused = { message: expect.stringContaining("Hanya baca"), data: { code: "VIEW_AS_READ_ONLY" } };
  await act(async () => {
    await expect(hook.result.current.ensure({})).rejects.toMatchObject(refused);
    await expect(hook.result.current.request({} as never)).rejects.toMatchObject(refused);
    await hook.result.current.document({ documentId: "d" } as never);
    await hook.result.current.upload({ uploadId: "u" } as never);
    await hook.result.current.statement({ withdrawalId: "w" } as never);
  });
  expect(["/cards/ensure", "/leagueUploads/request", "/leagueDocuments/download", "/leagueUploads/download", "/leagueWithdrawals/download"].map(sent)).toEqual([0, 0, 1, 1, 1]);
  await act(() => hook.result.current.stop({}));
  await waitFor(() => expect(document.querySelector("[data-view-as-root]")?.textContent).toContain("Selesai melihat"));
  await act(() => hook.result.current.ensure({}));
  expect(sent("/cards/ensure")).toBe(1);
});
