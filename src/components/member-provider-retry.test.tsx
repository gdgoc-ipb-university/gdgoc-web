import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";

type Auth = { isLoading: boolean; isAuthenticated: boolean; fetchAccessToken: () => Promise<string | null> };

/** The "Lihat sebagai" layer has its own tests (view-as.test.tsx); here it passes the page through. */
vi.mock("./view-as", () => ({ ViewAsLayer: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/backend/view-as-client", () => ({ ViewAwareClient: class {} }));

/** The provider's auth state as Convex's provider would see it, and the token it would be handed once signed in. */
vi.mock("convex/react", () => ({
  ConvexReactClient: class {},
  ConvexProviderWithAuth: ({ children, useAuth }: { children: ReactNode; useAuth: () => Auth }) => {
    const { isLoading, isAuthenticated, fetchAccessToken } = useAuth();
    const [token, setToken] = useState("none yet");
    useEffect(() => { if (isAuthenticated) void fetchAccessToken().then((value) => setToken(value ?? "no token")); }, [isAuthenticated, fetchAccessToken]);
    const state = isLoading ? "loading" : isAuthenticated ? "signed in" : "guest";
    states.push(state);
    return <div><p data-testid="auth">{state}</p><p data-testid="token">{token}</p>{children}</div>;
  },
}));

const states: string[] = [];
const session = () => Response.json({
  session: { id: "session-1", userId: "user-1", token: "t", expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
  user: { id: "user-1", name: "Teman Uji", email: "teman@example.com" },
});
const down = () => new Response("Bad gateway", { status: 502 });
const pathOf = (input: RequestInfo | URL) => new URL(String(input instanceof Request ? input.url : input), "http://localhost").pathname;

/** Answers each auth path from its queue, repeating the last answer. Better Auth's client keeps the fetch it finds when it loads. */
function serve(answers: Record<string, (() => Response)[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const path = pathOf(input).replace("/api/auth", "");
    calls.push(path);
    const queue = answers[path] ?? [down];
    return (queue.length > 1 ? queue.shift()! : queue[0])();
  }));
  return (path: string) => calls.filter((called) => called === path).length;
}

/** The session store lives for the whole module, so each case loads the provider afresh, after its fetch is in place. */
async function renderProvider() {
  vi.resetModules();
  const { MemberProvider } = await import("./member-provider");
  render(<MemberProvider><p>Dashboard</p></MemberProvider>);
  await advance(0); // Flush Better Auth’s initial session read.
}

beforeEach(() => {
  states.length = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("MemberProvider when an auth read fails", () => {
  it("keeps connecting and reads the session again instead of showing a signed-in member as a guest", async () => {
    const count = serve({ "/get-session": [down, session], "/convex/token": [() => Response.json({ token: "jwt-1" })] });
    await renderProvider();
    await advance(999);
    expect(count("/get-session")).toBe(1);
    expect(screen.getByTestId("auth").textContent).toBe("loading");
    await advance(1);
    expect(screen.getByTestId("auth").textContent).toBe("signed in");
    expect(states).not.toContain("guest");
    expect(count("/get-session")).toBe(2);
  });

  it("shows a visitor with no session as a guest after one read", async () => {
    const count = serve({ "/get-session": [() => Response.json(null)] });
    await renderProvider();
    expect(screen.getByTestId("auth").textContent).toBe("guest");
    await advance(1200);
    expect(count("/get-session")).toBe(1);
  });

  it("asks for the Convex token again when the first try fails", async () => {
    const count = serve({ "/get-session": [session], "/convex/token": [down, () => Response.json({ token: "jwt-2" })] });
    await renderProvider();
    await advance(999);
    expect(count("/convex/token")).toBe(1);
    await advance(1);
    expect(screen.getByTestId("token").textContent).toBe("jwt-2");
    expect(count("/convex/token")).toBe(2);
  });

  it("hands Convex no token at once when the session is gone", async () => {
    const count = serve({ "/get-session": [session], "/convex/token": [() => Response.json({ message: "Unauthorized" }, { status: 401 })] });
    await renderProvider();
    expect(screen.getByTestId("token").textContent).toBe("no token");
    expect(count("/convex/token")).toBe(1);
  });
});
