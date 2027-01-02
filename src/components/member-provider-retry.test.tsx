import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

/** The "Lihat sebagai" layer has its own tests (view-as.test.tsx); here it passes the page through. */
vi.mock("./view-as", () => ({ useViewAs: () => null, ViewAsLayer: ({ children }: { children: ReactNode }) => children }));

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
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
    const path = pathOf(input).replace("/api/auth", "");
    calls.push(path);
    const queue = answers[path] ?? [down];
    return (queue.length > 1 ? queue.shift()! : queue[0])();
  }) as unknown as typeof fetch;
  return (path: string) => calls.filter((called) => called === path).length;
}

/** The session store lives for the whole module, so each case loads the provider afresh, after its fetch is in place. */
async function renderProvider() {
  vi.resetModules();
  const [{ MemberProvider }, { useBackendAuth }] = await Promise.all([import("./member-provider"), import("@/lib/backend/hooks")]);
  function Auth() {
    const { isLoading, isAuthenticated } = useBackendAuth();
    const state = isLoading ? "loading" : isAuthenticated ? "signed in" : "guest";
    states.push(state);
    return <p data-testid="auth">{state}</p>;
  }
  render(<MemberProvider><Auth /></MemberProvider>);
}

beforeEach(() => { states.length = 0; vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test"); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("MemberProvider when an auth read fails", () => {
  it("keeps connecting and reads the session again instead of showing a signed-in member as a guest", async () => {
    const count = serve({ "/get-session": [down, session] });
    await renderProvider();
    await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("signed in"), { timeout: 4000 });
    expect(states).not.toContain("guest");
    expect(count("/get-session")).toBe(2);
  });

  it("shows a visitor with no session as a guest after one read", async () => {
    const count = serve({ "/get-session": [() => Response.json(null)] });
    await renderProvider();
    await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("guest"));
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(count("/get-session")).toBe(1);
  });
});
