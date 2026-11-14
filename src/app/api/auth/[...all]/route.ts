import type { NextRequest } from "next/server";
import { withHostOnlyExpiries } from "@/lib/auth-cookies";
import { withAuthAlert } from "@/lib/auth-alert";
import { handler } from "@/lib/auth-server";
import { withClientIp } from "@/lib/client-ip";

export const GET = async (request: NextRequest) =>
  withHostOnlyExpiries(await withAuthAlert(request, async () => handler.GET(await withClientIp(request))));
export const POST = async (request: NextRequest) =>
  withHostOnlyExpiries(await withAuthAlert(request, async () => handler.POST(await withClientIp(request))));
