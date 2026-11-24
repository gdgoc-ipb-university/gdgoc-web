#!/usr/bin/env bash
# Runs as gh-runner before and after every job (ACTIONS_RUNNER_HOOK_JOB_STARTED and
# ACTIONS_RUNNER_HOOK_JOB_COMPLETED in gh-runner@.service). Empties this runner's
# checkouts, so no files, node_modules or build output pass from one job to the next,
# including those of a job that was killed. The runner empties its temp directory itself;
# the pnpm store and caches outside the workspace are kept and bounded by prune.sh.
set -euo pipefail
shopt -s nullglob

workspace=${GITHUB_WORKSPACE:?}
work=$(dirname "$(dirname "$workspace")")
case $work in
  "$HOME"/runner-*/_work) ;;
  *) echo "job-hook: unexpected workspace $workspace, leaving it alone" >&2; exit 1 ;;
esac

# _work/<repository>/<repository> is a checkout; _work/_actions, _temp and _tool are the runner's.
for checkout in "$work"/*/*/; do
  case $checkout in "$work"/_*) continue ;; esac
  find "$checkout" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
done
echo "job-hook: emptied the checkouts under $work"
