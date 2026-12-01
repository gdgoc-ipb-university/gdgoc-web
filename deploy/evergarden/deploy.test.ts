// @vitest-environment node
/**
 * deploy.sh deploys production from release on Mitya, and staging from main on Tsukuru with the settings in
 * staging/deploy.env, installed there as ~/.config/gdgoc-web/deploy.env (#465). `config` prints what a host would
 * deploy without deploying, so these tests run it against a temporary home.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

  it("refuses an unknown way to push the functions before doing anything", () => {
    const result = spawnSync("bash", [script, "status"], {
      env: clean(home(), { GDGOC_WEB_CONVEX_PUSH: "cloud" }),
      encoding: "utf8",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('GDGOC_WEB_CONVEX_PUSH is self-hosted or cloud-dev, not "cloud"');
  });
});
