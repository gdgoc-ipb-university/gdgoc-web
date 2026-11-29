# CI runners on Evergarden

CI for gdgoc-web and gdgoc-bot runs on a self-hosted GitHub Actions runner on Evergarden (#422), which hosted production until 26 November 2026. The organization is on GitHub's Free plan, whose 2,000 Actions minutes a month for private repositories ran short in November 2026; a self-hosted runner's minutes are not counted. Each repository's CI picks its runner from its repository variable `CI_RUNNER`: `evergarden` sends CI here, and deleting it sends CI back to GitHub's `ubuntu-latest`. It is a variable per repository because GitHub Free does not pass organization variables to private repositories.

Production (the website, Convex, the bot) shared the host until it moved to Mitya and `aws-dev` on 26 November 2026; development sessions and other projects still do, so the runner stays capped below them, sandboxed away from them, and the first thing the kernel kills when memory runs out. It was first set up on Tsukuru, the staging VM, which reset under CI's load twice on 24 November 2026 and was given up the same day.

| File | Installed as | Does |
| --- | --- | --- |
| `setup.sh` | `/usr/local/lib/gh-runner/setup.sh` | Installs, registers, reports on and removes the runners |
| `gh-runner@.service` | `/etc/systemd/system/` | Runner N from `/home/gh-runner/runner-N`, capped and sandboxed |
| `ghrunners.slice` | `/etc/systemd/system/` | CPU, memory and IO caps for all runners together |
| `firewall.nft`, `gh-runner-firewall.service` | `/usr/local/lib/gh-runner/`, `/etc/systemd/system/` | Keeps jobs off this host's local ports |
| `job-hook.sh` | `/usr/local/lib/gh-runner/job-started.sh`, `job-completed.sh` | Empties the checkouts around every job; refuses a job when the disk is nearly full |
| `prune.sh`, `gh-runner-prune.service`, `.timer` | `/usr/local/lib/gh-runner/`, `/etc/systemd/system/` | Keeps the pnpm store and caches under their limits, daily |

## How it is set up

- **Runners.** `evergarden-1` and `evergarden-2`, org-level, with the labels `self-hosted`, `linux`, `x64` and `evergarden`. Each runs one job at a time, so gdgoc-web's lint and tests run side by side.
- **Runner group.** `ci` lets only gdgoc-web and gdgoc-bot use them, and no public repository. The org does not run workflows from forks' pull requests in private repositories (Settings → Actions → General); keep it that way, or a fork's code would run on the production host.
- **User.** `gh-runner`, a system user in no other group (not `sudo`, `docker` or `adm`), with a 0700 home. Jobs run as this user.
- **Caps per runner** (`gh-runner@.service`): 4 cores, throttled from 2.5 GB and killed at 3 GB of memory, nice 10, the lowest best-effort IO priority, and an OOM score adjustment of 1000, so the kernel kills a CI job before anything else on the host. `VITEST_MAX_WORKERS=4` matches vitest to the 4 cores; it would otherwise start 15 workers and starve its own tests.
- **Caps for all runners** (`ghrunners.slice`): 8 of the 16 cores, throttled from 4.5 GB and killed at 5 GB, no swap, and CPU weight 10 against the other services' 100. The disk's scheduler (mq-deadline) ignores IO weights, so IO has hard limits on `/`: 60 MB/s and 2,000 IOPS reading, 30 MB/s and 1,000 IOPS writing.
- **Disk.** Before each job, the hook refuses it when less than 8 GB is free on `/`, so a job can't fill the disk the host's other services build and run on.
- **Sandbox.** `/home` and `/root` show only the runner's own home, the rest of the file system is read-only, `/tmp` is private, `/srv`, `/etc/cloudflared` and the Docker and containerd sockets are hidden, other users' processes are invisible, and `sudo` cannot gain privileges. Jobs reach the internet, but not private networks, Docker's bridges or link-local addresses, which include the cloud's metadata service.
- **Local ports.** `firewall.nft` refuses the runner user's connections to this host's own addresses below the ephemeral range (32768), where the host's services listen: websites, databases, nginx. DNS to systemd-resolved on 127.0.0.53 stays open. Tests that start their own server on port 0 get a port in the ephemeral range and work. Listeners other users open in that range (an editor's remote server, containerd's streaming port) stay reachable as they are for any local user; they require their own tokens. The runners require `gh-runner-firewall.service`, so stopping it stops them.
- **Cleaning.** The hooks empty every checkout under the runner's `_work` before and after each job; the runner empties its temp directory itself. The pnpm store stays between jobs in `~/.local/share/pnpm` (`pnpm_config_store_dir` in the unit; pnpm would otherwise keep it in the job's temp directory), and so does `~/.cache`, so installs are warm. At 03:30 `prune.sh` empties the store past 2 GB and the caches past 1 GB, and deletes runner logs older than two weeks; it skips the day while a job runs.
- **Node.** `actions/setup-node` reads `engines.node` (24.x in both repositories) and finds Node in the tool cache, `~/toolcache`, seeded at install. It downloads only when a workflow asks for a version the cache does not hold.
- **Workflows.** CI in both repositories uses `runs-on: ${{ vars.CI_RUNNER || 'ubuntu-latest' }}` and skips the Actions cache for the pnpm store on a self-hosted runner. The Release workflows and Project board stay on `ubuntu-latest`: they hold write tokens, which should not share a long-lived host with pull request code, and together they use about 45 minutes a month.

