# Standby deploys on Evergarden

Production's frontend runs on Vercel ([ADR 0012](../../docs/decisions/0012-frontend-on-vercel-again-evergarden-standby.md)). From 18 to 22 November 2026 it ran on Evergarden instead, beside the self-hosted Convex backend, as the `arisu` user ([ADR 0011](../../docs/decisions/0011-frontend-self-hosted-on-evergarden.md)), and these files deployed it from the `release` branch. They stay installed as a standby: `gdgoc-web.service` keeps serving its last build, and `gdgoc-web-deploy.timer` is disabled, so Vercel is the only deployer of releases and Convex functions.

| File | Installed as | Does |
| --- | --- | --- |
| `deploy.sh` | `~/.local/bin/gdgoc-web-deploy` | Fetches `release`, builds, pushes Convex functions when needed, switches, checks, rolls back |
| `gdgoc-web.service` | `~/.config/systemd/user/` | `next start` on 127.0.0.1:3320 from `~/gdgoc-web-prod/current` |
| `gdgoc-web-deploy.service` | `~/.config/systemd/user/` | Runs `gdgoc-web-deploy` once |
| `gdgoc-web-deploy.timer` | `~/.config/systemd/user/` | Starts the deploy service every minute |

While Vercel serves production, nothing public routes to 127.0.0.1:3320: Cloudflare DNS points `www.gdgocipb.com`, `league.gdgocipb.com` and the apex at Vercel, and the tunnel publishes only the two Convex hosts. The standby is not rebuilt on each release, so keep `~/credentials/gdgoc-web/web.env` in step with Vercel's production variables.

## Falling back

Only one deployer may run at a time: Vercel and the timer each push Convex functions on a release, and the older build could win. To serve production from here, for example if Vercel's Pro plan lapses:

1. Stop Vercel from building `release`: disconnect the project's Git repository, or make its Ignored Build Step skip every branch.
2. As `arisu`, `systemctl --user enable --now gdgoc-web-deploy.timer`. Within a minute it deploys `release`'s tip if the live build is older, pushing functions only if `convex/` changed since the commit in `~/.local/state/gdgoc-web/functions`. `gdgoc-web-deploy status` shows the result.
3. In Cloudflare, add `www.gdgocipb.com`, `league.gdgocipb.com` and the apex back to the tunnel, each to `http://127.0.0.1:3320`, and point their DNS records back at the tunnel. The apex redirect rule stays.

When `release` hasn't moved since the standby's build, the site is back within minutes; otherwise add one build. Rolling back during a fallback uses `gdgoc-web-deploy rollback` (see below).

## Returning to Vercel

1. As `arisu`, `systemctl --user disable --now gdgoc-web-deploy.timer`. Leave `gdgoc-web.service` running.
2. Reconnect Vercel's Git repository, or restore its Ignored Build Step, and deploy `release`'s tip there (**Create Deployment** with the `release` branch). The build pushes the same functions the timer last pushed, or newer ones.
3. Once Vercel's deployment is ready, point the three DNS records at `cname.vercel-dns.com`, proxied, and take the hostnames off the tunnel.

## How a deploy works

While the timer is enabled, it fetches `release` every minute. When its tip differs from the live build, the script:

1. Unpacks the commit into `~/gdgoc-web-prod/builds/<UTC time>-<commit>/` and links `~/credentials/gdgoc-web/web.env` there as `.env.production.local`. The live build keeps serving.
2. Runs `pnpm install --frozen-lockfile` and `next build` under a scope capped at 3500M with no swap.
3. Pushes Convex functions with `convex deploy` and the self-hosted pair from `~/credentials/convex/gdgoc-web-prod.env`, only when `convex/` or `pnpm-lock.yaml` changed since the last push (`~/.local/state/gdgoc-web/functions`). Every push makes each open tab rerun its queries, so a release without backend changes skips it.
4. Switches `~/gdgoc-web-prod/current` to the new build, restarts `gdgoc-web.service` (a few seconds), and checks `www.gdgocipb.com/`, `www.gdgocipb.com/api/auth/get-session` and `league.gdgocipb.com/` on 127.0.0.1:3320. If any fails within 90 seconds, it switches back and restarts the previous build.
5. Keeps the newest three builds (and the live one) and deletes the rest.

