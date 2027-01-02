import { treaty } from "@elysiajs/eden";
import type { App } from "gdgoc-api/packages/shared/api";
import type { api, Endpoint } from "./api";
import { apiOrigin } from "./config";

// A removed or renamed POST must break typecheck, even for a function used only by a lazy export.
type Web = typeof api;
type Routes = { [M in keyof Web]: { [F in keyof Web[M]]: { post: unknown } } };
export function eden() {
  return treaty<App>(apiOrigin(), {
    fetch: { credentials: "include", redirect: "error" }, parseDate: false,
  }) satisfies Routes;
}

type Result<T> = { data: T; error: null } | { data: null; error: { value: unknown; status?: number } };
export function unwrap<T>(result: Result<T>): T {
  if (!result.error) return result.data;
  const { value: data, status } = result.error;
  if (data && typeof data === "object" && "code" in data && "message" in data && typeof data.message === "string") {
    throw Object.assign(new Error(data.message), { data, status });
  }
  throw Object.assign(data instanceof Error ? data : new Error("API request failed"), { status });
}

// PORTING.md: Postgres documents have id/creationTime and null for absent optional columns. Keep deliberate
// nulls (including a signed-out answer) and ordinary id fields; don't rewrite ISO strings or opaque cursors.
function normalize(value: unknown, name: string) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) normalize(item, name);
    return;
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id === "string") row._id ??= row.id;
  if (typeof row.creationTime === "number") row._creationTime ??= row.creationTime;
  for (const key of Object.keys(row)) {
    if (row[key] !== null) normalize(row[key], name);
    else if (typeof row.creationTime === "number" || key === "slug" ||
      (name === "assignments:staffList" && ["kind", "audience", "cohortRoles", "dueAt"].includes(key)) ||
      (name === "dashboard:accessLog" && key === "assignment")) delete row[key];
  }
}

type Post = { post(body: unknown, options: { fetch?: RequestInit }): Promise<Result<unknown>> };

export async function request<Args, Answer>(endpoint: Endpoint<Args, Answer>, args: NoInfer<Args>, init?: RequestInit): Promise<Answer> {
  const [module, name] = endpoint.split(":");
  const routes = eden() as unknown as Record<string, Record<string, Post>>;
  const answer = unwrap(await routes[module][name].post(args, { fetch: init }));
  normalize(answer, endpoint);
  return answer as Answer;
}
