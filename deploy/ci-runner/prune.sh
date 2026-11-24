#!/usr/bin/env bash
# Runs as gh-runner once a day (gh-runner-prune.timer). Keeps what jobs leave in the
# runner's home under fixed limits: the next job after a reset downloads again, which
# costs seconds. Skips the day while a job runs, so no job loses its store mid-install.
set -euo pipefail
cd "$HOME"

if pgrep -u "$(id -u)" -f Runner.Worker >/dev/null; then
  echo "prune: a job is running; trying again tomorrow"
  exit 0
fi

# Empties a directory once it passes its limit in MB.
limit() {
  local dir=$1 max=$2 used
  [ -d "$dir" ] || return 0
  used=$(du -sm "$dir" | cut -f1)
  if [ "$used" -gt "$max" ]; then
    echo "prune: $dir is $used MB, over $max MB; emptying it"
    find "$dir" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
  else
    echo "prune: $dir is $used MB of $max MB"
  fi
}

limit .local/share/pnpm 2048 # pnpm's content-addressed store
limit .cache 1024            # ESLint, TypeScript and other caches kept by the workflows
limit setup-pnpm 256         # pnpm itself, if a workflow installs it at the default place
limit .trash 0               # old checkouts, if gh-runner-trash.service fell behind

# Runner logs older than two weeks.
find runner-*/_diag -type f -mtime +14 -delete 2>/dev/null || true
