import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const read = (path) => readFileSync(path, "utf8");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const [, , target, destination] = process.argv;
assert(["staging", "production"].includes(target) && destination);
assert.equal(process.versions.node.split(".")[0], "24");
assert.equal(git("status", "--porcelain"), "", "Need a clean checkout");
const revision = git("rev-parse", "HEAD");
const out = resolve(destination);
process.umask(0o077);
mkdirSync(out);
const work = mkdtempSync(`${out}/private-`);
const cycle = randomBytes(32).toString("hex");

// Inspect actual CLI output (including transitive chunks and component entry points),
// not a list of import spellings. A new builder, route or runtime must not escape.
async function inventory(modules, schema, dir, mode, component = false) {
  const names = [], publicActions = [], ticks = [];
  let crons;
  mkdirSync(dir);
  writeFileSync(`${dir}/package.json`, '{"type":"module"}');
  for (const { path, source, environment } of modules) {
    assert.equal(environment, "isolate");
    if (component) {
      assert.notEqual(path, "crons.js");
      // Check call sites, not SDK method definitions. The overlay also blocks
      // scheduling and issuance at runtime, including calls through aliases.
      if (mode === "live") assert(!/\bctx\.scheduler\b|\.(?:runAfter|runAt|generateUploadUrl)\s*\(/.test(source), path);
    }
    assert(resolve(dir, path).startsWith(`${dir}/`) && path.endsWith(".js"));
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, source, { flag: "wx" });
  }
  const check = (name, fn) => {
    // Chunk hashes and private export aliases change with the code. Check them
    // too, but compare only stable entry points between modes.
    if (component) assert(fn.isMutation && !fn.isAction && !fn.isHttp, name);
    if (!name.startsWith("_deps/")) {
      names.push(name);
      if (fn.isAction && fn.isPublic) publicActions.push(name);
      if (fn.isInternal && /:scheduled[A-Z]/.test(name)) ticks.push(name.replace(".js:", ":"));
    }
    assert.equal(fn.cutoverBarrier, mode === "live" ? undefined : mode, name);
  };
  for (const { path } of modules) {
    const exports = await import(pathToFileURL(`${dir}/${path}`).href);
    for (const [name, fn] of Object.entries(exports)) {
      if (fn?.isMutation === true || fn?.isAction === true || fn?.isHttp === true || typeof fn?.invokeMutation === "function" ||
          typeof fn?.invokeAction === "function" || typeof fn?.invokeHttpAction === "function") check(`${path}:${name}`, fn);
    }
    if (path === "http.js") for (const [route, method, fn] of exports.default.getRoutes()) check(`${method} ${route}`, fn);
    if (path === "crons.js") crons = Object.values(exports.default.crons).map(({ name }) => name).sort();
  }
  if (!component) {
    assert.equal(ticks.length, 8);
    assert.deepEqual(crons, mode === "holding" || mode === "live" ? ticks.sort() : []);
  }
  // The validation-error release path assumes no direct external writes here.
  if (!component) assert.deepEqual(publicActions.sort(), ["photos.js:set", ...["Documents", "Uploads", "Withdrawals"]
    .flatMap((file) => ["request", "confirm", "download"].map((fn) => `league${file}.js:${fn}`))].sort());
  // Compare the definitions Convex evaluates, including validators and indexes.
  writeFileSync(`${dir}/schema.js`, schema.source, { flag: "wx" });
  const definition = await import(pathToFileURL(`${dir}/schema.js`).href);
  return [names.sort(), sha(definition.default.export())];
}

try {
  git("archive", "--output", `${work}/source.tar`, revision);
  process.chdir(work);
  execFileSync("tar", ["xf", "source.tar"]);
  execFileSync("pnpm", ["install", "--offline", "--frozen-lockfile"], { stdio: "ignore" });
  const sdk = "node_modules/convex/dist/esm/server/impl";
  const file = `${sdk}/registration_impl.js`;
  assert.equal(sha(read(file)), "ceec49477c48d7f16e28c2939a47dd08ec34cb9ec144a52c50c4c029ff671f7c");
  // Module inspection evaluates top-level code. Expose no operator environment.
  process.env = { PATH: process.env.PATH, HOME: work, SITE_URL: "http://127.0.0.1:1", CONVEX_SITE_URL: "http://127.0.0.1:1" };
  let baseline;
  const modes = ["live", "holding", "preparing", "frozen"];
  for (const mode of modes) {
    writeFileSync("convex/cutoverBuild.ts", `export const build = ${JSON.stringify({ target, revision, cycle, mode })} as const;`);
    if (mode === "preparing") {
      // Stop new ticks, not one-offs already accepted by cron handlers.
      writeFileSync("convex/crons.ts", 'import { cronJobs } from "convex/server"; export default cronJobs();');
    }
    // Never open pnpm's store-backed inode for writing. Move the private link first.
    if (mode === "holding") renameSync(file, `${sdk}/original.js`);
    if (mode !== "live") writeFileSync(file, `
      import * as sdk from "./original.js";
      import { ConvexError } from "../../values/index.js";
      export * from "./original.js";
      ${read("deploy/evergarden/barrier.mjs")}
      export const { mutationGeneric, actionGeneric, internalMutationGeneric, internalActionGeneric, httpActionGeneric }
        = barrier(sdk, ConvexError, "${mode}", "${cycle}");`);
    const key = randomBytes(32).toString("hex");
    execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "deploy", "--push-all-modules", "--write-push-request", "private",
      "--typecheck", "disable", "--codegen", "disable"], { stdio: "ignore", env: {
      HOME: work, PATH: process.env.PATH, CONVEX_SELF_HOSTED_URL: "http://127.0.0.1:1", CONVEX_SELF_HOSTED_ADMIN_KEY: key,
    } });
    const request = JSON.parse(read("private.json"));
    rmSync("private.json");
    assert(request.adminKey === key && request.forCodegen === false);
    delete request.adminKey;
    const json = JSON.stringify(request);
    assert(!json.includes(key) && json.includes(cycle) && json.includes(revision));
    const { appDefinition: app, componentDefinitions: components } = request;
    const [auth] = components;
    assert(app.udfServerVersion === "1.46.0" && !app.unchangedModuleHashes.length && components.length === 1);
    assert(app.schema && auth.schema && auth.udfServerVersion === app.udfServerVersion);
    assert(app.changedModules.some((m) => m.path === "cutover.js"));
    const [writes, schema] = await inventory(app.changedModules, app.schema, `${work}/${mode}-app`, mode);
    const [adapter, authSchema] = await inventory(auth.functions, auth.schema, `${work}/${mode}-auth`, mode, true);
    for (const name of ["viewAs.js:stop", "GET /api/auth/*", "POST /api/auth/*", "assignments.js:generateUploadUrl",
      "photos.js:uploadUrl", "ngonlenin.js:scheduledPoll", "cutover.js:enter", "cutover.js:leave", "cutover.js:grant"]) assert(writes.includes(name), name);
    for (const op of ["create", "updateOne", "updateMany", "deleteOne", "deleteMany"]) assert(adapter.includes(`adapter.js:${op}`));
    const identity = [writes, adapter, schema, authSchema, auth.definitionPath, app.dependencies];
    baseline ??= identity;
    assert.deepEqual(identity, baseline);
    writeFileSync(`${work}/${mode}.json`, json, { flag: "wx" });
    console.log(target, revision, cycle, mode, sha(json), writes.length, adapter.length);
  }
  for (const mode of modes) renameSync(`${work}/${mode}.json`, `${out}/${mode}.json`);
} finally {
  process.chdir(out);
  rmSync(work, { recursive: true, force: true });
}
