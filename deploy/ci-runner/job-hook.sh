#!/usr/bin/env bash
# Runs as gh-runner before every job (installed as job-started.sh) and after it
# (job-completed.sh); see ACTIONS_RUNNER_HOOK_JOB_* in gh-runner@.service. Moves this
# runner's checkouts into ~/.trash, so no files, node_modules or build output pass from one
# job to the next, including those of a job that was killed. A rename is instant;
# gh-runner-trash.path deletes the trash afterwards, so the job doesn't wait for it. Before
# a job it also refuses to start when the disk is nearly full, to keep room for production.
# The runner empties its temp directory itself; the pnpm store and caches outside the
# workspace are bounded by prune.sh.
set -euo pipefail
shopt -s nullglob

MIN_FREE_GB=8

workspace=${GITHUB_WORKSPACE:?}
work=$(dirname "$(dirname "$workspace")")
case $work in
  "$HOME"/runner-*/_work) ;;
  *) echo "job-hook: unexpected workspace $workspace, leaving it alone" >&2; exit 1 ;;
esac

# _work/<repository>/<repository> is a checkout; _work/_actions, _temp and _tool are the runner's.
trash=$HOME/.trash
mkdir -p "$trash"
for checkout in "$work"/*/*/; do
  case $checkout in "$work"/_*) continue ;; esac
  checkout=${checkout%/}
  mv -- "$checkout" "$(mktemp -d "$trash/$(basename "$checkout").XXXXXX")/"
  mkdir -- "$checkout"
done
echo "job-hook: emptied the checkouts under $work"

if [ "$(basename "$0")" = job-started.sh ]; then
  free_gb=$(df -B1G --output=avail "$HOME" | tail -1 | tr -d ' ')
  if [ "$free_gb" -lt "$MIN_FREE_GB" ]; then
    echo "::error::Only $free_gb GB free on the runner's host, under $MIN_FREE_GB GB; refusing the job to keep room for production."
    exit 1
  fi
  echo "job-hook: $free_gb GB free"
fi
