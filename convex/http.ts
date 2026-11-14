import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { prefix, read } from "./botApi";
import { withAuthAlerts } from "./incidents";

const http = httpRouter();
// Failing auth responses post to the incident channel (#303), the JWKS fetch Convex makes to itself included.
authComponent.registerRoutes(http, withAuthAlerts(createAuth));
// The chapter bot's read-only API (#259, docs/BOT_API.md).
http.route({ pathPrefix: prefix, method: "GET", handler: read });
export default http;
