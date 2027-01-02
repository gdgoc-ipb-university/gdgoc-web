import { withHostOnlyExpiries } from "@/lib/auth-cookies";
import { withAuthAlert } from "@/lib/auth-alert";
import { forwardApiAuth } from "@/lib/backend/auth-forward";

export const GET = async (request: Request) =>
  withHostOnlyExpiries(await withAuthAlert(request, () => forwardApiAuth(request)));
export const POST = GET;
