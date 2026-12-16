import { collector, upstream } from "@/lib/visits-server";

let cached: { origin: string; expires: number; script: Promise<string> } | undefined;

// Let a static page check runtime availability without fetching or executing a script.
export function HEAD() {
  return new Response(null, { status: collector() ? 204 : 404, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const target = collector();
  if (!target) return new Response(null, { status: 404 });
  try {
    if (!cached || cached.origin !== target.origin || cached.expires <= Date.now()) {
      const script = upstream(target, "/g.js").then((res) => {
        if (res.status !== 200 || !res.headers.get("content-type")?.includes("javascript")) throw Error("Script unavailable");
        return res.text();
      });
      cached = { origin: target.origin, expires: Date.now() + 3600_000, script };
    }
    return new Response(await cached.script, { headers: {
      "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600",
    } });
  } catch {
    cached = undefined;
    return new Response(null, { status: 502 });
  }
}
