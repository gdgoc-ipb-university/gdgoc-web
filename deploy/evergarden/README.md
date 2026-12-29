# Deploys

The frontend deploys itself on two hosts, with the same script and units, each following its own branch (#465):

| | Production | Staging |
| --- | --- | --- |
| Host and user | aws-dev, `arisu`; built on Evergarden, `arisu`, which serves the same build as the standby | Tsukuru, `durin` |
| Branch | `release` | `main` |
| Published as | `www.gdgocipb.com`, `league.gdgocipb.com` and the apex, by the tunnel "AWS Dev" | `www.gdgocipb.space` and `league.gdgocipb.space`, by the tunnel on Tsukuru |
| Server | `next start` on 127.0.0.1:3320 from `~/gdgoc-web-prod/current` | `next start` on 127.0.0.1:3104 from `~/gdgoc-web-staging/current` |
| API | `https://api.gdgocipb.com` | `https://api.gdgocipb.space` |
| Settings and units | `GDGOC_WEB_BUILD_HOST` only ([Production on aws-dev](#production-on-aws-dev-built-on-evergarden)) and the units in this directory | [`staging/`](staging/) |

Production's frontend runs on aws-dev since 27 December 2026 ([ADR 0029](../../docs/decisions/0029-production-on-aws-dev-built-on-evergarden.md)). Mitya served it from 26 November until it went offline on 26 December ([ADR 0016](../../docs/decisions/0016-production-on-mitya-and-aws.md)); where this file still says Mitya for production, read aws-dev. From 18 November it ran on Evergarden, which gave this directory its name ([ADR 0011](../../docs/decisions/0011-frontend-self-hosted-on-evergarden.md), [ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). Staging has followed `main` on its own since #465; before that someone ran `~/dev/gdgoc-web-refresh.sh` on Tsukuru by hand.

| File | Installed as | Does |
| --- | --- | --- |
| `deploy.sh` | `~/.local/bin/gdgoc-web-deploy` | Fetches the branch, builds, switches, checks, rolls back |
| `gdgoc-web.service` | `~/.config/systemd/user/` | `next start` from `<root>/current` |
| `gdgoc-web-deploy.service` | `~/.config/systemd/user/` | Runs `gdgoc-web-deploy` once |
| `gdgoc-web-deploy.timer` | `~/.config/systemd/user/` | Starts the deploy service every minute |
| `verify-cutover.mjs` | not installed | Checks that a build's sign-in route forwards to the API; run from each build |
| `staging/deploy.env` | `~/.config/gdgoc-web/deploy.env` on Tsukuru | Staging's settings |
| `staging/*.service`, `staging/*.timer` | `~/.config/systemd/user/` on Tsukuru | The same three units, with staging's port, root and descriptions |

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
| `GDGOC_WEB_ENV` | `~/credentials/gdgoc-web/web.env` | the same | The file with `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_LEAGUE_URL`, which a build needs, and `INCIDENT_WEBHOOK_URL` |
| `GDGOC_WEB_ANALYTICS_ENV` | `~/credentials/gdgoc-web/analytics.env` (optional) | leave absent | The build reads only `NEXT_PUBLIC_ANALYTICS_WWW_ID` and `NEXT_PUBLIC_ANALYTICS_LEAGUE_ID` at build time. |
| `GDGOC_WEB_API_URL` | `https://api.gdgocipb.com` | `https://api.gdgocipb.space` | gdgoc-api's origin, built in as `NEXT_PUBLIC_API_URL`; by default `api.` and the site host without `www.` |
| `GDGOC_WEB_BUILD_HOST` | `local`; `arisu@<Evergarden's address>` on aws-dev | `local` | Where the build is made: on this host, or on the one named, which ships it over SSH |
| `GDGOC_WEB_UNITS` | `deploy/evergarden` | `deploy/evergarden/staging` | Where the reinstall warning finds this host's units and `deploy.env` |

Both hosts share everything else: the build's 3500M memory cap with no swap, three kept builds, the 90-second health check, `~/.local/state/gdgoc-web/` for state, and `~/credentials/gdgoc-web/` for the deploy key and `github.env`. `gdgoc-web-deploy config` prints the settings a host deploys with and whether each credential is in place, without deploying; it never prints a key.

## How a deploy works

Every minute the timer fetches the branch. When its tip differs from the live build, the script:

1. Unpacks the commit into `<root>/builds/<UTC time>-<commit>/` and writes `.deploy-commit` there. The live build keeps serving.
2. Runs `pnpm install --frozen-lockfile` and `next build` under a scope capped at 3500M with no swap. The build takes only `NEXT_PUBLIC_API_URL` (`GDGOC_WEB_API_URL`), the site's and the league's origins from `web.env` and the optional website IDs from `analytics.env`. Then the build's own `verify-cutover.mjs` checks that the compiled `/api/auth/get-session` forwards to the API.
3. Switches `<root>/current` to the new build, restarts `gdgoc-web.service` (a few seconds), and checks the site host's `/` and `/api/auth/get-session` and the league host's `/` on the server's port. If any fails within 90 seconds, it switches back and restarts the previous build.
4. Keeps the newest three builds by when they were unpacked, the live one and the one live before it, and deletes the rest.

A failed install, build or probe stops before anything changes. A failure posts one line to the incident channel (`INCIDENT_WEBHOOK_URL` in `web.env`), opening with "Production" or "Staging", and the timer skips that commit until the branch moves or someone deploys it by hand. Runs never overlap: the script holds `~/.local/state/gdgoc-web/deploy.lock`. A release that needs a gdgoc-api change waits until the API has shipped it; the script doesn't check that.

## The server's own settings

A build holds no env file. The running server's private settings come from an `EnvironmentFile` of `gdgoc-web.service`, outside the builds and mode 0600: `AUTH_FORWARD_KEY`, the same value as the API's, and `INCIDENT_WEBHOOK_URL` for sign-in alerts. Keep it when reinstalling the unit.

**Visit statistics (optional).** In `~/credentials/gdgoc-web/analytics.env` (0600, literal `NAME=value` lines), set the two website IDs above and `ANALYTICS_ORIGIN=https://analytics.gdgocipb.com`. Without all three the feature stays off. Leave `ANALYTICS_ACCESS_CLIENT_ID` and `ANALYTICS_ACCESS_CLIENT_SECRET` unset unless enabling Access; only a complete pair is used. `GDGOC_WEB_ANALYTICS_ENV` affects the build only: match it in the unit if moved. Rebuild after ID changes; restart the service for runtime changes.

## By hand

Run these as `arisu` on Mitya or `durin` on Tsukuru (from another account: `sudo -u arisu XDG_RUNTIME_DIR=/run/user/$(id -u arisu) …`).

```bash
gdgoc-web-deploy status             # live build, the branch's tip, holds, kept builds
gdgoc-web-deploy config             # this host's settings and credentials; deploys nothing
gdgoc-web-deploy deploy             # rebuild and deploy the branch's tip, even if it is live
gdgoc-web-deploy deploy 1a2b3c4     # deploy a commit on the branch
gdgoc-web-deploy rollback           # switch to the kept build before the live one
gdgoc-web-deploy forward            # switch to the kept build after the live one
journalctl --user -u gdgoc-web-deploy   # what the timer did
```

`rollback` and `forward` only switch the link and restart, between finished builds. After a rollback, or a deploy of a commit that is not the branch's tip, the timer holds until the branch moves; `forward` or `deploy` to the tip ends the hold. Prefer `rollback` to deploying an older commit while the build is kept. A commit from before Convex was removed (#850) no longer deploys: its sign-in route fails the check in step 2, and the live build stays.

## Returning to Vercel

Vercel is not used, and going back takes a new decision ([ADR 0013](../../docs/decisions/0013-frontend-on-evergarden-vercel-not-used.md)). On 22 November 2026 production ran on Vercel for a few hours with this pipeline as a standby ([ADR 0012](../../docs/decisions/0012-frontend-on-vercel-again-evergarden-standby.md)); these steps reverse the fallback used that night. Only one deployer may run at a time.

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

Mitya has no `~/.config/gdgoc-web/deploy.env`; `gdgoc-web-deploy config` should say "(none: production defaults)". Then run `gdgoc-web-deploy deploy`, and once it is live, `systemctl --user enable --now gdgoc-web-deploy.timer`. `arisu` needs lingering (`loginctl enable-linger arisu`) so its units run without a login.

A release that changes these files does not install them: the deploy log warns when the live build's copies differ from the installed ones. Install them again with the commands above.

## Production on aws-dev, built on Evergarden

aws-dev also runs the API and its database, so it doesn't build. Its timer follows `release`; for a new commit the script installs the packages for its own architecture, then runs `ssh <GDGOC_WEB_BUILD_HOST> <commit>`. On Evergarden that key can only run `gdgoc-web-deploy ship`, which builds the commit, goes live with it as the standby on 127.0.0.1:3320, checks it, and writes its `.next` to stdout. aws-dev unpacks it, probes the auth route, switches and checks as for any deploy.

- **Evergarden is unreachable or its build fails:** aws-dev keeps the live build and posts to the incident channel. To deploy anyway, build on aws-dev: `GDGOC_WEB_BUILD_HOST=local taskset -c 2,3 nice gdgoc-web-deploy deploy`.
- **aws-dev is down:** point the `www`, `league` and apex DNS records at Evergarden's tunnel, which has the same three routes. Sign-in and the dashboard need the API, which is on aws-dev too.
- **Setup.** On aws-dev: a key of its own at `~/.ssh/web-build`, chosen for that host in `~/.ssh/config`, Evergarden's host key in `~/.ssh/known_hosts`, and `GDGOC_WEB_BUILD_HOST` in `~/.config/gdgoc-web/deploy.env`. On Evergarden: the same `web.env` origins and `analytics.env` website IDs, `GDGOC_WEB_ENVIRONMENT=Standby` in `deploy.env`, the deploy timer off, and one line in `~/.ssh/authorized_keys`:

  ```text
  restrict,from="<aws-dev's public address>",command="PATH=$HOME/.nvm/versions/node/v24.20.0/bin:/usr/local/bin:/usr/bin:/bin $HOME/.local/bin/gdgoc-web-deploy ship" ssh-ed25519 …
  ```

Both hosts install the same `deploy.sh`; reinstall it on both when it changes.

## Staging on Tsukuru

### Install

Run every step as `durin` on Tsukuru, from a login shell with nvm loaded.

1. **Check the host.** Lingering keeps the units running without a login, and the units take Node and pnpm from nvm's Node 24.20.0, as in production.

   ```bash
   loginctl show-user durin -p Linger                      # Linger=yes; otherwise sudo loginctl enable-linger durin
   command -v git jq curl flock systemd-run ssh-keygen     # all six
   ls ~/.nvm/versions/node/v24.20.0/bin/node ~/.nvm/versions/node/v24.20.0/bin/pnpm
   # missing: nvm install 24.20.0 && nvm exec 24.20.0 npm install -g pnpm@11.22.0
   df -h ~                                                 # room for three builds beside the live one
   grep nameserver /etc/resolv.conf                        # every one must answer; a dead first one delays each lookup 5 s
   time getent hosts api.gdgocipb.space                    # well under a second
   ```

   A nameserver that does not answer makes every new connection to the API wait 5 s, and a burst of auth requests then answers 500 (#490). On Tsukuru it came from the WireGuard tunnel `wg0`, whose `DNS =` line put an unreachable cluster resolver first; that line is commented out in `/etc/wireguard/wg0.conf` since 4 December 2026, with the original beside it as `wg0.conf.bak-2026-12-04`.

2. **A deploy key of Tsukuru's own.**

   ```bash
   install -d -m 700 ~/.ssh ~/credentials ~/credentials/gdgoc-web
   ssh-keygen -t ed25519 -N "" -C "Tsukuru gdgoc-web staging read-only" -f ~/credentials/gdgoc-web/deploy-key
   cat ~/credentials/gdgoc-web/deploy-key.pub
   ssh-keygen -F github.com >/dev/null || ssh-keyscan github.com >> ~/.ssh/known_hosts   # compare with GitHub's published fingerprints
   ```

   Add the public key to `gdgoc-ipb-university/gdgoc-web` titled "Tsukuru staging deploy (durin, read-only)", with **Allow write access** off: under **Settings → Deploy keys → Add deploy key**, or as a repository admin with `gh api repos/gdgoc-ipb-university/gdgoc-web/keys -f title="Tsukuru staging deploy (durin, read-only)" -f key="<the line cat printed>" -F read_only=true`. Then check that it reads `main`:

   ```bash
   GIT_SSH_COMMAND="ssh -i ~/credentials/gdgoc-web/deploy-key -o IdentitiesOnly=yes" git ls-remote git@github.com:gdgoc-ipb-university/gdgoc-web.git refs/heads/main
   ```

3. **The build environment.** `~/credentials/gdgoc-web/web.env` (0600) needs `NEXT_PUBLIC_SITE_URL=https://www.gdgocipb.space` and `NEXT_PUBLIC_LEAGUE_URL=https://league.gdgocipb.space`. For staging failures in the incident channel, append the `INCIDENT_WEBHOOK_URL=` line from production's `web.env` without echoing it; without it, failures are only in the journal.

4. **The script, its settings and the units.** From a fresh clone of `main`. A drop-in on an old unit would override the new one (for example its `WorkingDirectory`), so check for any.

   ```bash
   git clone --quiet --depth 1 --branch main -c core.sshCommand="ssh -i $HOME/credentials/gdgoc-web/deploy-key -o IdentitiesOnly=yes" \
     git@github.com:gdgoc-ipb-university/gdgoc-web.git ~/gdgoc-web-install
   cd ~/gdgoc-web-install
   install -D -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
   install -D -m 0644 deploy/evergarden/staging/deploy.env ~/.config/gdgoc-web/deploy.env
   ~/.local/bin/gdgoc-web-deploy config
   install -D -m 0644 -t ~/.config/systemd/user/ deploy/evergarden/staging/*.service deploy/evergarden/staging/*.timer
   systemctl --user daemon-reload
   systemctl --user show -p WorkingDirectory -p DropInPaths gdgoc-web.service   # …/gdgoc-web-staging/current
   cd ~ && rm -rf ~/gdgoc-web-install
   ```

   `config` should show branch `main`, `Staging, as durin on Tsukuru`, root `~/gdgoc-web-staging`, `127.0.0.1:3104`, `https://api.gdgocipb.space`, the `gdgocipb.space` checks and a deploy key without "(missing)". Until the first deploy, `gdgoc-web.service` points at a `current` that doesn't exist yet, so don't restart it by hand.

5. **The first deploy.** Run it through the unit, so it has the timer's environment.

   ```bash
   systemctl --user start gdgoc-web-deploy.service    # returns when the deploy ends
   journalctl --user -u gdgoc-web-deploy -n 60 --no-pager
   ~/.local/bin/gdgoc-web-deploy status
   curl -sI https://www.gdgocipb.space/ | grep -iE '^(HTTP|x-robots-tag)'                 # 200, noindex, nofollow
   curl -sI https://league.gdgocipb.space/ | head -n 1
   ```

   Sign in on `https://www.gdgocipb.space` once as a tester of the development OAuth project.

6. **The timer.** From now on a merge to `main` is live on staging a few minutes later.

   ```bash
   systemctl --user enable --now gdgoc-web-deploy.timer
   systemctl --user is-enabled gdgoc-web.service      # enabled; otherwise systemctl --user enable gdgoc-web.service
   systemctl --user list-timers gdgoc-web-deploy.timer
   ```

A change to `deploy.sh`, `staging/deploy.env` or the staging units reaches Tsukuru with `main`, but is not installed: the deploy log warns when they differ from the installed copies. Install them again from the live build:

```bash
cd ~/gdgoc-web-staging/current
install -m 0755 deploy/evergarden/deploy.sh ~/.local/bin/gdgoc-web-deploy
install -m 0644 deploy/evergarden/staging/deploy.env ~/.config/gdgoc-web/deploy.env
install -m 0644 -t ~/.config/systemd/user/ deploy/evergarden/staging/*.service deploy/evergarden/staging/*.timer
systemctl --user daemon-reload
```

### Rollback

A bad staging deploy rolls back like production's: `gdgoc-web-deploy rollback`, and the timer holds until `main` moves.

## GitHub deployments

With a token, each deploy and rollback is recorded as a GitHub deployment on the host's environment, `Production` or `Staging`. Create a fine-grained token with access to this repository only and the **Deployments: Read and write** permission, and save it as `GITHUB_DEPLOY_TOKEN=…` in `~/credentials/gdgoc-web/github.env` (mode 0600). Without the file, deploys are only logged on the host.

## A trial beside production

The `GDGOC_WEB_ROOT`, `GDGOC_WEB_SERVICE`, `GDGOC_WEB_PORT` and `GDGOC_WEB_ENV` variables, with `XDG_STATE_HOME`, point the script at another root, a copy of `gdgoc-web.service` on another port, and a copy of `web.env` whose `INCIDENT_WEBHOOK_URL` goes elsewhere.
