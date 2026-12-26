// @vitest-environment node
/**
 * deploy.sh deploys production from release on Mitya, and staging from main on Tsukuru with the settings in
 * staging/deploy.env, installed there as ~/.config/gdgoc-web/deploy.env (#465). `config` prints what a host would
 * deploy without deploying, so these tests run it against a temporary home.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { hostname, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const dir = __dirname;
const script = join(dir, "deploy.sh");
const homes: string[] = [];

/** A home with nothing in it but the given files, paths relative to it. */
function home(files: Record<string, string> = {}): string {
  const path = mkdtempSync(join(tmpdir(), "gdgoc-deploy-"));
  homes.push(path);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(path, name, ".."), { recursive: true });
    writeFileSync(join(path, name), content);
  }
  return path;
}

/** A clean environment: none of the runner's GDGOC_WEB_*, XDG_* or CONVEX_* variables reach the script. */
function clean(homePath: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH, HOME: homePath, NODE_ENV: "test", ...extra };
}

/** `deploy.sh config` in a clean environment, as a map of its lines. */
function config(homePath: string, env: Record<string, string> = {}): Record<string, string> {
  const out = execFileSync("bash", [script, "config"], { env: clean(homePath, env), encoding: "utf8" });
  return Object.fromEntries(out.trimEnd().split("\n").map((line) => {
    const [, key, value] = line.match(/^(\S+):\s+(.*)$/)!;
    return [key, value];
  }));
}

/** The port in `config`'s service line. */
const port = (c: Record<string, string>) => c.service.match(/:(\d+)$/)![1];

const hostEnv = [
  "# a host that follows main",
  "GDGOC_WEB_BRANCH=main",
  "GDGOC_WEB_ENVIRONMENT=Staging",
  'GDGOC_WEB_HOST_LABEL="Tsukuru"',
  "GDGOC_WEB_SITE_HOST=www.gdgocipb.space",
  "GDGOC_WEB_LEAGUE_HOST=league.gdgocipb.space",
  "GDGOC_WEB_ROOT=~/gdgoc-web-staging",
  "GDGOC_WEB_PORT=3104",
  "GDGOC_WEB_CONVEX_PUSH=cloud-dev",
  "GDGOC_WEB_CONVEX_ENV=$HOME/credentials/convex/gdgoc-web-staging.env",
  "GDGOC_WEB_UNITS=deploy/evergarden/staging",
  "",
].join("\n");

