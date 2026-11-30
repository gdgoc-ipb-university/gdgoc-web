#!/usr/bin/env bash
# Deploys production's frontend from the release branch, on Mitya since 26 November 2026
# (ADR 0011, ADR 0016; the directory keeps the first host's name). Installed for the
# arisu user as ~/.local/bin/gdgoc-web-deploy; see README.md beside this file.
#
#   gdgoc-web-deploy                  deploy release's tip if it moved (the timer runs this every minute)
#   gdgoc-web-deploy deploy [COMMIT]  build and deploy COMMIT, by default release's tip, even if it is live
#   gdgoc-web-deploy rollback         switch to the build before the live one
#   gdgoc-web-deploy forward          switch to the build after the live one
#   gdgoc-web-deploy status           what is live, what is kept, what is held or failed
#
# A deploy unpacks the commit into its own directory under builds/, installs and builds it
# there while the live build keeps serving, pushes the Convex functions when anything they are
# built from (FUNCTION_PATHS) changed since the last push, switches the `current` link, restarts
# gdgoc-web.service and checks both hosts. A failed check switches back. This is the order
# `convex deploy --cmd 'pnpm build'` used on Vercel: build, push, go live.
#
# Rollback and forward only switch the link: they never push Convex functions. After either,
# or after deploying a commit that is not release's tip, the timer holds until release moves.
set -euo pipefail

# The GDGOC_WEB_* overrides exist for a trial run beside production (README.md).
ROOT=${GDGOC_WEB_ROOT:-$HOME/gdgoc-web-prod}
STATE=${XDG_STATE_HOME:-$HOME/.local/state}/gdgoc-web
WEB_ENV=${GDGOC_WEB_ENV:-$HOME/credentials/gdgoc-web/web.env}
CONVEX_ENV=$HOME/credentials/convex/gdgoc-web-prod.env
GITHUB_ENV_FILE=$HOME/credentials/gdgoc-web/github.env
# The repository is private: release is fetched over SSH with a read-only deploy key (README.md).
DEPLOY_KEY=$HOME/credentials/gdgoc-web/deploy-key
REPO_URL=git@github.com:gdgoc-ipb-university/gdgoc-web.git
GITHUB_REPO=gdgoc-ipb-university/gdgoc-web
BRANCH=release
SERVICE=${GDGOC_WEB_SERVICE:-gdgoc-web.service}
PORT=${GDGOC_WEB_PORT:-3320}
SITE_HOST=www.gdgocipb.com
LEAGUE_HOST=league.gdgocipb.com
# The host's name, for incident messages and GitHub deployments, so they name the machine to look at (#447).
HOST_LABEL=${GDGOC_WEB_HOST_LABEL:-$(uname -n)}
KEEP=3
HEALTH_TIMEOUT=90
# What the Convex functions are built from: convex/, the shared code it imports from src/lib/, and the
# lockfile. A change to any of them pushes the functions. convex/function-sources.test.ts fails when a
# function imports from a path not listed here (#445).
FUNCTION_PATHS=(convex src/lib pnpm-lock.yaml)
export npm_config_update_notifier=false

git_() { git --git-dir="$ROOT/repo.git" "$@"; }
short() { git_ log -1 --format='%h %s' "$1" 2>/dev/null || echo "${1:0:7}"; }

