# CI runners on Tsukuru

CI for gdgoc-web and gdgoc-bot runs on two self-hosted GitHub Actions runners on Tsukuru, the staging VM (#422). The organization is on GitHub's Free plan, whose 2,000 Actions minutes a month for private repositories ran short in November 2026; a self-hosted runner's minutes are not counted. Each workflow picks its runner from the org variable `CI_RUNNER`: `tsukuru` sends CI here, and deleting it sends CI back to GitHub's `ubuntu-latest`.

| File | Installed as | Does |
| --- | --- | --- |
| `setup.sh` | `/usr/local/lib/gh-runner/setup.sh` | Installs, registers, reports on and removes the runners |
| `gh-runner@.service` | `/etc/systemd/system/` | Runner N from `/home/gh-runner/runner-N`, sandboxed |
| `ghrunners.slice` | `/etc/systemd/system/` | CPU, memory and IO caps for both runners together |
| `firewall.nft`, `gh-runner-firewall.service` | `/usr/local/lib/gh-runner/`, `/etc/systemd/system/` | Keeps jobs off this host's local ports |
| `job-hook.sh` | `/usr/local/lib/gh-runner/` | Empties the checkouts before and after every job |
| `prune.sh`, `gh-runner-prune.service`, `.timer` | `/usr/local/lib/gh-runner/`, `/etc/systemd/system/` | Keeps the pnpm store and caches under their limits, daily |

## How it is set up

- **Runners.** `tsukuru-1` and `tsukuru-2`, org-level, with the labels `self-hosted`, `linux`, `x64` and `tsukuru`. Two jobs run at once; a third waits.
- **Runner group.** `tsukuru` lets only gdgoc-web and gdgoc-bot use them, and no public repository. The org does not run workflows from forks' pull requests in private repositories (Settings → Actions → General); keep it that way, or a fork's code would run here.
- **User.** `gh-runner`, a system user in no other group (not `sudo`, not `docker`), with a 0700 home. Jobs run as this user.
- **Caps.** `ghrunners.slice` holds both runners: at most 3 of the 4 cores, throttled from 2.5 GB and killed at 3 GB of memory with 512 MB of swap, IO capped at 80 MB/s read and 40 MB/s write on `/home`, and low CPU and IO weights, so staging wins any contention.
- **Sandbox.** In `gh-runner@.service`: `/home` and `/root` show only the runner's own home, the rest of the file system is read-only, `/tmp` is private, the Docker and Tailscale sockets are hidden, other users' processes are invisible, and `sudo` cannot gain privileges. Jobs reach the internet, but not the private networks, the tailnet or link-local addresses; the host's DNS resolvers are the exception, written into `gh-runner@.service.d/dns.conf` from `/etc/resolv.conf` at install.
- **Local ports.** `firewall.nft` refuses the runner user's connections to any of this host's own addresses on ports below 30000, where staging's services listen. Tests that start their own server on port 0 get a port above it and work. The runners require `gh-runner-firewall.service`, so stopping it stops them.
- **Cleaning.** `job-hook.sh` empties every checkout under the runner's `_work` before and after each job; the runner empties its temp directory itself. The pnpm store (`~/.local/share/pnpm`) and `~/.cache` stay between jobs, so installs are warm. At 03:30 `prune.sh` empties the store past 2 GB, the caches past 1 GB, and deletes runner logs older than two weeks; it skips the day while a job runs.
- **Node.** `actions/setup-node` reads `engines.node` (24.x in both repositories) and finds Node in the tool cache, `~/toolcache`, seeded at install. It downloads only when a workflow asks for a version the cache does not hold.
- **Workflows.** CI in both repositories uses `runs-on: ${{ vars.CI_RUNNER || 'ubuntu-latest' }}` and skips the Actions cache for the pnpm store on a self-hosted runner. The Release workflows and Project board stay on `ubuntu-latest`: they hold write tokens, which should not share a long-lived host with pull request code, and together they use about 45 minutes a month.

## Moving CI back to GitHub's runners

Do this when Tsukuru is down for more than a few minutes, when staging needs the whole host, or before removing the runners. CI then counts against the free minutes again: about 4 to 5 minutes per gdgoc-web run and 1 per gdgoc-bot run.

```bash
gh variable delete CI_RUNNER --org gdgoc-ipb-university
```

Runs already queued for `tsukuru` keep waiting for it (up to a day); cancel and re-run them. To return to Tsukuru:

```bash
gh variable set CI_RUNNER --org gdgoc-ipb-university --visibility selected --repos gdgoc-web,gdgoc-bot --body tsukuru
```

## Day to day

On Tsukuru:

```bash
sudo /usr/local/lib/gh-runner/setup.sh status   # units, the slice's memory and CPU, disk use
journalctl -u gh-runner@1 -f                     # a runner's log; jobs log on GitHub
sudo systemctl restart gh-runner@2               # waits up to 5 minutes for a running job
```

On GitHub, **Org settings → Actions → Runners** shows each runner idle, active or offline. The runners update themselves when GitHub releases a new version.

- **After a reset of Tsukuru** the runners start with the host. A job that was running fails with a lost runner; re-run it.
- **New Node major** in `engines.node`: change `NODE_MAJOR` in `setup.sh` and run `install` again, or let `setup-node` download it on the first job.
- **New caps or units:** edit the files here, then run `install` again from a checkout while no job runs. It copies the units, reloads systemd and restarts the registered runners.
- **DNS resolvers changed:** run `install` again to rewrite `dns.conf`.

## Install

Once per organization, as an owner, create the runner group (it exists since 24 November 2026; its id is in `gh api orgs/gdgoc-ipb-university/actions/runner-groups`):

```bash
gh api -X POST orgs/gdgoc-ipb-university/actions/runner-groups -f name=tsukuru -f visibility=selected \
  -F 'selected_repository_ids[]=1382070556' -F 'selected_repository_ids[]=1454649414' -F allows_public_repositories=false
```

On the host, from a checkout of this directory (staging's `~/dev/gdgoc-web` follows `main`):

```bash
sudo deploy/ci-runner/setup.sh install
```

It needs `nftables`, ICU (`libicu76` on Debian 13), `curl` and `git`. Then register each runner from a machine where `gh` is signed in as an org owner. The registration token travels through the pipe and is never printed:

```bash
gh api -X POST orgs/gdgoc-ipb-university/actions/runners/registration-token --jq .token \
  | ssh tsukuru 'sudo /usr/local/lib/gh-runner/setup.sh register 1'
gh api -X POST orgs/gdgoc-ipb-university/actions/runners/registration-token --jq .token \
  | ssh tsukuru 'sudo /usr/local/lib/gh-runner/setup.sh register 2'
```

Finally set `CI_RUNNER` as above.

## Removing

1. Move CI back to GitHub's runners (above).
2. Unregister the runners and delete the user, its home, the units and the firewall table:

   ```bash
   gh api -X POST orgs/gdgoc-ipb-university/actions/runners/remove-token --jq .token \
     | ssh tsukuru 'sudo /usr/local/lib/gh-runner/setup.sh remove'
   ```

3. Delete the runner group: `gh api -X DELETE orgs/gdgoc-ipb-university/actions/runner-groups/<id>`.
4. Check that `gh api orgs/gdgoc-ipb-university/actions/runners` lists none, and delete any runner left offline there.

## Limits

- **Tsukuru resets** now and then without a kernel error, from the hypervisor: six times between 7 and 24 November 2026, mostly during builds. The caps keep CI well below a staging build, but a reset during a job fails it.
- **No Docker.** Workflows with `container:`, `services:` or Docker-based actions need GitHub's runners.
- **No private network access.** A job cannot reach staging's services, Evergarden or anything on the tailnet, and a test cannot connect to its own server on a fixed port below 30000.
- **Shared between jobs.** Jobs run as one user, so a job can leave files in the home (the store, the caches) for later jobs. Only members with write access start jobs, and they can already read the repositories' secrets, so this widens nobody's access; it is why workflows with write tokens stay on GitHub's runners.
