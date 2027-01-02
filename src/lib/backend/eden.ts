import { treaty } from "@elysiajs/eden";
import type { App } from "gdgoc-api/packages/shared/api";
import type { Endpoint } from "./api";
import { apiOrigin } from "./config";

export function eden() {
  return treaty<App>(apiOrigin(), {
    fetch: { credentials: "include", redirect: "error" }, parseDate: false,
  });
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

/** Pages still read a row's `id` as `_id` (`WithId` in api.ts). */
function withIds<T>(value: T): T {
  if (!value || typeof value !== "object") return value;
  const row = value as { id?: unknown; _id?: unknown };
  if (typeof row.id === "string") row._id ??= row.id;
  Object.values(value).forEach(withIds);
  return value;
}

type Post = { post(body: unknown, options: { fetch?: RequestInit }): Promise<Result<unknown>> };

export async function request<Args, Answer>(endpoint: Endpoint<Args, Answer>, args: NoInfer<Args>, init?: RequestInit): Promise<Answer> {
  const [module, name] = endpoint.split(":");
  const routes = eden() as unknown as Record<string, Record<string, Post>>;
  return withIds(unwrap(await routes[module][name].post(args, { fetch: init }))) as Answer;
}
