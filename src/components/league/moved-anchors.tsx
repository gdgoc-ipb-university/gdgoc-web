"use client";

import { useEffect } from "react";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { movedAnchors } from "@/lib/league-pages";

/**
 * Old links to the landing's sections (#512): `/#jadwal`, `/#biaya` and `/#faq` open the page that section moved to.
 * A fragment never reaches the server, so the home does this in the browser, replacing itself in the history.
 */
export function MovedAnchors() {
  useEffect(() => {
    const to = movedAnchors[window.location.hash];
    if (to) window.location.replace(leagueHref(to));
  }, []);
  return null;
}
