#!/usr/bin/env bash
# Deploys gdgoc-web's frontend from one branch: production from release, on aws-dev since 27 December 2026
# (ADR 0029), and staging from main, on Tsukuru (#465). The directory keeps the first host's name.
# Installed as ~/.local/bin/gdgoc-web-deploy; see README.md beside this file.
#
#   gdgoc-web-deploy                  deploy the branch's tip if it moved (the timer runs this every minute)
#   gdgoc-web-deploy deploy [COMMIT]  build and deploy COMMIT, by default the branch's tip, even if it is live
#   gdgoc-web-deploy rollback         switch to the build before the live one
#   gdgoc-web-deploy forward          switch to the build after the live one
#   gdgoc-web-deploy status           what is live, what is kept, what is held or failed
#   gdgoc-web-deploy config           the settings this host deploys with; deploys nothing
#   gdgoc-web-deploy ship COMMIT      deploy COMMIT here unless it is live, then write its build to stdout for the
#                                     host that has this one as GDGOC_WEB_BUILD_HOST (over SSH, a forced command)
#
# A host's settings come from ~/.config/gdgoc-web/deploy.env; without one, they are production's (README.md).
# A deploy unpacks the commit into its own directory under builds/, installs and builds it
# there while the live build keeps serving, switches the `current` link, restarts gdgoc-web.service
# and checks both hosts. A failed check switches back. The build is for one backend (GDGOC_WEB_BACKEND):
# Elysia's, the default since the 16 December 2026 switch (ADR 0026), is built as prepare-cutover.sh
# builds it and never pushes Convex functions. Convex's pushes the functions when anything they are built
# from (FUNCTION_PATHS) changed since the last push, before going live, the order `convex deploy --cmd
# 'pnpm build'` used on Vercel. A deploy never changes the live build's backend: gdgoc-api's
# tools/cutover/web.sh does that.
#
# Rollback and forward only switch the link, between builds of the host's backend: they never push Convex
# functions. After either, or after deploying a commit that is not the branch's tip, the timer holds until
# the branch moves.
set -euo pipefail

