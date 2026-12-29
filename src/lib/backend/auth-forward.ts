import { isIP } from "node:net";
import { CLIENT_IP_HEADER } from "gdgoc-api/packages/shared/src/lib/client-ip";
import { apiOrigin } from "./config";

const FORWARD_KEY_HEADER = "x-gdgoc-forward-key";
// Keep Better Auth's session and CSRF inputs, not routing, transport or caller-supplied proxy headers.
const AUTH_HEADERS = [
  "accept", "accept-language", "authorization", "content-type", "cookie", "origin", "referer", "user-agent",
  "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-user",
];

export async function forwardApiAuth(request: Request) {
  const { pathname, search } = new URL(request.url);
  // Only send credentials to the API's auth mount, never to an arbitrary route or through a redirect.
  if (!/^\/api\/auth(?:\/[\w-]+)+\/?$/.test(pathname)) return new Response(null, { status: 404 });
  const headers = new Headers({ "accept-encoding": "identity" });
  for (const name of AUTH_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  // The API takes our word for the IP when the key matches. Only vouch for Cloudflare's own header.
  const key = process.env.AUTH_FORWARD_KEY?.trim();
  const ip = request.headers.get("cf-connecting-ip");
  if (key && ip && isIP(ip)) {
    headers.set(CLIENT_IP_HEADER, ip);
    headers.set(FORWARD_KEY_HEADER, key);
  }

  // Read primitives, not new Request(request, ...): Next's incoming request may be from another realm (#297).
  const response = await fetch(`${apiOrigin()}${pathname}${search}`, {
    method: request.method, headers, redirect: "manual", cache: "no-store",
    body: request.method === "POST" ? await request.arrayBuffer() : undefined,
  });
  // Fetch can decode the body. Let Next frame it again and preserve each Set-Cookie separately.
  const outgoing = new Headers(response.headers);
  for (const name of [FORWARD_KEY_HEADER, "connection", "transfer-encoding", "content-encoding", "content-length"]) {
    outgoing.delete(name);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: outgoing });
}
