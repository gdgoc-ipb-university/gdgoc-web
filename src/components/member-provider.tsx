"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createLiveClient } from "gdgoc-api/packages/shared/live";
import { useEffect, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { apiOrigin } from "@/lib/backend/config";
import { SessionContext } from "@/lib/backend/query";
import { useViewAs, ViewAsLayer } from "./view-as";

/**
 * The waits before reading the session again after a read failed (#345). A 5xx, a timeout or a lost connection says
 * nothing about the member, so the page keeps "connecting" for these three tries instead of showing the sign-in screen
 * to someone who is signed in. After the last one it gives up and shows sign-in.
 */
const RETRY_WAITS_MS = [1000, 2000, 4000];

/** A status that leaves the member's session unknown: no response at all, a server error, or a rate limit. */
const unknownOutcome = (status: number | undefined) => status === undefined || status >= 500 || status === 429;

function useMemberAuth() {
  const { data, isPending, error, refetch } = authClient.useSession();
  const [tries, setTries] = useState(0);
  // A signed-out visitor gets a 200 with no session and no error, so only a failed read is retried.
  const retrying = !data && Boolean(error) && unknownOutcome(error?.status) && tries < RETRY_WAITS_MS.length;
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => { setTries((count) => count + 1); void refetch(); }, RETRY_WAITS_MS[tries]);
    return () => clearTimeout(timer);
  }, [retrying, tries, refetch]);
  return { isLoading: isPending || retrying, sessionId: data?.session.id, userId: data?.user.id };
}

function queryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true, gcTime: 0 } } });
}

export function MemberProvider({ children }: { children: ReactNode }) {
  const { isLoading, sessionId, userId } = useMemberAuth();
  return <Session key={isLoading ? "pending" : sessionId ?? "guest"} userId={userId} isLoading={isLoading}>{children}</Session>;
}

// Never carry a cached page, a pending request, local form state or a socket into another login.
function Session({ children, userId, isLoading }: { children: ReactNode; userId?: string; isLoading: boolean }) {
  const [session] = useState(() => {
    let readOnly: string | null = null;
    return {
      client: queryClient(), subscribe: createLiveClient(apiOrigin()), userId, isLoading, reload: new Set<() => void>(),
      get readOnly() { return readOnly; },
      lock(tip: string | null) { readOnly = tip; },
    };
  });
  return <SessionContext value={session}><QueryClientProvider client={session.client}>
    <ViewAsLayer onReadOnly={session.lock}><Viewer>{children}</Viewer></ViewAsLayer>
  </QueryClientProvider></SessionContext>;
}

// The actor's banner survives a view ending. The viewed account's cache and component state must not.
function Viewer({ children }: { children: ReactNode }) {
  const view = useViewAs();
  return view ? <Viewed key={view.startedAt}>{children}</Viewed> : children;
}
function Viewed({ children }: { children: ReactNode }) {
  const [client] = useState(queryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