This is the order `convex deploy --cmd 'pnpm build'` uses on Vercel: build, push functions, go live. A failed install, build or push stops before anything changes. A failure posts one line to the incident channel (`INCIDENT_WEBHOOK_URL` in `web.env`), and the timer skips that commit until `release` moves or someone deploys it by hand. Runs never overlap: the script holds `~/.local/state/gdgoc-web/deploy.lock`.

## By hand

Run these as `arisu` (from another account: `sudo -u arisu XDG_RUNTIME_DIR=/run/user/$(id -u arisu) …`). While Vercel serves production, `status` is safe, but `deploy` pushes Convex functions when `convex/` changed since this host's last push, making it a second deployer; leave it for a fallback.

```bash
gdgoc-web-deploy status             # live build, release's tip, functions, holds, kept builds
gdgoc-web-deploy deploy             # rebuild and deploy release's tip, even if it is live
gdgoc-web-deploy deploy 1a2b3c4     # deploy a commit on release
gdgoc-web-deploy rollback           # switch to the kept build before the live one
gdgoc-web-deploy forward            # switch to the kept build after the live one
journalctl --user -u gdgoc-web-deploy   # what the timer did
```

`rollback` and `forward` only switch the link and restart: no build, no Convex push, so the functions stay at the newest push. After a rollback, or a deploy of a commit that is not `release`'s tip, the timer holds until `release` moves; `forward` or `deploy` to the tip ends the hold. Deploying an older commit with `deploy` pushes its functions if `convex/` differs, so prefer `rollback` while the build is kept.

## Install

The repository is private, so the script fetches `release` over SSH with a read-only deploy key. As `arisu`, once per host:

```bash
install -d -m 700 ~/credentials ~/credentials/gdgoc-web
ssh-keygen -t ed25519 -N "" -C "evergarden gdgoc-web read-only" -f ~/credentials/gdgoc-web/deploy-key
cat ~/credentials/gdgoc-web/deploy-key.pub
ssh-keyscan github.com >> ~/.ssh/known_hosts   # skip if github.com is already known; compare with GitHub's published fingerprints
```

Add the public key under **Settings → Deploy keys → Add deploy key** in `gdgoc-ipb-university/gdgoc-web`, titled "Evergarden production deploy (arisu, read-only)", with **Allow write access** off. Never give it write access: the key sits on a shared host, and a deploy never pushes. Each host gets its own key. The script's first run creates `~/gdgoc-web-prod/repo.git` with the SSH remote and points its `core.sshCommand` at the key, so the key must exist before then.

Then, from a checkout of this repository:

```bash
install -D -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
install -m 0644 deploy/evergarden/*.service deploy/evergarden/*.timer ~/.config/systemd/user/
systemctl --user daemon-reload
```

Before the first deploy, write the commit whose functions production already runs to `~/.local/state/gdgoc-web/functions`; without it the first deploy pushes them. Then run `gdgoc-web-deploy deploy`. Enable the timer (`systemctl --user enable --now gdgoc-web-deploy.timer`) only when this host takes over production from Vercel (see [Falling back](#falling-back)); as a standby it stays disabled. `arisu` needs lingering (`loginctl enable-linger arisu`) so its units run without a login.

A release that changes these files does not install them: the deploy log warns when the live build's copies differ from the installed ones. Install them again with the commands above.

### GitHub deployments

With a token, each deploy and rollback is recorded as a GitHub deployment on the `Production` environment. Create a fine-grained token with access to this repository only and the **Deployments: Read and write** permission, and save it as `GITHUB_DEPLOY_TOKEN=…` in `~/credentials/gdgoc-web/github.env` (mode 0600). Without the file, deploys are only logged on the host.

### A trial beside production

The `GDGOC_WEB_ROOT`, `GDGOC_WEB_SERVICE`, `GDGOC_WEB_PORT` and `GDGOC_WEB_ENV` variables, with `XDG_STATE_HOME`, point the script at another root, a copy of `gdgoc-web.service` on another port, and a copy of `web.env` whose `INCIDENT_WEBHOOK_URL` goes elsewhere. A trial still pushes Convex functions to production when `convex/` differs from its `functions` file, so seed that file first.