## Moving CI back to GitHub's runners

Do this when Evergarden is down or busy, when the host's other work needs all of it, or before removing the runners. CI then counts against the free minutes again: about 4 to 5 minutes per gdgoc-web run and 1 per gdgoc-bot run.

```bash
for repo in gdgoc-web gdgoc-bot; do gh variable delete CI_RUNNER --repo gdgoc-ipb-university/$repo; done
```

Runs already queued for `evergarden` keep waiting for it (up to a day); cancel and re-run them. To return:

```bash
for repo in gdgoc-web gdgoc-bot; do gh variable set CI_RUNNER --repo gdgoc-ipb-university/$repo --body evergarden; done
```

## Day to day

On Evergarden:

```bash
sudo /usr/local/lib/gh-runner/setup.sh status   # units, memory and CPU, disk use
journalctl -u gh-runner@1 -f                     # a runner's log; jobs log on GitHub
sudo systemctl restart gh-runner@1               # waits up to 5 minutes for a running job
```

On GitHub, **Org settings → Actions → Runners** shows each runner idle, active or offline. The runners update themselves when GitHub releases a new version.

- **More runners:** register one as below with `register 3`; the slice keeps all of them inside one budget, so raise its caps only with room to spare for production.
- **New Node major** in `engines.node`: change `NODE_MAJOR` in `setup.sh` and run `install` again, or let `setup-node` download it on the first job.
- **New caps or units:** edit the files here, then run `install` again from a checkout while no job runs. It copies the units, reloads systemd and restarts the registered runners.
- **DNS resolvers changed:** run `install` again; a resolver on a private address gets its own `IPAddressAllow` drop-in.

## Install

The runner group exists since 24 November 2026; its id is in `gh api orgs/gdgoc-ipb-university/actions/runner-groups`. To create it again, as an org owner:

```bash
gh api -X POST orgs/gdgoc-ipb-university/actions/runner-groups -f name=ci -f visibility=selected \
  -F 'selected_repository_ids[]=1382070556' -F 'selected_repository_ids[]=1454649414' -F allows_public_repositories=false
```

On the host, from a copy of this directory:

```bash
sudo deploy/ci-runner/setup.sh install
```

It needs `nftables`, ICU (`libicu74` on Ubuntu 24.04), `curl` and `git`. Then register each runner from a machine where `gh` is signed in as an org owner. The registration token travels through the pipe and is never printed; the runner is named after the host's short name:

```bash
gh api -X POST orgs/gdgoc-ipb-university/actions/runners/registration-token --jq .token \
  | ssh evergarden-oci 'sudo /usr/local/lib/gh-runner/setup.sh register 1'
```

Finally set `CI_RUNNER` in both repositories as above.

## Removing

1. Move CI back to GitHub's runners (above).
2. Unregister the runners and delete the user, its home, the units and the firewall table:

   ```bash
   gh api -X POST orgs/gdgoc-ipb-university/actions/runners/remove-token --jq .token \
     | ssh evergarden-oci 'sudo /usr/local/lib/gh-runner/setup.sh remove'
   ```

3. Delete the runner group: `gh api -X DELETE orgs/gdgoc-ipb-university/actions/runner-groups/<id>`.
4. Check that `gh api orgs/gdgoc-ipb-university/actions/runners` lists none, and delete any runner left offline there.

## Limits

- **No Docker.** Workflows with `container:`, `services:` or Docker-based actions need GitHub's runners.
- **No private network access.** A job cannot reach production's services, Docker's networks or other hosts on the private network, and a test cannot connect to its own server on a fixed port below 32768.
- **Shared between jobs.** Jobs run as one user, so a job can leave files in the home (the store, the caches) for later jobs. Only members with write access start jobs, and they can already read the repositories' secrets, so this widens nobody's access; it is why workflows with write tokens stay on GitHub's runners.
- **Production first.** Under memory pressure CI is throttled, then killed; a killed job fails and needs a re-run.