afterEach(() => {
  for (const path of homes.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe("deploy.sh", () => {
  it("parses", () => {
    expect(spawnSync("bash", ["-n", script]).status).toBe(0);
  });

  it("deploys production from release with no config file, as on Mitya", () => {
    const h = home({ "credentials/convex/gdgoc-web-prod.env": "CONVEX_SELF_HOSTED_URL=https://convex.gdgocipb.com\nCONVEX_SELF_HOSTED_ADMIN_KEY=secret-admin\n" });
    const c = config(h);
    expect(c.config).toContain("(none: production defaults)");
    expect(c.branch).toBe("release");
    expect(c.environment).toBe(`Production, as ${userInfo().username} on ${hostname()}`);
    expect(c.root).toBe(join(h, "gdgoc-web-prod"));
    expect(c.service).toBe("gdgoc-web.service on 127.0.0.1:3320");
    expect(c.checks).toBe("www.gdgocipb.com/ www.gdgocipb.com/api/auth/get-session league.gdgocipb.com/");
    expect(c.convex).toBe(`self-hosted https://convex.gdgocipb.com, admin key set, from ${join(h, "credentials/convex/gdgoc-web-prod.env")}`);
    expect(c.units).toBe("deploy/evergarden");
    expect(Object.values(c).join("\n")).not.toContain("secret-admin");
  });

  it("serves production from the root and port the script defaults to", () => {
    const unit = readFileSync(join(dir, "gdgoc-web.service"), "utf8");
    const c = config(home());
    expect(unit).toMatch(/^WorkingDirectory=%h\/gdgoc-web-prod\/current$/m);
    expect(unit.match(/--port (\d+)$/m)?.[1]).toBe(port(c));
  });

  it("takes every setting from a host's deploy.env, and names the development deployment without its key", () => {
    const h = home({
      ".config/gdgoc-web/deploy.env": hostEnv,
      "credentials/convex/gdgoc-web-staging.env": "CONVEX_DEPLOY_KEY='dev:proficient-bandicoot-256|not-a-real-secret'\n",
    });
    const c = config(h);
    expect(c.branch).toBe("main");
    expect(c.environment).toBe(`Staging, as ${userInfo().username} on Tsukuru`);
    expect(c.root).toBe(join(h, "gdgoc-web-staging"));
    expect(c.service).toBe("gdgoc-web.service on 127.0.0.1:3104");
    expect(c.checks).toBe("www.gdgocipb.space/ www.gdgocipb.space/api/auth/get-session league.gdgocipb.space/");
    expect(c.convex).toBe(`cloud-dev proficient-bandicoot-256, from ${join(h, "credentials/convex/gdgoc-web-staging.env")}`);
    expect(c.units).toBe("deploy/evergarden/staging");
    expect(Object.values(c).join("\n")).not.toContain("not-a-real-secret");
  });

  it("takes only a development deploy key for cloud-dev", () => {
    const h = home({
      ".config/gdgoc-web/deploy.env": hostEnv,
      "credentials/convex/gdgoc-web-staging.env": "CONVEX_DEPLOY_KEY=prod:adamant-lobster-969|not-a-real-secret\n",
    });
    expect(config(h).convex).toMatch(/^cloud-dev, no development deploy key, from /);
  });

  it("lets the environment override the file, as a trial beside production does", () => {
    const h = home({ ".config/gdgoc-web/deploy.env": hostEnv });
    expect(config(h, { GDGOC_WEB_PORT: "3999", GDGOC_WEB_BRANCH: "trial" })).toMatchObject({
      branch: "trial",
      service: "gdgoc-web.service on 127.0.0.1:3999",
    });
  });

  it("deploys staging from main with staging/deploy.env as committed, as on Tsukuru", () => {
    const h = home({
      ".config/gdgoc-web/deploy.env": readFileSync(join(dir, "staging/deploy.env"), "utf8"),
      "credentials/convex/gdgoc-web-staging.env": "CONVEX_DEPLOY_KEY=dev:proficient-bandicoot-256|not-a-real-secret\n",
    });
    const c = config(h);
    expect(c).toMatchObject({
      branch: "main",
      environment: `Staging, as ${userInfo().username} on Tsukuru`,
      root: join(h, "gdgoc-web-staging"),
      service: "gdgoc-web.service on 127.0.0.1:3104",
      checks: "www.gdgocipb.space/ www.gdgocipb.space/api/auth/get-session league.gdgocipb.space/",
      convex: `cloud-dev proficient-bandicoot-256, from ${join(h, "credentials/convex/gdgoc-web-staging.env")}`,
      units: "deploy/evergarden/staging",
    });

    const unit = readFileSync(join(dir, "staging/gdgoc-web.service"), "utf8");
    expect(unit).toMatch(/^WorkingDirectory=%h\/gdgoc-web-staging\/current$/m);
    expect(unit.match(/--port (\d+)$/m)?.[1]).toBe(port(c));
  });

  it("installs the same unit names on both hosts, so commands and log lines read the same", () => {
    const units = (path: string) => readdirSync(path).filter((name) => /\.(service|timer)$/.test(name)).sort();
    expect(units(join(dir, "staging"))).toEqual(units(dir));
  });

  it("builds for Elysia by default, against the API beside the site", () => {
    expect(config(home()).backend).toBe("elysia, API https://api.gdgocipb.com, never pushes Convex functions");
    expect(config(home({ ".config/gdgoc-web/deploy.env": hostEnv })).backend)
      .toBe("elysia, API https://api.gdgocipb.space, never pushes Convex functions");
    expect(config(home(), { GDGOC_WEB_BACKEND: "convex" }).backend).toBe("convex");
  });

  it("builds on this host unless another is named, and only Elysia builds elsewhere", () => {
    expect(config(home()).builds).toBe("local");
    expect(config(home(), { GDGOC_WEB_BUILD_HOST: "arisu@builder" }).builds).toBe("arisu@builder");
    const result = spawnSync("bash", [script, "config"], {
      env: clean(home(), { GDGOC_WEB_BUILD_HOST: "arisu@builder", GDGOC_WEB_BACKEND: "convex" }),
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("GDGOC_WEB_BUILD_HOST makes Elysia builds only");
  });

  it("refuses an unknown backend before doing anything", () => {
    const result = spawnSync("bash", [script, "status"], {
      env: clean(home(), { GDGOC_WEB_BACKEND: "postgres" }),
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('GDGOC_WEB_BACKEND is elysia or convex, not "postgres"');
  });

  it("refuses an unknown way to push the functions before doing anything", () => {
    const result = spawnSync("bash", [script, "status"], {
      env: clean(home(), { GDGOC_WEB_CONVEX_PUSH: "cloud" }),
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('GDGOC_WEB_CONVEX_PUSH is self-hosted or cloud-dev, not "cloud"');
  });
});

/**
 * A production host after the switch to Elysia, with stand-ins for pnpm, systemd and curl. The fake build
 * records its environment and compiles an auth route that forwards to the API, or to Convex's site when
 * `wrong-route` exists, so the real verify-cutover.mjs probes it.
 */
const pnpm = `#!/bin/bash
set -e
echo "pnpm $*" >> "$HOME/calls"
if [[ $1 == install ]]; then mkdir -p node_modules; exit 0; fi
[[ $* == 'exec next build' ]]
env | grep -vE '^(PWD|OLDPWD|SHLVL|_)=' | sort > "$HOME/build-env"
if [[ -e .env.production.local ]]; then echo linked >> "$HOME/build-env"; fi
origin=$NEXT_PUBLIC_API_URL
if [[ -e $HOME/wrong-route ]]; then origin=$NEXT_PUBLIC_CONVEX_SITE_URL; fi
route='.next/server/app/api/auth/[...all]'
mkdir -p "$route"
echo built > .next/BUILD_ID
echo "exports.routeModule = { userland: { GET: request => fetch('$origin' + new URL(request.url).pathname) } };" > "$route/route.js"
`;
const stubs: Record<string, string> = {
  pnpm,
  "systemd-run": '#!/bin/bash\nwhile [[ $1 == -* ]]; do [[ $1 == -p ]] && shift; shift; done\nexec "$@"\n',
  systemctl: '#!/bin/bash\necho "systemctl $*" >> "$HOME/calls"\n',
  curl: "#!/bin/bash\nexit 0\n",
  // The build host: ships a build whose auth route forwards to the API, or cuts the connection midway.
  ssh: `#!/bin/bash
echo "ssh \${*: -2}" >> "$HOME/calls"
dir=$(mktemp -d); route='.next/server/app/api/auth/[...all]'
mkdir -p "$dir/$route"; echo shipped > "$dir/.next/BUILD_ID"
echo "exports.routeModule = { userland: { GET: request => fetch('https://api.gdgocipb.com' + new URL(request.url).pathname) } };" > "$dir/$route/route.js"
if [[ -e $HOME/ssh-down ]]; then tar -C "$dir" -czf - .next | head -c 100; exit 255; fi
tar -C "$dir" -czf - .next
`,
  sleep: "#!/bin/bash\nexit 0\n",
};
const publicSettings = [
  "NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.com",
  "NEXT_PUBLIC_LEAGUE_URL=https://league.gdgocipb.com",
  "NEXT_PUBLIC_CONVEX_URL=https://convex.gdgocipb.com",
  "NEXT_PUBLIC_CONVEX_SITE_URL=https://convex-site.gdgocipb.com",
];
const pair = "1".repeat(40);
const lone = `${"f".repeat(40)}-elysia`;

function productionHost() {
  const h = home({
    "credentials/gdgoc-web/web.env": [...publicSettings, "PRIVATE_KEY=not-a-real-secret", ""].join("\n"),
    ".local/state/gdgoc-web/functions": "frozen\n",
  });
  const bin = join(h, "bin");
  mkdirSync(bin);
  for (const [name, content] of Object.entries(stubs)) writeFileSync(join(bin, name), content, { mode: 0o755 });
  symlinkSync(process.execPath, join(bin, "node"));
  const env = clean(h, { PATH: `${bin}:${process.env.PATH}`, PRIVATE_KEY: "inherited" });
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", ...args], { cwd, env, encoding: "utf8" }).trim();

  const upstream = join(h, "upstream");
  mkdirSync(join(upstream, "deploy/evergarden"), { recursive: true });
  writeFileSync(join(upstream, "deploy/evergarden/verify-cutover.mjs"), readFileSync(join(dir, "verify-cutover.mjs")));
  git(upstream, "init", "-q", "-b", "release");
  git(upstream, "add", ".");
  git(upstream, "commit", "-q", "-m", "release");
  const tip = git(upstream, "rev-parse", "HEAD");
  const root = join(h, "gdgoc-web-prod");
  mkdirSync(join(root, "builds"), { recursive: true });
  git(h, "init", "-q", "--bare", join(root, "repo.git"));
  git(join(root, "repo.git"), "remote", "add", "origin", upstream);

  const builds = join(root, "builds");
  /** A finished build for `backend` whose .deploy-commit was written `age` seconds ago. */
  function build(name: string, backend: string | null, age: number) {
    mkdirSync(join(builds, name, ".next"), { recursive: true });
    writeFileSync(join(builds, name, ".deploy-commit"), `${"0".repeat(40)}\n`);
    if (backend) writeFileSync(join(builds, name, ".backend"), `${backend}\n`);
    writeFileSync(join(builds, name, ".deploy-ok"), "");
    const time = Date.now() / 1000 - age;
    utimesSync(join(builds, name, ".deploy-commit"), time, time);
  }
  function live(name: string) {
    symlinkSync(`builds/${name}`, join(root, "current"));
  }
  function run(args: string[], extra: Record<string, string> = {}) {
    return spawnSync("bash", [script, ...args], { env: { ...env, ...extra }, encoding: "utf8", timeout: 20_000 });
  }
  const read = (path: string) => readFileSync(join(h, path), "utf8");
  const kept = () => readdirSync(builds).sort();
  const current = () => readlinkSync(join(root, "current"));
  return { h, env, root, tip, build, live, run, read, kept, current };
}

describe("deploy.sh after the switch to Elysia", () => {
  it.each(["default", "override", "partial"])("passes only configured website IDs to the build (%s)", (mode) => {
    const override = mode === "override";
    const host = productionHost();
    host.build(lone, "elysia", 100);
    host.live(lone);
    const file = join(host.h, override ? "custom.env" : "credentials/gdgoc-web/analytics.env");
    const ids = ["NEXT_PUBLIC_ANALYTICS_WWW_ID=fixture-www", "NEXT_PUBLIC_ANALYTICS_LEAGUE_ID=fixture-league"];
    if (mode === "partial") ids.pop();
    writeFileSync(file, [...ids, "ANALYTICS_ORIGIN=https://example.org", "ANALYTICS_ACCESS_CLIENT_SECRET=fixture-private"].join("\n"));
    const result = host.run(["deploy"], override ? { GDGOC_WEB_ANALYTICS_ENV: file } : {});
    expect(result.status).toBe(0);
    expect(host.read("build-env").split("\n").filter((line) => line.includes("ANALYTICS")).sort()).toEqual(ids.sort());
    expect(result.stdout + result.stderr).not.toContain("fixture-");
  });

  it("builds as prepare-cutover.sh does, probes the auth route and never pushes Convex functions", () => {
    const host = productionHost();
    host.build(`${pair}-convex`, "convex", 600);
    host.build(`${pair}-elysia`, "elysia", 590);
    host.live(`${pair}-elysia`);

    const result = host.run(["deploy"]);
    expect(result.stderr).not.toContain("failed");
    expect(result.status).toBe(0);
    const name = host.current().replace(/^builds\//, "");
    expect(name).toMatch(new RegExp(`^\\d{8}T\\d{6}Z-${host.tip.slice(0, 12)}$`));
    const buildEnv = host.read("build-env").trimEnd().split("\n");
    expect(buildEnv.filter((line) => !line.startsWith("PATH="))).toEqual([
      `HOME=${host.h}`,
      "NEXT_PUBLIC_API_URL=https://api.gdgocipb.com",
      "NEXT_PUBLIC_BACKEND=elysia",
      ...publicSettings,
      "NEXT_TELEMETRY_DISABLED=1",
      "NODE_OPTIONS=--max-old-space-size=2560",
    ].sort());
    const built = join(host.root, "builds", name);
    expect(existsSync(join(built, ".env.production.local"))).toBe(false);
    expect(readFileSync(join(built, ".backend"), "utf8")).toBe("elysia\n");
    expect(readFileSync(join(built, ".deploy-commit"), "utf8")).toBe(`${host.tip}\n`);
    expect(existsSync(join(built, ".deploy-ok"))).toBe(true);
    expect(host.read("calls")).not.toContain("convex");
    expect(host.read(".local/state/gdgoc-web/functions")).toBe("frozen\n");
  });

  it("takes the build from the build host, with this host's own packages", () => {
    const host = productionHost();
    host.build(lone, "elysia", 60);
    host.live(lone);

    const result = host.run(["deploy"], { GDGOC_WEB_BUILD_HOST: "arisu@builder" });
    expect(result.stderr).not.toContain("failed");
    expect(result.status).toBe(0);
    const calls = host.read("calls");
    expect(calls).toContain(`ssh arisu@builder ${host.tip}\n`);
    expect(calls).toContain("pnpm install");
    expect(calls).not.toContain("next build");
    expect(readFileSync(join(host.root, "current/.next/BUILD_ID"), "utf8")).toBe("shipped\n");
  });

  it("keeps the live build when the build host fails or the connection drops", () => {
    const host = productionHost();
    host.build(lone, "elysia", 60);
    host.live(lone);
    writeFileSync(join(host.h, "ssh-down"), "");

    const result = host.run(["deploy"], { GDGOC_WEB_BUILD_HOST: "arisu@builder" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed at the build on arisu@builder");
    expect(host.current()).toBe(`builds/${lone}`);
    expect(host.kept()).toEqual([lone]);
  });

  it("ships a commit once it is live here, writing nothing but its .next to stdout", () => {
    const host = productionHost();
    host.build(lone, "elysia", 60);
    host.live(lone);
    const ship = () => execFileSync("bash", ["-c", `bash "$0" ship | tar -tzf -`, script], {
      env: { ...host.env, SSH_ORIGINAL_COMMAND: host.tip }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd().split("\n");

    const files = ship();
    expect(host.current()).toContain(host.tip.slice(0, 12));
    expect(files).toContain(".next/BUILD_ID");
    expect(files.every((file) => file.startsWith(".next/"))).toBe(true);
    // Live already: shipped again without another build.
    mkdirSync(join(host.root, "current/.next/cache"));
    expect(ship()).toEqual(files);
    expect(host.read("calls").match(/next build/g)).toHaveLength(1);
  });

  it.each(["", "release", "deploy; id", "f".repeat(40)])("refuses to ship %j", (commit) => {
    const host = productionHost();
    host.build(lone, "elysia", 60);
    host.live(lone);
    const result = host.run(["ship"], { SSH_ORIGINAL_COMMAND: commit });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(host.current()).toBe(`builds/${lone}`);
  });

  it("keeps the live build when the compiled auth route does not reach the API", () => {
    const host = productionHost();
    host.build(lone, "elysia", 60);
    host.live(lone);
    writeFileSync(join(host.h, "wrong-route"), "");

    const result = host.run(["deploy"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed at the auth route probe");
    expect(host.current()).toBe(`builds/${lone}`);
    expect(host.kept()).toEqual([lone]);
  });

  it("refuses a Convex deploy while the functions are frozen, before building", () => {
    const host = productionHost();
    host.build("20261210T000000Z-aaaaaaaaaaaa", null, 60);
    host.live("20261210T000000Z-aaaaaaaaaaaa");

    const result = host.run(["deploy"], { GDGOC_WEB_BACKEND: "convex" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed at the functions check");
    expect(existsSync(join(host.h, "calls"))).toBe(false);
    expect(host.kept()).toEqual(["20261210T000000Z-aaaaaaaaaaaa"]);
    expect(host.read(".local/state/gdgoc-web/failed")).toBe(`${host.tip}\n`);
  });

  it("refuses to change the live build's backend", () => {
    const host = productionHost();
    host.build("20261210T000000Z-aaaaaaaaaaaa", null, 60);
    host.live("20261210T000000Z-aaaaaaaaaaaa");

    const result = host.run(["deploy"]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("failed at the backend check: the live build is for convex, GDGOC_WEB_BACKEND is elysia");
    expect(existsSync(join(host.h, "calls"))).toBe(false);
  });

  it("prunes by age, never the cutover pair or the build that was live", () => {
    const host = productionHost();
    host.build(`${pair}-convex`, "convex", 600);
    host.build(`${pair}-elysia`, "elysia", 590);
    host.build(lone, "elysia", 900);
    for (const n of [1, 2, 3]) host.build(`20261201T00000${n}Z-bbbbbbbbbbbb`, "elysia", 100 - n);
    host.live(lone);

    expect(host.run(["deploy"]).status).toBe(0);
    const name = host.current().replace(/^builds\//, "");
    expect(host.kept()).toEqual([
      `${pair}-convex`,
      `${pair}-elysia`,
      "20261201T000002Z-bbbbbbbbbbbb",
      "20261201T000003Z-bbbbbbbbbbbb",
      name,
      lone,
    ].sort());
  });

  it("rolls back to the Elysia build live before, never to the Convex half of the pair", () => {
    const host = productionHost();
    host.build(`${pair}-convex`, "convex", 600);
    host.build(`${pair}-elysia`, "elysia", 590);
    host.build(lone, "elysia", 60);
    host.live(lone);
    expect(host.run(["deploy"]).status).toBe(0);

    const back = host.run(["rollback"]);
    expect(back.status).toBe(0);
    expect(host.current()).toBe(`builds/${lone}`);
    expect(host.run(["rollback"]).status).toBe(0);
    expect(host.current()).toBe(`builds/${pair}-elysia`);
    const last = host.run(["rollback"]);
    expect(last.status).toBe(1);
    expect(last.stderr).toContain(`no finished elysia build before ${pair}-elysia`);
  });
});
