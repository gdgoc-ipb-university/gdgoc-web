export const elysia = process.env.NEXT_PUBLIC_BACKEND === "elysia";

/** One origin for credentialed POSTs, /live and the server-side auth forward. Never default to the other backend. */
export function apiOrigin() {
  const value = process.env.NEXT_PUBLIC_API_URL;
  if (value && URL.canParse(value)) {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol) && url.origin + "/" === url.href) return url.origin;
  }
  throw new Error("NEXT_PUBLIC_API_URL must be the HTTP(S) origin of gdgoc-api");
}
