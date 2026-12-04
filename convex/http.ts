import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { prefix, read } from "./botApi";
import { search, searchPath } from "./gogoMemory";
import { prefix as gogoPrefix, sync } from "./gogoSync";
import { withAuthAlerts } from "./incidents";
import { webhook as ngonleninWebhook, webhookPath as ngonleninPath } from "./ngonlenin";

const http = httpRouter();
// Failing auth responses post to the incident channel (#303), the JWKS fetch Convex makes to itself included.
authComponent.registerRoutes(http, withAuthAlerts(createAuth));
// The chapter bot's read-only API (#259, docs/BOT_API.md).
http.route({ pathPrefix: prefix, method: "GET", handler: read });
// Gogo's memory search, with the read key and a JSON body (gdgoc-bot#159, docs/BOT_API.md).
http.route({ path: searchPath, method: "POST", handler: search });
// Gogo's sync API (#401, docs/GOGO.md); the longer prefix wins over the read API's.
http.route({ pathPrefix: gogoPrefix, method: "GET", handler: sync });
http.route({ pathPrefix: gogoPrefix, method: "POST", handler: sync });
// Ngonlenin's payment.paid webhook for Tech League registration payments (#461), signed with NGONLENIN_WEBHOOK_SECRET.
http.route({ path: ngonleninPath, method: "POST", handler: ngonleninWebhook });
export default http;