# The value of NAME in an env file, without quotes; empty when missing. Never printed.
env_value() {
  local value
  value=$(sed -n "s/^$1=//p" "$2" 2>/dev/null | tail -n 1)
  value=${value%\"}; value=${value#\"}; value=${value%\'}; value=${value#\'}
  printf '%s' "$value"
}

# A setting: GDGOC_WEB_<NAME> from the environment, else from the host's config file, else DEFAULT,
# which is production's. The file is read, never sourced; a leading ~/ or $HOME/ means the home directory.
CONFIG=${GDGOC_WEB_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/gdgoc-web/deploy.env}
setting() {
  local name=GDGOC_WEB_$1 value
  value=${!name:-$(env_value "$name" "$CONFIG")}
  value=${value:-$2}
  case $value in
    '~/'*) value=$HOME/${value#'~/'} ;;
    '$HOME/'*) value=$HOME/${value#'$HOME/'} ;;
  esac
  printf '%s' "$value"
}

ROOT=$(setting ROOT "$HOME/gdgoc-web-prod")
STATE=${XDG_STATE_HOME:-$HOME/.local/state}/gdgoc-web
WEB_ENV=$(setting ENV "$HOME/credentials/gdgoc-web/web.env")
ANALYTICS_ENV=$(setting ANALYTICS_ENV "$HOME/credentials/gdgoc-web/analytics.env")
# How the Convex functions are pushed. self-hosted: the CONVEX_SELF_HOSTED_* pair in CONVEX_ENV (production,
# ADR 0010). cloud-dev: a Convex Cloud development deploy key, CONVEX_DEPLOY_KEY=dev:…, in CONVEX_ENV (staging).
CONVEX_PUSH=$(setting CONVEX_PUSH self-hosted)
CONVEX_ENV=$(setting CONVEX_ENV "$HOME/credentials/convex/gdgoc-web-prod.env")
GITHUB_ENV_FILE=$HOME/credentials/gdgoc-web/github.env
# The repository is private: the branch is fetched over SSH with a read-only deploy key (README.md).
DEPLOY_KEY=$HOME/credentials/gdgoc-web/deploy-key
REPO_URL=git@github.com:gdgoc-ipb-university/gdgoc-web.git
GITHUB_REPO=gdgoc-ipb-university/gdgoc-web
BRANCH=$(setting BRANCH release)
SERVICE=$(setting SERVICE gdgoc-web.service)
PORT=$(setting PORT 3320)
SITE_HOST=$(setting SITE_HOST www.gdgocipb.com)
LEAGUE_HOST=$(setting LEAGUE_HOST league.gdgocipb.com)
# The GitHub deployment environment, which also opens each incident message: Production or Staging.
ENVIRONMENT=$(setting ENVIRONMENT Production)
# The backend the frontend is built for: elysia (gdgoc-api, at API_URL) or convex (ADR 0025, ADR 0026).
BACKEND=$(setting BACKEND elysia)
API_URL=$(setting API_URL "https://api.${SITE_HOST#www.}")
# Where an Elysia build is made: local, or the user@host that builds it, serves it as the standby and ships it
# here (ADR 0029).
BUILD_HOST=$(setting BUILD_HOST local)
# Where this host's units sit in the repository, for the warning when a deploy ships new ones.
UNITS=$(setting UNITS deploy/evergarden)
# The host's name, for incident messages and GitHub deployments, so they name the machine to look at (#447).
HOST_LABEL=$(setting HOST_LABEL "$(uname -n)")
DEPLOY_USER=$(id -un)
KEEP=3
HEALTH_TIMEOUT=90
# What the Convex functions are built from: convex/, the shared code it imports from src/lib/, and the
# lockfile. A change to any of them pushes the functions. convex/function-sources.test.ts fails when a
# function imports from a path not listed here (#445).
FUNCTION_PATHS=(convex src/lib pnpm-lock.yaml)
export npm_config_update_notifier=false

git_() { git --git-dir="$ROOT/repo.git" "$@"; }
short() { git_ log -1 --format='%h %s' "$1" 2>/dev/null || echo "${1:0:7}"; }

live_build() { readlink "$ROOT/current" 2>/dev/null || true; }
live_commit() { cat "$ROOT/current/.deploy-commit" 2>/dev/null || true; }
# A build's backend, from the .backend file this script and prepare-cutover.sh write; older builds are Convex's.
backend_of() {
  local backend
  backend=$(cat "$1/.backend" 2>/dev/null || true)
  printf '%s' "${backend:-convex}"
}

# Kept builds, oldest first by when each was unpacked (its .deploy-commit), since the cutover pair's names
# carry no time. `finished` limits them to builds that have passed a health check; a second argument, to
# builds for that backend.
builds() {
  local dir
  for dir in "$ROOT"/builds/*/; do
    [[ -d $dir ]] || continue
    [[ ${1:-} != finished || -f $dir.deploy-ok ]] || continue
    [[ -z ${2:-} || $(backend_of "$dir") == "$2" ]] || continue
    printf '%s %s\n' "$(stat -c %Y "$dir.deploy-commit" 2>/dev/null || echo 0)" "$(basename "$dir")"
  done | sort -k1,1n -k2,2 | cut -d' ' -f2
}

# Half of the cutover pair, <sha>-convex and <sha>-elysia from prepare-cutover.sh: gdgoc-api's
# tools/cutover/web.sh needs both to switch back to Convex, so pruning leaves them to an operator.
cutover_pair() {
  [[ $1 =~ ^([0-9a-f]{40})-(convex|elysia)$ ]] &&
    [[ -d $ROOT/builds/${BASH_REMATCH[1]}-convex && -d $ROOT/builds/${BASH_REMATCH[1]}-elysia ]]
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

# GitHub deployments on the ENVIRONMENT environment, when a token is installed (README.md).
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
  GH_DEPLOYMENT=$(jq -n --arg ref "$1" --arg description "$2" --arg environment "$ENVIRONMENT" \
    '{ref: $ref, environment: $environment, production_environment: ($environment == "Production"), auto_merge: false,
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

# After any change, the timer holds while the branch's tip is not what is live, so a rollback
# or a deploy of an older commit stays until the branch moves on.
update_hold() {
  local tip
  tip=$(git_ rev-parse "refs/remotes/origin/$BRANCH")
  if [[ $(live_commit) == "$tip" ]]; then
    rm -f "$STATE/hold"
  else
    echo "$tip" >"$STATE/hold"
    echo "holding: $BRANCH's tip ${tip:0:7} is not live; the timer resumes when $BRANCH moves"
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

# Keeps the newest KEEP builds besides the cutover pair, the pair, the live build and $1, the one live
# before this deploy.
prune() {
  local previous=$1 live keep name
  live=$(basename "$(live_build)")
  keep=$(for name in $(builds); do cutover_pair "$name" || echo "$name"; done | tail -n "$KEEP")
  for name in $(builds); do
    [[ $name == "$live" || $name == "$previous" ]] && continue
    cutover_pair "$name" && continue
    grep -qxF "$name" <<<"$keep" && continue
    rm -rf "${ROOT:?}/builds/$name"
  done
}

# The units, this script and a host's deploy.env are copied by hand (README.md); say so when a deploy
# ships new ones.
warn_on_changed_install() {
  local dir=$ROOT/current/deploy/evergarden units=$ROOT/current/$UNITS unit
  [[ -d $dir ]] || return 0
  cmp --silent "$dir/deploy.sh" "$HOME/.local/bin/gdgoc-web-deploy" ||
    echo "deploy.sh in the live build differs from ~/.local/bin/gdgoc-web-deploy; reinstall it (deploy/evergarden/README.md)" >&2
  for unit in "$units"/*.service "$units"/*.timer; do
    cmp --silent "$unit" "${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/$(basename "$unit")" ||
      echo "$(basename "$unit") in the live build differs from the installed unit; reinstall it" >&2
  done
  if [[ -f $units/deploy.env ]]; then
    cmp --silent "$units/deploy.env" "$CONFIG" || echo "deploy.env in the live build differs from $CONFIG; reinstall it" >&2
  fi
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
    notify "$ENVIRONMENT deploy of \`${commit:0:7}\` failed its health check and the previous build did not come back: $SITE_HOST may be down. \`journalctl --user -u gdgoc-web-deploy\` as $DEPLOY_USER on ${HOST_LABEL}."
  else
    notify "$ENVIRONMENT deploy of \`${commit:0:7}\` failed at $step; the site still serves \`${live:0:7}\`. \`journalctl --user -u gdgoc-web-deploy\` as $DEPLOY_USER on ${HOST_LABEL}."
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

# A development deploy key is dev:<deployment>|<secret>, and acts on that one deployment only.
is_dev_deploy_key() { [[ $1 == dev:?*'|'?* ]]; }

push_functions() {
  local url key
  case $CONVEX_PUSH in
    self-hosted)
      url=$(env_value CONVEX_SELF_HOSTED_URL "$CONVEX_ENV")
      key=$(env_value CONVEX_SELF_HOSTED_ADMIN_KEY "$CONVEX_ENV")
      [[ -n $url && -n $key ]] || { echo "CONVEX_SELF_HOSTED_URL or _ADMIN_KEY missing in $CONVEX_ENV" >&2; return 1; }
      # Never the Convex Cloud deployment: the self-hosted pair alone picks the target (ADR 0010).
      CONVEX_DEPLOYMENT='' CONVEX_DEPLOY_KEY='' CONVEX_SELF_HOSTED_URL=$url CONVEX_SELF_HOSTED_ADMIN_KEY=$key \
        pnpm exec convex deploy --message "$BRANCH ${1:0:7}"
      ;;
    cloud-dev)
      key=$(env_value CONVEX_DEPLOY_KEY "$CONVEX_ENV")
      is_dev_deploy_key "$key" ||
        { echo "CONVEX_DEPLOY_KEY in $CONVEX_ENV is missing or not a development deploy key (dev:…)" >&2; return 1; }
      # The key alone picks the target: the Convex Cloud development deployment it was made for (#465).
      CONVEX_DEPLOYMENT='' CONVEX_SELF_HOSTED_URL='' CONVEX_SELF_HOSTED_ADMIN_KEY='' CONVEX_DEPLOY_KEY=$key \
        pnpm exec convex deploy --message "$BRANCH ${1:0:7}"
      ;;
  esac
}

# The Elysia build's environment, as prepare-cutover.sh builds it: only the backend, the API's origin and the
# four public origins and optional website IDs, read as data so no private value reaches the build.
elysia_env() {
  local name value
  ELYSIA_ENV=(env -i "HOME=$HOME" "PATH=$PATH" NEXT_PUBLIC_BACKEND=elysia "NEXT_PUBLIC_API_URL=$API_URL")
  for name in NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_LEAGUE_URL NEXT_PUBLIC_CONVEX_URL NEXT_PUBLIC_CONVEX_SITE_URL; do
    value=$(env_value "$name" "$WEB_ENV")
    [[ -n $value ]] || { echo "no $name in $WEB_ENV" >&2; return 1; }
    ELYSIA_ENV+=("$name=$value")
  done
  if [[ -r $ANALYTICS_ENV ]]; then
    for name in NEXT_PUBLIC_ANALYTICS_WWW_ID NEXT_PUBLIC_ANALYTICS_LEAGUE_ID; do
      value=$(env_value "$name" "$ANALYTICS_ENV")
      if [[ -n $value ]]; then ELYSIA_ENV+=("$name=$value"); fi
    done
  fi
}

deploy() {
  local commit=$1 name dir live previous build
  live=$(live_commit)
  previous=$(live_build)
  name=$(date -u +%Y%m%dT%H%M%SZ)-${commit:0:12}
  dir=$ROOT/builds/$name
  echo "deploying $(short "$commit") for $BACKEND (live: ${live:0:7})"

  # Switching backends is gdgoc-api's tools/cutover/web.sh's alone, and after it the Convex functions are frozen.
  if [[ -n $previous && $(backend_of "$ROOT/current") != "$BACKEND" ]]; then
    fail "$commit" "" "the backend check: the live build is for $(backend_of "$ROOT/current"), GDGOC_WEB_BACKEND is $BACKEND"
  fi
  if [[ $BACKEND == convex && $(cat "$STATE/functions" 2>/dev/null) == frozen ]]; then
    fail "$commit" "" "the functions check: the Convex functions are frozen since the switch to Elysia"
  fi
  if [[ $BACKEND == elysia ]]; then
    elysia_env || fail "$commit" "" "the Elysia build settings"
    build=("${ELYSIA_ENV[@]}")
  else
    build=(env -u NODE_ENV)
  fi
  gh_start "$commit" "${HOST_LABEL}, ${commit:0:7}"

  mkdir -p "$dir"
  git_ archive --format=tar "$commit" | tar -x -C "$dir"
  echo "$commit" >"$dir/.deploy-commit"
  echo "$BACKEND" >"$dir/.backend"
  # A Convex build reads the public settings, and its server the private ones, from web.env. An Elysia build
  # has no env file: its server's come from gdgoc-web.service, as for the cutover pair (README.md).
  if [[ $BACKEND == convex ]]; then
    ln -s "$WEB_ENV" "$dir/.env.production.local"
  fi
  # Next's build cache from the live build, when there is one, so the build starts warm.
  if [[ -d $ROOT/current/.next/cache ]]; then
    mkdir -p "$dir/.next" && cp -a "$ROOT/current/.next/cache" "$dir/.next/" || true
  fi

  cd "$dir"
  # devDependencies are needed to build; CI=true lets pnpm recreate node_modules without asking.
  (unset NODE_ENV; CI=true pnpm install --frozen-lockfile --reporter=append-only) || fail "$commit" "$name" "install"
  if [[ $BUILD_HOST == local ]]; then
    # The scope is its own unit, so its output goes through cat to stay in this service's log.
    systemd-run --user --scope --quiet -p MemoryMax=3500M -p MemorySwapMax=0 \
      "${build[@]}" NODE_OPTIONS=--max-old-space-size=2560 NEXT_TELEMETRY_DISABLED=1 pnpm exec next build 2>&1 | cat ||
      fail "$commit" "$name" "next build"
  else
    # .next runs on any architecture; the packages beside it were installed for this host's above.
    ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 "$BUILD_HOST" "$commit" </dev/null |
      tar -xzf - -C "$dir" ||
      fail "$commit" "$name" "the build on $BUILD_HOST"
  fi

  if [[ $BACKEND == elysia ]]; then
    # The compiled auth route must forward to the API, with no public setting at run time (prepare-cutover.sh).
    env -i "HOME=$HOME" "PATH=$PATH" node deploy/evergarden/verify-cutover.mjs "$API_URL" </dev/null ||
      fail "$commit" "$name" "the auth route probe"
    echo "backend elysia: the Convex functions stay as they are ($(cat "$STATE/functions" 2>/dev/null || echo unknown))"
  elif needs_functions_push "$commit"; then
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
  prune "$(basename "$previous")"
  echo "deployed $(short "$commit") as builds/$name"
  warn_on_changed_install
}

# The other end of BUILD_HOST: this host goes live with the commit first, so a build that fails its health check
# here never reaches production. Only the archive goes to stdout.
ship() {
  local commit=$1 tip
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "ship takes a full commit" >&2; exit 2; }
  {
    lock wait
    tip=$(fetch)
    git_ merge-base --is-ancestor "$commit" "$tip" || { echo "${commit:0:7} is not on $BRANCH"; exit 1; }
    [[ $(live_commit) == "$commit" ]] || deploy "$commit"
  } >&2
  tar -C "$ROOT/current/" --exclude=.next/cache -czf - .next
}

# Switches to the finished build for this host's backend before (-1) or after (+1) the live one. No Convex push.
step() {
  local offset=$1 live builds i target commit status=0
  live=$(basename "$(live_build)")
  mapfile -t builds < <(builds finished "$BACKEND")
  target=
  for i in "${!builds[@]}"; do
    [[ ${builds[$i]} == "$live" ]] || continue
    ((i + offset >= 0 && i + offset < ${#builds[@]})) && target=${builds[$((i + offset))]}
  done
  [[ -n $target ]] || { echo "no finished $BACKEND build $([[ $offset == -1 ]] && echo before || echo after) $live; kept: ${builds[*]:-none}" >&2; exit 1; }
  commit=$(cat "$ROOT/builds/$target/.deploy-commit")
  echo "switching from $live to $target ($(short "$commit"))"
  gh_start "$commit" "${HOST_LABEL}, ${commit:0:7} ($2)"
  activate "$target" || status=$?
  if ((status)); then
    record "$2-failed" "$commit" "$target"
    gh_status failure "$2 failed its health check"
    notify "$ENVIRONMENT $2 to \`${commit:0:7}\` failed its health check$([[ $status == 2 ]] && echo ", and the previous build did not come back: $SITE_HOST may be down"). \`journalctl --user -u gdgoc-web-deploy\` as $DEPLOY_USER on ${HOST_LABEL}."
    exit 1
  fi
  record "$2" "$commit" "$target"
  gh_status success "Live on ${HOST_LABEL} ($2)"
  update_hold
  echo "live: $(short "$commit") (functions stay at $(cut -c1-7 "$STATE/functions" 2>/dev/null || echo unknown))"
}

status() {
  local name
  echo "live:      $(live_build) $(short "$(live_commit)"), for $(backend_of "$ROOT/current")"
  echo "backend:   $BACKEND"
  printf '%-10s %s\n' "$BRANCH:" "$(short "$(git_ rev-parse "refs/remotes/origin/$BRANCH" 2>/dev/null)")"
  echo "functions: $(short "$(cat "$STATE/functions" 2>/dev/null)")"
  [[ -f $STATE/hold ]] && echo "hold:      until $BRANCH moves past $(cut -c1-7 "$STATE/hold")"
  [[ -f $STATE/failed ]] && echo "failed:    $(short "$(cat "$STATE/failed")") (the timer skips it)"
  echo "kept builds:"
  for name in $(builds); do
    printf '  %s %s\n' "$name" "$([[ -f $ROOT/builds/$name/.deploy-ok ]] || echo '(unfinished)')"
  done
  echo "recent:"
  tail -n 5 "$STATE/deploys.log" 2>/dev/null | sed 's/^/  /'
}

have() { [[ -n $1 ]] && echo set || echo missing; }

# What this host deploys and with which credentials, without deploying. Names a deployment, never a secret.
show_config() {
  local key convex
  if [[ $CONVEX_PUSH == self-hosted ]]; then
    key=$(env_value CONVEX_SELF_HOSTED_URL "$CONVEX_ENV")
    convex="self-hosted ${key:-(no CONVEX_SELF_HOSTED_URL)}, admin key $(have "$(env_value CONVEX_SELF_HOSTED_ADMIN_KEY "$CONVEX_ENV")")"
  else
    key=$(env_value CONVEX_DEPLOY_KEY "$CONVEX_ENV")
    if is_dev_deploy_key "$key"; then key=${key%%|*}; convex="cloud-dev ${key#dev:}"; else convex="cloud-dev, no development deploy key"; fi
  fi
  printf '%-12s %s\n' \
    config: "$CONFIG$([[ -f $CONFIG ]] || echo ' (none: production defaults)')" \
    branch: "$BRANCH" \
    environment: "$ENVIRONMENT, as $DEPLOY_USER on $HOST_LABEL" \
    root: "$ROOT" \
    state: "$STATE" \
    service: "$SERVICE on 127.0.0.1:$PORT" \
    backend: "$BACKEND$([[ $BACKEND == elysia ]] && echo ", API $API_URL, never pushes Convex functions")" \
    builds: "$BUILD_HOST" \
    checks: "$SITE_HOST/ $SITE_HOST/api/auth/get-session $LEAGUE_HOST/" \
    web.env: "$WEB_ENV, INCIDENT_WEBHOOK_URL $(have "$(env_value INCIDENT_WEBHOOK_URL "$WEB_ENV")")" \
    convex: "$convex, from $CONVEX_ENV" \
    units: "$UNITS" \
    deploy-key: "$DEPLOY_KEY$([[ -f $DEPLOY_KEY ]] || echo ' (missing)')" \
    github: "token $(have "${GITHUB_DEPLOY_TOKEN:-$(env_value GITHUB_DEPLOY_TOKEN "$GITHUB_ENV_FILE")}")"
}

main() {
  local tip commit
  [[ $CONVEX_PUSH == self-hosted || $CONVEX_PUSH == cloud-dev ]] ||
    { echo "GDGOC_WEB_CONVEX_PUSH is self-hosted or cloud-dev, not \"$CONVEX_PUSH\"" >&2; exit 2; }
  [[ $BACKEND == elysia || $BACKEND == convex ]] ||
    { echo "GDGOC_WEB_BACKEND is elysia or convex, not \"$BACKEND\"" >&2; exit 2; }
  [[ $BUILD_HOST == local || $BACKEND == elysia ]] ||
    { echo "GDGOC_WEB_BUILD_HOST makes Elysia builds only" >&2; exit 2; }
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
    ship) ship "${SSH_ORIGINAL_COMMAND:-${2:-}}" ;;
    rollback) lock wait; fetch >/dev/null; step -1 rollback ;;
    forward) lock wait; fetch >/dev/null; step 1 forward ;;
    status) status ;;
    config) show_config ;;
    *) sed -n '2,27p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
}

main "$@"
