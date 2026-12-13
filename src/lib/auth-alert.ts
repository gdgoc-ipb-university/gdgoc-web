import { elysia } from "./backend/config";
import {
  ALERTED_HEADER, alertKey, alertMessage, createThrottle, hostOf, isFailureStatus, pathOf, postAlert, responseError,
  thrownError, visitorIp, type Failure,
} from "./incident-alert";

/** Per server instance. The backend may be what's down, so the site's throttle can't live there (#303). */
const instanceThrottle = createThrottle();

type Deps = { webhookUrl?: string; now?: () => number; post?: (url: string, content: string) => Promise<number>; throttle?: ReturnType<typeof createThrottle> };

/**
 * Posts to the incident channel when the site can't reach the backend, or gets a 5xx or 429 the backend didn't already
 * alert on (no ALERTED_HEADER): a tunnel, proxy or runtime failure. The response, or the
 * error, is passed on unchanged. Only the request's method, URL and IP headers are read (#297, #621).
 */
export async function withAuthAlert(request: Request, call: () => Promise<Response>, deps: Deps = {}) {
  const webhookUrl = (deps.webhookUrl ?? process.env.INCIDENT_WEBHOOK_URL)?.trim();
  if (!webhookUrl) return call();
  const path = pathOf(request.url);
  const ip = visitorIp(request.headers);
  const report = async (failure: Failure) => {
    const at = (deps.now ?? Date.now)();
    const { post: due, suppressed, heldIps } = (deps.throttle ?? instanceThrottle).take(alertKey(path, failure.status), at, ip);
    if (!due) return;
    const content = alertMessage({ source: "the site", host: hostOf(request.url), failure, at, suppressed, ip, heldIps });
    const status = await (deps.post ?? postAlert)(webhookUrl, content);
    console.log(`Incident alert for ${path} ${failure.status}: webhook answered ${status}`);
  };
  let response: Response;
  try {
    response = await call();
  } catch (error) {
    const backend = elysia ? "the API" : "Convex";
    await report({ method: request.method, path, status: 502, error: `couldn't reach ${backend}: ${thrownError(error)}` });
    throw error;
  }
  if (isFailureStatus(response.status) && !response.headers.has(ALERTED_HEADER)) {
    await report({ method: request.method, path, status: response.status, error: await responseError(response) });
  }
  return response;
}
