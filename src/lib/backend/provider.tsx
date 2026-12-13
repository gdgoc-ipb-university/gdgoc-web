"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createLiveClient } from "gdgoc-api/packages/shared/live";
import { useState, type ReactNode } from "react";
import { useViewAs, ViewAsLayer } from "@/components/view-as";
import { apiOrigin } from "./config";
import { useMemberAuth } from "./convex-provider";
import { SessionContext } from "./query";

function queryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, throwOnError: true, gcTime: 0 } } });
}

export function ApiProvider({ children }: { children: ReactNode }) {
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
