import { elysia } from "./backend/config";
import { api } from "./backend/api";
import { request } from "./backend/eden";

/**
 * The member oprec (#464) for server-rendered public pages: `/bergabung`, `/twibbon`, the landing's hero and the join
 * footer. Next caches the public read for `oprecRevalidate` seconds, so the pages stay
 * static and pick up an owner's change within a minute; their route revalidates at least that often. When the API can't
 * be reached, as in a build with placeholder URLs, the pages show the oprec closed, which is also the server's default.
 * Onboarding reads `memberOprec.status` live instead, and the server gate decides either way.
 */
export type PublicOprec = { open: boolean; message: string | null };

export const oprecRevalidate = 60;
const closed: PublicOprec = { open: false, message: null };

export async function memberOprecStatus(): Promise<PublicOprec> {
  try {
    const init = { next: { revalidate: oprecRevalidate }, signal: AbortSignal.timeout(5000) };
    if (elysia) {
      const value = await request(api.memberOprec.status, {}, { ...init, credentials: "omit" });
      return typeof value?.open === "boolean" ? { open: value.open, message: value.message || null } : closed;
    }
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) return closed;
    const response = await fetch(`${url}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "memberOprec:status", args: {}, format: "json" }),
      ...init,
    });
    if (!response.ok) return closed;
    const body = await response.json() as { status?: string; value?: { open?: unknown; message?: unknown } };
    if (body.status !== "success" || typeof body.value?.open !== "boolean") return closed;
    return { open: body.value.open, message: typeof body.value.message === "string" && body.value.message ? body.value.message : null };
  } catch {
    return closed;
  }
}
