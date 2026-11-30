# Deploys

Production's frontend runs on Mitya as the `arisu` user, since 26 November 2026 ([ADR 0016](../../docs/decisions/0016-production-on-mitya-and-aws.md)). From 18 November it ran on Evergarden, beside the Convex backend, which gave this directory its name ([ADR 0011](../../docs/decisions/0011-frontend-self-hosted-on-evergarden.md), [ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). The backend now runs on `aws-dev`, so the deploy pushes functions to it through `https://convex.gdgocipb.com`. These files deploy the frontend from the `release` branch, and with a host's own settings, from another branch to another host, such as staging from `main` (#465):

| File | Installed as | Does |
| --- | --- | --- |
| `deploy.sh` | `~/.local/bin/gdgoc-web-deploy` | Fetches the branch, builds, pushes Convex functions when needed, switches, checks, rolls back |
| `gdgoc-web.service` | `~/.config/systemd/user/` | `next start` from `<root>/current` |
| `gdgoc-web-deploy.service` | `~/.config/systemd/user/` | Runs `gdgoc-web-deploy` once |
| `gdgoc-web-deploy.timer` | `~/.config/systemd/user/` | Starts the deploy service every minute |

The Cloudflare tunnel "Fatir Mitya" publishes `www.gdgocipb.com`, `league.gdgocipb.com` and the apex to 127.0.0.1:3320.

## Settings

The script reads its settings from `~/.config/gdgoc-web/deploy.env`, one `NAME=value` per line. The file is parsed, not sourced, so it holds no shell; `~/` at the start of a value means the home directory. Any name left out, or the whole file, takes production's value, so Mitya has no file. A variable of the same name in the environment wins over the file, for a trial beside production. The script reads the file itself rather than taking the values from its unit, so a by-hand run on Tsukuru deploys staging too.

| Name | Production (default) | Staging | Sets |
| --- | --- | --- | --- |
| `GDGOC_WEB_BRANCH` | `release` | `main` | The branch the timer follows |
| `GDGOC_WEB_ENVIRONMENT` | `Production` | `Staging` | The GitHub deployment environment, and the first word of each incident message |
| `GDGOC_WEB_HOST_LABEL` | `uname -n` | `Tsukuru` | The host that incident messages and GitHub deployments name |
| `GDGOC_WEB_SITE_HOST`, `GDGOC_WEB_LEAGUE_HOST` | `www.gdgocipb.com`, `league.gdgocipb.com` | `www.gdgocipb.space`, `league.gdgocipb.space` | The hosts the health check asks for |
| `GDGOC_WEB_ROOT` | `~/gdgoc-web-prod` | `~/gdgoc-web-staging` | Where the builds, `current` and the fetched repository live |
| `GDGOC_WEB_PORT`, `GDGOC_WEB_SERVICE` | `3320`, `gdgoc-web.service` | `3104`, the same | The server to restart and check; they must match the installed `gdgoc-web.service` |
| `GDGOC_WEB_ENV` | `~/credentials/gdgoc-web/web.env` | the same | The build environment, linked into each build as `.env.production.local`, and `INCIDENT_WEBHOOK_URL` |
| `GDGOC_WEB_CONVEX_PUSH` | `self-hosted` | `cloud-dev` | `self-hosted`: `convex deploy` with `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`. `cloud-dev`: `convex deploy` with a development deploy key, `CONVEX_DEPLOY_KEY=dev:…`; the script refuses any other kind |
| `GDGOC_WEB_CONVEX_ENV` | `~/credentials/convex/gdgoc-web-prod.env` | `~/credentials/convex/gdgoc-web-staging.env` | The file holding those credentials |
| `GDGOC_WEB_UNITS` | `deploy/evergarden` | `deploy/evergarden/staging` | Where the reinstall warning finds this host's units and `deploy.env` |

Both hosts share everything else: `FUNCTION_PATHS`, the build's 3500M memory cap with no swap, three kept builds, the 90-second health check, `~/.local/state/gdgoc-web/` for state, and `~/credentials/gdgoc-web/` for the deploy key and `github.env`. `gdgoc-web-deploy config` prints the settings a host deploys with and whether each credential is in place, without deploying; it names the Convex deployment and never prints a key.

## How a deploy works

Every minute the timer fetches the branch. When its tip differs from the live build, the script:

1. Unpacks the commit into `<root>/builds/<UTC time>-<commit>/` and links `~/credentials/gdgoc-web/web.env` there as `.env.production.local`. The live build keeps serving.
2. Runs `pnpm install --frozen-lockfile` and `next build` under a scope capped at 3500M with no swap.
3. Pushes Convex functions with `convex deploy`, only when `convex/`, `src/lib/` (the shared code the functions import) or `pnpm-lock.yaml` changed since the last push (`~/.local/state/gdgoc-web/functions`; the list is `FUNCTION_PATHS`, and `convex/function-sources.test.ts` fails when a function imports from outside it, #445). Production pushes with the self-hosted pair from `~/credentials/convex/gdgoc-web-prod.env`, staging with the development deploy key from `~/credentials/convex/gdgoc-web-staging.env`. Every push makes each open tab rerun its queries, so a deploy without backend changes skips it.
4. Switches `<root>/current` to the new build, restarts `gdgoc-web.service` (a few seconds), and checks the site host's `/` and `/api/auth/get-session` and the league host's `/` on the server's port. If any fails within 90 seconds, it switches back and restarts the previous build.
5. Keeps the newest three builds (and the live one) and deletes the rest.

This is the order `convex deploy --cmd 'pnpm build'` used on Vercel: build, push functions, go live. A failed install, build or push stops before anything changes. A failure posts one line to the incident channel (`INCIDENT_WEBHOOK_URL` in `web.env`), opening with "Production" or "Staging", and the timer skips that commit until the branch moves or someone deploys it by hand. Runs never overlap: the script holds `~/.local/state/gdgoc-web/deploy.lock`.

## By hand

Run these as `arisu` on Mitya or `durin` on Tsukuru (from another account: `sudo -u arisu XDG_RUNTIME_DIR=/run/user/$(id -u arisu) …`).

```bash
gdgoc-web-deploy status             # live build, the branch's tip, functions, holds, kept builds
gdgoc-web-deploy config             # this host's settings and credentials; deploys nothing
gdgoc-web-deploy deploy             # rebuild and deploy the branch's tip, even if it is live
gdgoc-web-deploy deploy 1a2b3c4     # deploy a commit on the branch
gdgoc-web-deploy rollback           # switch to the kept build before the live one
gdgoc-web-deploy forward            # switch to the kept build after the live one
journalctl --user -u gdgoc-web-deploy   # what the timer did
```

`rollback` and `forward` only switch the link and restart: no build, no Convex push, so the functions stay at the newest push. After a rollback, or a deploy of a commit that is not the branch's tip, the timer holds until the branch moves; `forward` or `deploy` to the tip ends the hold. Deploying an older commit with `deploy` pushes its functions if `FUNCTION_PATHS` differ, so prefer `rollback` while the build is kept.

## Returning to Vercel

Vercel is not used, and going back takes a new decision ([ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). On 22 November 2026 production ran on Vercel for a few hours with this pipeline as a standby ([ADR 0012](../../docs/decisions/0012-frontend-on-vercel-again-evergarden-standby.md)); these steps reverse the fallback used that night. Only one deployer may run at a time: Vercel's build and the timer each push Convex functions on a release, and the older build could win.

1. As `arisu`, `systemctl --user disable --now gdgoc-web-deploy.timer`. Leave `gdgoc-web.service` running as a standby.
2. In the Vercel project `gdgoc-ipb-web`, check that the production variables are current (see Deployment in the repository's `README.md`), restore the Ignored Build Step to `if [ "$VERCEL_ENV" = "production" ]; then exit 1; else exit 0; fi`, and deploy `release`'s tip (**Create Deployment** with the `release` branch). On the Pro plan Vercel deploys only commits whose author is a member of the Vercel team, so a release merged by anyone else would not deploy.
3. Once Vercel's deployment is ready, point the DNS records of `www.gdgocipb.com`, `league.gdgocipb.com` and the apex at `cname.vercel-dns.com`, proxied, and take the three hostnames off the tunnel. The apex redirect rule stays.

To fall back here again, set the Ignored Build Step to `exit 0` first, then enable the timer, then move the three hostnames back to the tunnel, each to `http://localhost:3320`.

## Install on Mitya

The repository is private, so the script fetches the branch over SSH with a read-only deploy key. As `arisu`, once per host:

```bash
install -d -m 700 ~/credentials ~/credentials/gdgoc-web
ssh-keygen -t ed25519 -N "" -C "$(uname -n) gdgoc-web read-only" -f ~/credentials/gdgoc-web/deploy-key
cat ~/credentials/gdgoc-web/deploy-key.pub
ssh-keyscan github.com >> ~/.ssh/known_hosts   # skip if github.com is already known; compare with GitHub's published fingerprints
```

Add the public key under **Settings → Deploy keys → Add deploy key** in `gdgoc-ipb-university/gdgoc-web`, titled after the host, like "Mitya production deploy (arisu, read-only)", with **Allow write access** off. Never give it write access: the key sits on a shared host, and a deploy never pushes. Each host should get its own key. Mitya still uses the key made on Evergarden, copied over on 26 November 2026 and titled "Evergarden production deploy (arisu, read-only)" on GitHub, and Evergarden still holds a copy: give Mitya a key of its own, then delete the old one on GitHub and on Evergarden. The script's first run creates `~/gdgoc-web-prod/repo.git` with the SSH remote and points its `core.sshCommand` at the key, so the key must exist before then.

Then, from a checkout of this repository:

```bash
install -D -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
install -m 0644 deploy/evergarden/*.service deploy/evergarden/*.timer ~/.config/systemd/user/
systemctl --user daemon-reload
```

Mitya has no `~/.config/gdgoc-web/deploy.env`; `gdgoc-web-deploy config` should say "(none: production defaults)". Before the first deploy, write the commit whose functions production already runs to `~/.local/state/gdgoc-web/functions`; without it the first deploy pushes them. Then run `gdgoc-web-deploy deploy`, and once it is live, `systemctl --user enable --now gdgoc-web-deploy.timer`. `arisu` needs lingering (`loginctl enable-linger arisu`) so its units run without a login.

A release that changes these files does not install them: the deploy log warns when the live build's copies differ from the installed ones. Install them again with the commands above.

## GitHub deployments

With a token, each deploy and rollback is recorded as a GitHub deployment on the host's environment, `Production` or `Staging`. Create a fine-grained token with access to this repository only and the **Deployments: Read and write** permission, and save it as `GITHUB_DEPLOY_TOKEN=…` in `~/credentials/gdgoc-web/github.env` (mode 0600). Without the file, deploys are only logged on the host.

## A trial beside production

The `GDGOC_WEB_ROOT`, `GDGOC_WEB_SERVICE`, `GDGOC_WEB_PORT` and `GDGOC_WEB_ENV` variables, with `XDG_STATE_HOME`, point the script at another root, a copy of `gdgoc-web.service` on another port, and a copy of `web.env` whose `INCIDENT_WEBHOOK_URL` goes elsewhere. A trial still pushes Convex functions to production when `FUNCTION_PATHS` differ from its `functions` file, so seed that file first.
