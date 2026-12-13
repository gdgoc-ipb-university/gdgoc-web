import { withHostOnlyExpiries } from "@/lib/auth-cookies";
import { withAuthAlert } from "@/lib/auth-alert";
import { forwardAuth } from "@/lib/auth-server";

export const GET = async (request: Request) =>
  withHostOnlyExpiries(await withAuthAlert(request, () => forwardAuth(request)));
export const POST = GET;
