// Imported only by route handlers. The two public IDs are compiled in; credentials never are.
export function collector() {
  const origin = process.env.ANALYTICS_ORIGIN;
  if (!origin || !process.env.NEXT_PUBLIC_ANALYTICS_WWW_ID || !process.env.NEXT_PUBLIC_ANALYTICS_LEAGUE_ID) return null;
  const id = process.env.ANALYTICS_ACCESS_CLIENT_ID;
  const secret = process.env.ANALYTICS_ACCESS_CLIENT_SECRET;
  const headers = new Headers();
  if (id && secret) {
    headers.set("CF-Access-Client-Id", id);
    headers.set("CF-Access-Client-Secret", secret);
  }
  return { origin, headers };
}

export function upstream(target: NonNullable<ReturnType<typeof collector>>, path: string, body?: string) {
  return fetch(new URL(path, target.origin), {
    method: body ? "POST" : "GET", headers: target.headers, body,
    cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(3000),
  });
}