# The value of NAME in an env file, without quotes; empty when missing. Never printed.
env_value() {
  local value
  value=$(sed -n "s/^$1=//p" "$2" 2>/dev/null | tail -n 1)
  value=${value%\"}; value=${value#\"}; value=${value%\'}; value=${value#\'}
  printf '%s' "$value"
}

live_build() { readlink "$ROOT/current" 2>/dev/null || true; }
live_commit() { cat "$ROOT/current/.deploy-commit" 2>/dev/null || true; }

# Kept builds, oldest first; `finished` limits them to builds that have passed a health check.
builds() {
  local dir
  for dir in "$ROOT"/builds/*/; do
    [[ -d $dir ]] || continue
    [[ ${1:-} != finished || -f $dir.deploy-ok ]] && basename "$dir"
  done | sort
}

fetch() {
  if [[ ! -d "$ROOT/repo.git" ]]; then
    mkdir -p "$ROOT/builds"
    git init --quiet --bare "$ROOT/repo.git"
    git_ remote add origin "$REPO_URL"
    if [[ -f $DEPLOY_KEY ]]; then
      git_ config core.sshCommand "ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes"
    fi
  fi
  git_ fetch --quiet --no-tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
  git_ rev-parse "refs/remotes/origin/$BRANCH"
}

lock() {
  mkdir -p "$STATE"
  exec 9>"$STATE/deploy.lock"
  if [[ $1 == wait ]]; then
    flock -n 9 || { echo "waiting for the running deploy to finish"; flock -w 3600 9; }
  else
    flock -n 9
  fi
}

# One line in the Core Team's incident channel. The webhook URL stays out of argv and logs.
notify() {
  local url
  url=$(env_value INCIDENT_WEBHOOK_URL "$WEB_ENV")
  [[ -n $url ]] || { echo "no INCIDENT_WEBHOOK_URL in $WEB_ENV; not reported" >&2; return 0; }
  jq -n --arg content "$1" '{content: $content, allowed_mentions: {parse: []}}' |
    curl --silent --show-error --fail --max-time 15 --output /dev/null \
      -H 'Content-Type: application/json' --data @- -K <(printf 'url = "%s"\n' "$url") ||
    echo "could not post to the incident webhook" >&2
}

# GitHub deployments on the Production environment, when a token is installed (README.md).
# Best effort: GitHub being down never fails a deploy.
GH_DEPLOYMENT=
gh_api() {
  local token
  token=${GITHUB_DEPLOY_TOKEN:-$(env_value GITHUB_DEPLOY_TOKEN "$GITHUB_ENV_FILE")}
  [[ -n $token ]] || { cat >/dev/null; return 1; }
  curl --silent --show-error --fail --max-time 15 -X POST \
    -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28' \
    -K <(printf 'header = "Authorization: Bearer %s"\n' "$token") \
    --data @- "https://api.github.com/repos/$GITHUB_REPO$1"
}
gh_start() {
  GH_DEPLOYMENT=$(jq -n --arg ref "$1" --arg description "$2" \
    '{ref: $ref, environment: "Production", production_environment: true, auto_merge: false,
      required_contexts: [], description: $description}' |
    gh_api /deployments 2>/dev/null | jq -r '.id // empty') || GH_DEPLOYMENT=
  gh_status in_progress "$2"
}
gh_status() {
  [[ -n $GH_DEPLOYMENT ]] || return 0
  jq -n --arg state "$1" --arg description "${2:0:140}" --arg url "https://$SITE_HOST" \
    '{state: $state, description: $description, environment_url: $url}' |
    gh_api "/deployments/$GH_DEPLOYMENT/statuses" >/dev/null 2>&1 ||
    echo "could not record the GitHub deployment status" >&2
}

record() { printf '%s %s %s %s\n' "$(date -u +%FT%TZ)" "$1" "$2" "$3" >>"$STATE/deploys.log"; }

# After any change, the timer holds while release's tip is not what is live, so a rollback
# or a deploy of an older commit stays until release moves on.
update_hold() {
  local tip
  tip=$(git_ rev-parse "refs/remotes/origin/$BRANCH")
  if [[ $(live_commit) == "$tip" ]]; then
    rm -f "$STATE/hold"
  else
    echo "$tip" >"$STATE/hold"
    echo "holding: release's tip ${tip:0:7} is not live; the timer resumes when release moves"
  fi
}

healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) host path
  while ((SECONDS < deadline)); do
    sleep 2
    for check in "$SITE_HOST /" "$SITE_HOST /api/auth/get-session" "$LEAGUE_HOST /"; do
      read -r host path <<<"$check"
      curl --silent --fail --max-time 10 --output /dev/null -H "Host: $host" "http://127.0.0.1:$PORT$path" ||
        continue 2
    done
    return 0
  done
  echo "health check failed on 127.0.0.1:$PORT within ${HEALTH_TIMEOUT}s: $host$path" >&2
  systemctl --user --no-pager --lines=15 status "$SERVICE" >&2 || true
  return 1
}

switch_link() {
  ln -sfn "$1" "$ROOT/current.next"
  mv -T "$ROOT/current.next" "$ROOT/current"
}

# Points current at builds/$1 and restarts. On a failed check, switches back to what was
# live and restarts that. Returns 1 when the new build failed, 2 when the old one did too.
activate() {
  local previous
  previous=$(live_build)
  switch_link "builds/$1"
  systemctl --user restart "$SERVICE"
  if healthy; then
    touch "$ROOT/builds/$1/.deploy-ok"
    return 0
  fi
  [[ -n $previous ]] || return 2
  echo "switching back to $previous" >&2
  switch_link "$previous"
  systemctl --user restart "$SERVICE"
  healthy || return 2
  return 1
}

prune() {
  local live keep name
  live=$(basename "$(live_build)")
  keep=$(builds | tail -n "$KEEP")
  for name in $(builds); do
    [[ $name == "$live" ]] && continue
    grep -qxF "$name" <<<"$keep" && continue
    rm -rf "${ROOT:?}/builds/$name"
  done
}

# The units and this script are copied by hand (README.md); say so when a deploy ships new ones.
warn_on_changed_install() {
  local dir=$ROOT/current/deploy/evergarden unit
  [[ -d $dir ]] || return 0
  cmp --silent "$dir/deploy.sh" "$HOME/.local/bin/gdgoc-web-deploy" ||
    echo "deploy.sh in the live build differs from ~/.local/bin/gdgoc-web-deploy; reinstall it (deploy/evergarden/README.md)" >&2
  for unit in "$dir"/*.service "$dir"/*.timer; do
    cmp --silent "$unit" "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$(basename "$unit")" ||
      echo "$(basename "$unit") in the live build differs from the installed unit; reinstall it" >&2
  done
}

# Stops a deploy: removes its build, reports one line, and exits.
fail() {
  local commit=$1 build=$2 step=$3 live
  live=$(live_commit)
  [[ -n $build && $(basename "$(live_build)") != "$build" ]] && rm -rf "${ROOT:?}/builds/$build"
  echo "$commit" >"$STATE/failed"
  record failed "$commit" "$step"
  gh_status failure "Failed at $step"
  if [[ $step == "health check, and the previous build did not come back" ]]; then
    notify "Production deploy of \`${commit:0:7}\` failed its health check and the previous build did not come back: www.gdgocipb.com may be down. \`journalctl --user -u gdgoc-web-deploy\` as arisu on ${HOST_LABEL}."
  else
    notify "Production deploy of \`${commit:0:7}\` failed at $step; the site still serves \`${live:0:7}\`. \`journalctl --user -u gdgoc-web-deploy\` as arisu on ${HOST_LABEL}."
  fi
  echo "deploy of ${commit:0:7} failed at $step" >&2
  exit 1
}

needs_functions_push() {
  local pushed
  pushed=$(cat "$STATE/functions" 2>/dev/null || true)
  [[ -n $pushed ]] && git_ cat-file -e "$pushed^{commit}" 2>/dev/null || return 0
  ! git_ diff --quiet "$pushed" "$1" -- "${FUNCTION_PATHS[@]}"
}

push_functions() {
  local url key
  url=$(env_value CONVEX_SELF_HOSTED_URL "$CONVEX_ENV")
  key=$(env_value CONVEX_SELF_HOSTED_ADMIN_KEY "$CONVEX_ENV")
  [[ -n $url && -n $key ]] || { echo "CONVEX_SELF_HOSTED_URL or _ADMIN_KEY missing in $CONVEX_ENV" >&2; return 1; }
  # Never the Convex Cloud deployment: the self-hosted pair alone picks the target (ADR 0010).
  CONVEX_DEPLOYMENT='' CONVEX_DEPLOY_KEY='' CONVEX_SELF_HOSTED_URL=$url CONVEX_SELF_HOSTED_ADMIN_KEY=$key \
    pnpm exec convex deploy --message "release ${1:0:7}"
}

deploy() {
  local commit=$1 name dir live
  live=$(live_commit)
  name=$(date -u +%Y%m%dT%H%M%SZ)-${commit:0:12}
  dir=$ROOT/builds/$name
  echo "deploying $(short "$commit") (live: ${live:0:7})"
  gh_start "$commit" "${HOST_LABEL}, ${commit:0:7}"

  mkdir -p "$dir"
  git_ archive --format=tar "$commit" | tar -x -C "$dir"
  echo "$commit" >"$dir/.deploy-commit"
  ln -s "$WEB_ENV" "$dir/.env.production.local"
  # Next's build cache from the live build, when there is one, so the build starts warm.
  if [[ -d $ROOT/current/.next/cache ]]; then
    mkdir -p "$dir/.next" && cp -a "$ROOT/current/.next/cache" "$dir/.next/" || true
  fi

  cd "$dir"
  # devDependencies are needed to build; CI=true lets pnpm recreate node_modules without asking.
  (unset NODE_ENV; CI=true pnpm install --frozen-lockfile --reporter=append-only) || fail "$commit" "$name" "install"
  # The scope is its own unit, so its output goes through cat to stay in this service's log.
  systemd-run --user --scope --quiet -p MemoryMax=3500M -p MemorySwapMax=0 \
    env -u NODE_ENV NODE_OPTIONS=--max-old-space-size=2560 NEXT_TELEMETRY_DISABLED=1 pnpm exec next build 2>&1 | cat ||
    fail "$commit" "$name" "next build"

  if needs_functions_push "$commit"; then
    echo "${FUNCTION_PATHS[*]} changed since $(cut -c1-7 "$STATE/functions" 2>/dev/null || echo 'an unknown push'); pushing functions"
    push_functions "$commit" || fail "$commit" "$name" "Convex functions push"
    echo "$commit" >"$STATE/functions"
  else
    echo "no change in ${FUNCTION_PATHS[*]}; functions stay as they are"
  fi
  cd "$ROOT"

  local status=0
  activate "$name" || status=$?
  case $status in
    1) fail "$commit" "$name" "health check" ;;
    2) fail "$commit" "$name" "health check, and the previous build did not come back" ;;
  esac

  [[ $(cat "$STATE/failed" 2>/dev/null) == "$commit" ]] && rm -f "$STATE/failed"
  record deployed "$commit" "$name"
  gh_status success "Live on ${HOST_LABEL}"
  update_hold
  prune
  echo "deployed $(short "$commit") as builds/$name"
  warn_on_changed_install
}

# Switches to the finished build before (-1) or after (+1) the live one. No Convex push.
step() {
  local offset=$1 live builds i target commit status=0
  live=$(basename "$(live_build)")
  mapfile -t builds < <(builds finished)
  target=
  for i in "${!builds[@]}"; do
    [[ ${builds[$i]} == "$live" ]] || continue
    ((i + offset >= 0 && i + offset < ${#builds[@]})) && target=${builds[$((i + offset))]}
  done
  [[ -n $target ]] || { echo "no finished build $([[ $offset == -1 ]] && echo before || echo after) $live; kept: ${builds[*]:-none}" >&2; exit 1; }
  commit=$(cat "$ROOT/builds/$target/.deploy-commit")
  echo "switching from $live to $target ($(short "$commit"))"
  gh_start "$commit" "${HOST_LABEL}, ${commit:0:7} ($2)"
  activate "$target" || status=$?
  if ((status)); then
    record "$2-failed" "$commit" "$target"
    gh_status failure "$2 failed its health check"
    notify "Production $2 to \`${commit:0:7}\` failed its health check$([[ $status == 2 ]] && echo ', and the previous build did not come back: www.gdgocipb.com may be down'). \`journalctl --user -u gdgoc-web-deploy\` as arisu on ${HOST_LABEL}."
    exit 1
  fi
  record "$2" "$commit" "$target"
  gh_status success "Live on ${HOST_LABEL} ($2)"
  update_hold
  echo "live: $(short "$commit") (functions stay at $(cut -c1-7 "$STATE/functions" 2>/dev/null || echo unknown))"
}

status() {
  local name
  echo "live:      $(live_build) $(short "$(live_commit)")"
  echo "release:   $(short "$(git_ rev-parse "refs/remotes/origin/$BRANCH" 2>/dev/null)")"
  echo "functions: $(short "$(cat "$STATE/functions" 2>/dev/null)")"
  [[ -f $STATE/hold ]] && echo "hold:      until release moves past $(cut -c1-7 "$STATE/hold")"
  [[ -f $STATE/failed ]] && echo "failed:    $(short "$(cat "$STATE/failed")") (the timer skips it)"
  echo "kept builds:"
  for name in $(builds); do
    printf '  %s %s\n' "$name" "$([[ -f $ROOT/builds/$name/.deploy-ok ]] || echo '(unfinished)')"
  done
  echo "recent:"
  tail -n 5 "$STATE/deploys.log" 2>/dev/null | sed 's/^/  /'
}

main() {
  local tip commit
  case ${1:-auto} in
    auto)
      lock now || exit 0
      tip=$(fetch)
      [[ $tip == "$(live_commit)" ]] && exit 0
      [[ $tip == "$(cat "$STATE/hold" 2>/dev/null)" ]] && exit 0
      [[ $tip == "$(cat "$STATE/failed" 2>/dev/null)" ]] && exit 0
      rm -f "$STATE/hold"
      deploy "$tip"
      ;;
    deploy)
      lock wait
      tip=$(fetch)
      commit=$(git_ rev-parse --verify --quiet "${2:-$tip}^{commit}") || { echo "unknown commit: $2" >&2; exit 1; }
      git_ merge-base --is-ancestor "$commit" "$tip" || { echo "${commit:0:7} is not on $BRANCH" >&2; exit 1; }
      deploy "$commit"
      ;;
    rollback) lock wait; fetch >/dev/null; step -1 rollback ;;
    forward) lock wait; fetch >/dev/null; step 1 forward ;;
    status) status ;;
    *) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
}

main "$@"
