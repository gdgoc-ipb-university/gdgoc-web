// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";

const script = join(__dirname, "prepare-cutover.sh");
const read = (path: string) => readFileSync(path, "utf8").trim();
const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

// Bake the destination into a route, including both plausible origins even when the wrong one wins.
const pnpm = `#!/bin/bash
set -e
echo "$*" >> "$HOME/calls"
if flock -n "$HOME/.local/state/gdgoc-web/deploy.lock" true; then exit 10; fi
[[ -z "$PRIVATE$NEXT_PUBLIC_EXTRA$GIT_DIR" && ! -e .env && ! -L .env.local ]]
if [[ $1 == install ]]; then
  [[ ! -e .next && ! -e node_modules ]]
  mkdir node_modules
  exit 0
fi
[[ $* == 'exec next build' && -d node_modules ]]
[[ $NODE_OPTIONS == --max-old-space-size=2560 && $NEXT_TELEMETRY_DISABLED == 1 ]]
env | grep '^NEXT_PUBLIC_' > public-settings
origin=$NEXT_PUBLIC_CONVEX_SITE_URL
if [[ $NEXT_PUBLIC_BACKEND == elysia ]]; then
  origin=$NEXT_PUBLIC_API_URL
  case $(cat scenario) in
    fail) exit 11 ;;
    wrong) origin=$NEXT_PUBLIC_CONVEX_SITE_URL ;;
    moved) git --git-dir="$HOME/gdgoc-web-staging/repo.git" update-ref -d refs/remotes/origin/main ;;
    race)
      root="$HOME/gdgoc-web-staging"
      tip=$(git --git-dir="$root/repo.git" rev-parse refs/remotes/origin/main)
      mkdir "$root/cutover-$tip"
      echo keep > "$root/cutover-$tip/existing"
      ;;
  esac
fi
route='.next/server/app/api/auth/[...all]'
mkdir -p "$route"
if [[ $NEXT_PUBLIC_BACKEND != elysia || $(cat scenario) != incomplete ]]; then echo built > .next/BUILD_ID; fi
cat > "$route/route.js" <<EOF
if (Object.keys(process.env).some(key => key.startsWith('NEXT_PUBLIC_'))) throw Error('runtime override');
exports.origins = ['$NEXT_PUBLIC_API_URL', '$NEXT_PUBLIC_CONVEX_SITE_URL'];
exports.routeModule = { userland: { GET: request => fetch('$origin' + new URL(request.url).pathname) } };
EOF
`;

function host(target = "staging", scenario = "ok", tracked = "scenario") {
  const home = mkdtempSync(join(tmpdir(), "gdgoc-cutover-"));
  homes.push(home);
  const staging = target === "staging";
  const root = join(home, staging ? "gdgoc-web-staging" : "gdgoc-web-prod");
  const config = join(home, ".config/gdgoc-web/deploy.env");
  const web = join(home, "credentials/gdgoc-web/web.env");
  const lock = join(home, ".local/state/gdgoc-web/deploy.lock");
  const bin = join(home, ".nvm/versions/node/v24.20.0/bin");
  for (const file of [config, web, lock]) mkdirSync(dirname(file), { recursive: true });
  mkdirSync(bin, { recursive: true });
  symlinkSync(process.execPath, join(bin, "node"));
  mkdirSync(join(root, "builds/live"), { recursive: true });
  symlinkSync("builds/live", join(root, "current"));
  writeFileSync(join(bin, "pnpm"), pnpm, { mode: 0o755 });
  if (staging) writeFileSync(config, readFileSync(join(__dirname, "staging/deploy.env")));
  const domain = staging ? "gdgocipb.space" : "gdgocipb.com";
  const api = `NEXT_PUBLIC_API_URL=https://api.${domain}`;
  const settings = [
    `NEXT_PUBLIC_SITE_URL=https://www.${domain}`, `NEXT_PUBLIC_LEAGUE_URL=https://league.${domain}`,
    `NEXT_PUBLIC_CONVEX_URL=https://${staging ? "proficient-bandicoot-256.convex.cloud" : "convex.gdgocipb.com"}`,
    `NEXT_PUBLIC_CONVEX_SITE_URL=https://${staging ? "proficient-bandicoot-256.convex.site" : "convex-site.gdgocipb.com"}`,
  ];
  const contents = [...settings, ...(staging ? [api] : []), "PRIVATE=$(touch $HOME/sourced)", ""].join("\n");
  writeFileSync(web, contents);

  const env: NodeJS.ProcessEnv = { HOME: home, PATH: `${bin}:/usr/bin:/bin`, NODE_ENV: "test" };
  const git = (args: string[], input = "") => execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", ...args], {
    cwd: join(root, "repo.git"), env, input, encoding: "utf8",
  }).trim();
  mkdirSync(join(root, "repo.git"));
  git(["init", "--bare", "-q"]);
  const blob = git(["hash-object", "-w", "--stdin"], scenario);
  const tree = git(["mktree"], `100644 blob ${blob}\t${tracked}\n`);
  const stale = git(["commit-tree", tree, "-m", "old"]);
  const sha = git(["commit-tree", tree, "-p", stale, "-m", "tip"]);
  git(["update-ref", `refs/remotes/origin/${staging ? "main" : "release"}`, sha]);
  const pair = join(root, `cutover-${sha}`);
  const calls = join(home, "calls");
  function run(commit = sha, extra = {}, locked = false) {
    const args = ["bash", script, target, commit];
    const result = spawnSync(locked ? "flock" : "bash", locked ? [lock, ...args] : args.slice(1), {
      cwd: home, timeout: 4000, encoding: "utf8",
      env: { ...env, PRIVATE: "inherited", NEXT_PUBLIC_EXTRA: "bad", NEXT_PUBLIC_API_URL: "bad", GIT_DIR: "/nonexistent", NODE_OPTIONS: "--bad", ...extra },
    });
    expect(result.error).toBeUndefined();
    expect(existsSync(join(home, "sourced"))).toBe(false);
    expect(readlinkSync(join(root, "current"))).toBe("builds/live");
    expect(readdirSync(join(root, "builds"))).toEqual(["live"]);
    expect(readdirSync(join(root, "builds/live"))).toEqual([]);
    return result.status;
  }
  return { root, pair, calls, sha, stale, run, settings, api, web, contents, config };
}

