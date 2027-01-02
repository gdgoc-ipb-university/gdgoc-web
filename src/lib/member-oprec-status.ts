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
    const { open, message } = await request(api.memberOprec.status, {}, { next: { revalidate: oprecRevalidate }, signal: AbortSignal.timeout(5000), credentials: "omit" });
    return { open, message: message || null };
  } catch {
    return closed;
  }
}
