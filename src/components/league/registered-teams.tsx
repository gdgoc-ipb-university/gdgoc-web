"use client";

import { useEffect, useState } from "react";
import { api } from "../../../convex/_generated/api";

/** How long a read of the count is reused, so moving between the league's pages does not ask again. */
const fresh = 5 * 60_000;
let known: { at: number; count: Promise<number> } | null = null;

/** Forgets the remembered count, for tests. */
export const forgetCount = () => { known = null; };

/**
 * The count over HTTP, once: no live connection, and the Convex client is fetched with it, after the page is ready. A
 * read that failed is forgotten, so the next page asks again.
 */
function readCount() {
  if (known && Date.now() - known.at < fresh) return known.count;
  const count = import("convex/browser").then(({ ConvexHttpClient }) => new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { logger: false }).query(api.league.teamsRegistered, {}));
  known = { at: Date.now(), count };
  count.catch(() => { if (known?.count === count) known = null; });
  return count;
}

/**
 * How many teams have registered (#854), the total of every category, in the hero above the main button. It says
 * nothing until the number is known and says nothing at 0, so a slow or failed read, or the days before the first team
 * pays, leave no empty claim; the line's height is kept either way, so the button does not move when it appears.
 */
export function RegisteredTeams() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let current = true;
    readCount().then((total) => { if (current) setCount(total); }, () => {});
    return () => { current = false; };
  }, []);
  return <div className="league-hero-registered">{count ? <p><strong>{count.toLocaleString("id-ID")}</strong> tim sudah terdaftar</p> : null}</div>;
}
