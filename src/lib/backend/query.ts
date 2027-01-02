import { createContext, useContext, useEffect, useEffectEvent, useRef } from "react";
import { QueryClientContext, useInfiniteQuery, useMutation as useCommand, useQuery as useRead, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { createLiveClient } from "gdgoc-api/packages/shared/live";
import { fileOpens } from "gdgoc-api/packages/shared/src/lib/view-as";
import type { Answer, api, Endpoint } from "./api";
import { request } from "./eden";
import { liveTopics } from "./live-topics";

type Session = {
  client: QueryClient;
  isLoading: boolean; userId?: string; subscribe: ReturnType<typeof createLiveClient>;
  readOnly: string | null; reload: Set<() => void>;
};
export const SessionContext = createContext<Session | null>(null);
export function useBackendAuth() {
  const session = useContext(SessionContext)!;
  return { isLoading: session.isLoading, isAuthenticated: Boolean(session.userId) };
}

// Cancel even an initial read: otherwise a notice or write during that read can be lost to deduplication.
async function refresh(client: QueryClient, name?: string) {
  const filter = name ? { queryKey: [name] } : {};
  await client.cancelQueries(filter);
  await client.invalidateQueries(filter);
}

/** Loaded staff lists keep their stale-on-error behaviour and their own reload controls. */
export function useLive(name: string, args: unknown, data: unknown, reload: () => void, loaded = false) {
  const session = useContext(SessionContext);
  const run = useEffectEvent(reload);
  const skip = args === "skip";
  const client = useContext(QueryClientContext);
  const mine = name.endsWith(":current") && session?.userId
    ? client?.getQueryData<Answer<typeof api.league.mine>>(["league:mine", {}]) : null;
  const topics = JSON.stringify(liveTopics(name, args, data, session?.userId, mine?.eligible ? mine.team?.id : undefined));
  useEffect(() => {
    if (!session || skip) return;
    const notify = () => run();
    if (loaded) session.reload.add(notify);
    const watches: ReturnType<typeof liveTopics> = JSON.parse(topics);
    const stops = watches.map(({ topic, query, paymentCodeLive }) => session.subscribe(topic, query, notify, paymentCodeLive));
    return () => { session.reload.delete(notify); for (const stop of stops) stop(); };
  }, [session, topics, loaded, skip]);
}

/** An endpoint's answer, or undefined while it loads or its arguments are "skip". */
export function useQuery<Args, Answer>(name: Endpoint<Args, Answer>, args: NoInfer<Args> | "skip"): Answer | undefined {
  const client = useQueryClient();
  const { data } = useRead({ queryKey: [name, args], enabled: args !== "skip",
    queryFn: ({ signal }) => request(name, args as Args, { signal }),
  });
  useLive(name, args, data, () => {
    void refresh(client, name);
    if (name === "leaguePayments:current") void refresh(client, "league:mine");
    if (name === "league:mine") for (const area of ["Payments", "Documents", "Submissions", "Withdrawals"]) {
      void refresh(client, "league" + area + ":current");
    }
  });
  return data;
}

type PageArgs = { paginationOpts: { cursor: string | null; numItems: number } };
type Page<Row> = { page: Row[]; isDone: boolean; continueCursor: string };

/** A list read page by page: `loadMore` adds the next one below. */
export function usePaginatedQuery<Args extends PageArgs, Row>(name: Endpoint<Args, Page<Row>>, args: Omit<NoInfer<Args>, "paginationOpts"> | "skip", { initialNumItems }: { initialNumItems: number }) {
  const next = useRef(initialNumItems);
  const list = useInfiniteQuery({
    queryKey: [name, args, initialNumItems], enabled: args !== "skip",
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => request(name, { ...(args === "skip" ? {} : args), paginationOpts: {
      cursor: pageParam, numItems: pageParam === null ? initialNumItems : next.current,
    } } as Args, { signal }),
    getNextPageParam: (page) => page.isDone ? undefined : page.continueCursor,
  });
  const results = list.data?.pages.flatMap((page) => page.page) ?? [];
  const loadMore = (count: number) => {
    if (!list.hasNextPage || list.isFetching) return;
    next.current = count;
    void list.fetchNextPage({ cancelRefetch: false });
  };
  const status = !list.data ? "LoadingFirstPage" : !list.hasNextPage ? "Exhausted" : list.isFetching ? "LoadingMore" : "CanLoadMore";
  return { results, loadMore, status };
}

export function useWrite<Args, T>(name: string, send: (args: Args) => Promise<T>) {
  const session = useContext(SessionContext)!;
  const client = useQueryClient();
  return useCommand({
    mutationFn: async (args: Args) => {
      const opens: readonly string[] = fileOpens;
      if (session.readOnly && name !== "viewAs:stop" && !opens.includes(name)) {
        throw Object.assign(new Error(session.readOnly), { data: { code: "VIEW_AS_READ_ONLY", message: session.readOnly } });
      }
      return send(args);
    },
    onSuccess: (result) => {
      // Karya grants and private file verdicts belong to the open form. Only save changes the team's reads.
      if (name === "leagueUploads:request" || name === "leagueUploads:confirm") return;
      // The dashboard checks enrolments on every mount. A zero count means nothing changed.
      if (name === "leaguePayments:clock" || (name === "cohorts:claimMine" && result === 0)) return;
      // The server already switched identity. Let Viewer replace the subtree; never replay the previous user's reads.
      if (name === "viewAs:start" || name === "viewAs:stop") return refresh(session.client, "viewAs:current");
      for (const reload of session.reload) reload();
      return refresh(client);
    },
  }).mutateAsync;
}

export function useMutation<Args, Answer>(name: Endpoint<Args, Answer>) {
  return useWrite(name, (args: Args) => request(name, args as NoInfer<Args>));
}
const reads = { query: request };
export function useBackend() { return reads; }
