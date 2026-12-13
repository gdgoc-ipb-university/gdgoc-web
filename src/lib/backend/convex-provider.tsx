"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ConvexProviderWithAuth } from "convex/react";
import { authClient } from "@/lib/auth-client";
import { ViewAsLayer } from "@/components/view-as";
import { ViewAwareClient } from "./view-as-client";

/**
 * The waits before reading the session or the Convex token again after a read failed (#345). A 5xx, a timeout or a lost
 * connection says nothing about the member, so the page keeps "connecting" for these three tries instead of showing the
 * sign-in screen to someone who is signed in. After the last one it gives up and shows sign-in, as before.
 */
export const RETRY_WAITS_MS = [1000, 2000, 4000];

/** A status that leaves the member's session unknown: no response at all, a server error, or a rate limit. */
const unknownOutcome = (status: number | undefined) => status === undefined || status >= 500 || status === 429;

export function ConvexMemberProvider({ children }: { children: ReactNode }) {
  const [convex] = useState(() => new ViewAwareClient(process.env.NEXT_PUBLIC_CONVEX_URL!));
  // "Lihat sebagai" (#804): the bar and the read-only guard sit inside every signed-in page, on both hosts.
  return <ConvexProviderWithAuth client={convex} useAuth={useMemberAuth}><ViewAsLayer onReadOnly={convex.setReadOnly}>{children}</ViewAsLayer></ConvexProviderWithAuth>;
}

// Same-origin Next.js auth: obtain the Convex JWT on each requested refresh.
// Convex verifies it before exposing authenticated queries and mutations.
export function useMemberAuth() {
  const { data, isPending, error, refetch } = authClient.useSession();
  const sessionId = data?.session.id;
  const [tries, setTries] = useState(0);
  // A signed-out visitor gets a 200 with no session and no error, so only a failed read is retried.
  const retrying = !data && Boolean(error) && unknownOutcome(error?.status) && tries < RETRY_WAITS_MS.length;
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => { setTries((count) => count + 1); void refetch(); }, RETRY_WAITS_MS[tries]);
    return () => clearTimeout(timer);
  }, [retrying, tries, refetch]);
  const fetchAccessToken = useCallback(async () => {
    if (!sessionId) return null;
    for (let attempt = 0; ; attempt++) {
      let status: number | undefined;
      try {
        const result = await authClient.convex.token({ fetchOptions: { throw: false } });
        if (result.data?.token) return result.data.token;
        status = result.error?.status;
      } catch { /* no response: try again */ }
      if (!unknownOutcome(status) || attempt >= RETRY_WAITS_MS.length) return null;
      await new Promise((resolve) => setTimeout(resolve, RETRY_WAITS_MS[attempt]));
    }
  }, [sessionId]);
  return { isLoading: isPending || retrying, isAuthenticated: Boolean(sessionId), sessionId, userId: data?.user.id, fetchAccessToken };
}
