import { ConvexHttpClient } from "convex/browser";
import { api } from "./api";

export function teamsRegistered() {
  return new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { logger: false }).query(api.league.teamsRegistered, {});
}
