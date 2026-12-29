// Checks that a build's compiled auth route forwards to gdgoc-api. gdgoc-web-deploy runs this file from each new build
// by this path, and a host's installed copy of the script may be older than the build, so keep the name.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const path = "/api/auth/get-session";
let calls = 0;
let request;
// Install before loading any chunk: even a module-scoped fetch must stay offline.
globalThis.fetch = async (input, init) => {
  calls++;
  request = new Request(input, init);
  return new Response("cutover-probe", { status: 200 });
};

try {
  const origin = process.argv[2];
  assert.equal(process.argv.length, 3);
  const expected = new URL(origin);
  assert.equal(expected.origin, origin);
  assert.equal(expected.protocol, "https:");
  assert(!Object.keys(process.env).some((key) => key.startsWith("NEXT_PUBLIC_")));
  const require = createRequire(import.meta.url);
  const { routeModule } = require(resolve(".next/server/app/api/auth/[...all]/route.js"));
  const response = await routeModule.userland.GET(new Request(`https://probe.invalid${path}`));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "cutover-probe");
  assert.equal(calls, 1);
  assert.equal(request.method, "GET");
  assert.equal(request.url, origin + path);
} catch {
  console.error("Compiled auth route verification failed");
  process.exitCode = 1;
}
