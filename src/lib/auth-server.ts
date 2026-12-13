import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";
import { forwardApiAuth } from "./backend/auth-forward";
import { elysia } from "./backend/config";
import { withClientIp } from "./client-ip";

const convex = elysia ? null : convexBetterAuthNextJs({
  convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
  convexSiteUrl: process.env.NEXT_PUBLIC_CONVEX_SITE_URL!,
}).handler;

export async function forwardAuth(request: Request) {
  if (!convex) return forwardApiAuth(request);
  const forward = request.method === "POST" ? convex.POST : convex.GET;
  return forward(await withClientIp(request));
}
