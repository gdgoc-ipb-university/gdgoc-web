import { collector, upstream } from "@/lib/visits-server";

const limit = 16 * 1024;
const empty = (status: number) => new Response(null, { status });

export async function POST(request: Request) {
  const target = collector();
  if (!target) return empty(404);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return empty(415);
  if (Number(request.headers.get("content-length")) > limit) return empty(413);
  const reader = request.body?.getReader();
  if (!reader) return empty(400);
  let body: string;
  try {
    // A chunked request need not declare its length. Bound it before parsing.
    const bytes = new Uint8Array(limit);
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > limit) { void reader.cancel(); return empty(413); }
      bytes.set(value, size);
      size += value.length;
    }
    const event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
    if (!event?.payload || typeof event.payload !== "object") return empty(400);
    // Umami also supports IP and user-agent overrides in a server-generated payload.
    delete event.payload.ip;
    delete event.payload.userAgent;
    body = JSON.stringify(event);
  } catch { return empty(400); }

  target.headers.set("Content-Type", "application/json");
  target.headers.set("User-Agent", request.headers.get("user-agent") ?? "");
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) target.headers.set("x-gdgoc-client-ip", ip);
  try {
    const response = await upstream(target, "/api/g", body);
    await response.body?.cancel();
    return empty(response.status);
  } catch { return empty(502); }
}
