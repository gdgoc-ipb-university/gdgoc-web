import { ConvexHttpClient } from "convex/browser";
import { api } from "./api";
import { elysia } from "./config";
import { request } from "./eden";

export function teamsRegistered() {
  if (elysia) return request(api.league.teamsRegistered, {}, { credentials: "omit" });
  return new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { logger: false }).query(api.league.teamsRegistered, {});
}