it.each(["staging", "production"])("prepares only the two isolated %s artifacts", (target) => {
  const { run, pair, calls, sha, settings, api } = host(target);
  expect(run()).toBe(0);
  const steps = ["install --offline --frozen-lockfile --package-import-method=copy", "exec next build"];
  expect(read(calls).split("\n")).toEqual([...steps, ...steps]);
  expect(readdirSync(pair).sort()).toEqual([`${sha}-convex`, `${sha}-elysia`]);
  for (const backend of ["convex", "elysia"]) {
    const dir = join(pair, `${sha}-${backend}`);
    expect(read(join(dir, ".deploy-commit"))).toBe(sha);
    expect(read(join(dir, ".backend"))).toBe(backend);
    expect(read(join(dir, ".next/BUILD_ID"))).toBe("built");
    expect(readdirSync(dir)).not.toContain(".deploy-ok");
    const expected = [...settings, `NEXT_PUBLIC_BACKEND=${backend}`, ...(backend === "elysia" ? [api] : [])];
    expect(read(join(dir, "public-settings")).split("\n").sort()).toEqual(expected.sort());
  }
});

it("refuses contention, overrides, stale or abbreviated tips and unsafe host settings before install", () => {
  const { run, sha, stale, calls, web, contents, config, settings } = host();
  expect(run(sha, {}, true)).not.toBe(0);
  expect(run(stale)).not.toBe(0);
  expect(run(sha.slice(0, 12))).not.toBe(0);
  for (const key of ["XDG_CONFIG_HOME", "XDG_STATE_HOME", "GDGOC_WEB_BRANCH"]) expect(run(sha, { [key]: "other" })).not.toBe(0);
  for (const invalid of [
    contents + settings[0], contents.replace(settings[1], ""), contents.replace("www.", "wrong."),
    contents.replace("api.", "wrong."), contents + "NEXT_PUBLIC_BACKEND=convex", contents + "NEXT_PUBLIC_OTHER=x",
  ]) {
    writeFileSync(web, invalid + "\n");
    expect(run()).not.toBe(0);
  }
  writeFileSync(web, contents);
  writeFileSync(config, read(config) + "\nGDGOC_WEB_BRANCH=release\n");
  expect(run()).not.toBe(0);
  expect(existsSync(calls)).toBe(false);
});

it("requires production defaults, not an installed deploy.env", () => {
  const { run, config, calls } = host("production");
  writeFileSync(config, "");
  expect(run()).not.toBe(0);
  expect(existsSync(calls)).toBe(false);
});

it.each([".env.production.local", ".deploy-ok"])("rejects archived %s before install", (file) => {
  const { run, calls } = host("staging", "ok", file);
  expect(run()).not.toBe(0);
  expect(existsSync(calls)).toBe(false);
});

it.each(["fail", "wrong", "incomplete", "moved"])("publishes neither artifact after second build: %s", (scenario) => {
  const { run, calls, root } = host("staging", scenario);
  expect(run()).not.toBe(0);
  expect(read(calls).split("\n").filter(line => line === "exec next build")).toHaveLength(2);
  expect(readdirSync(root).sort()).toEqual(["builds", "current", "repo.git"]);
});

it.each(["existing", "race"])("never replaces or nests under a destination: %s", (scenario) => {
  const { run, pair } = host("staging", scenario);
  if (scenario === "existing") {
    mkdirSync(pair);
    writeFileSync(join(pair, "existing"), "keep");
  }
  expect(run()).not.toBe(0);
  expect(readdirSync(pair)).toEqual(["existing"]);
  expect(read(join(pair, "existing"))).toBe("keep");
});
