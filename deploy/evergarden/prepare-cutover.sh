#!/usr/bin/env bash
# Prepare only. Run under the operator's offline, memory-capped scope (README.md).
set -euo pipefail
umask 077
[[ $HOME == /* && $HOME != *:* && -z ${!GDGOC_WEB_*} &&
   ${XDG_STATE_HOME:-$HOME/.local/state} == "$HOME/.local/state" &&
   ${XDG_CONFIG_HOME:-$HOME/.config} == "$HOME/.config" ]] || {
  echo 'Require the default deploy paths and no GDGOC_WEB_* overrides' >&2; exit 1;
}

# Start clean before invoking even Git or parsing the credentials file.
exec /usr/bin/env -i HOME="$HOME" PATH="$HOME/.nvm/versions/node/v24.20.0/bin:/usr/local/bin:/usr/bin:/bin" \
  /bin/bash -p -s -- "$0" "$@" <<'CUTOVER'
set -euo pipefail
umask 077
die() { echo "$1" >&2; exit 1; }
absent() { [[ ! -e $1 && ! -L $1 ]] || die "Unexpected path: $1"; }
regular() { [[ -f $1 && ! -L $1 ]] || die "Expected regular file: $1"; }

[[ $# == 3 && $2 =~ ^(staging|production)$ && $3 =~ ^[0-9a-f]{40}$ ]] ||
  die 'Usage: bash deploy/evergarden/prepare-cutover.sh staging|production FULL_LOWERCASE_WEB_SHA'
script=$(realpath -e -- "$1")
here=${script%/*}
target=$2
sha=$3
state=$HOME/.local/state/gdgoc-web
mkdir -p "$state"
[[ ! -L $state/deploy.lock ]] || die 'Invalid deploy lock'
exec 9>>"$state/deploy.lock"
flock -n 9 || die 'Deploy lock busy'

config=$HOME/.config/gdgoc-web/deploy.env
if [[ $target == staging ]]; then
  regular "$config"
  cmp -s "$config" "$here/staging/deploy.env" || die 'Wrong staging deploy settings'
  root=$HOME/gdgoc-web-staging
  branch=main
  domain=gdgocipb.space
  convex=https://proficient-bandicoot-256.convex.cloud
  auth=https://proficient-bandicoot-256.convex.site
else
  absent "$config"
  root=$HOME/gdgoc-web-prod
  branch=release
  domain=gdgocipb.com
  convex=https://convex.$domain
  auth=https://convex-site.$domain
fi
site=https://www.$domain
league=https://league.$domain
api=https://api.$domain

# Compare as data. Never source the file, echo a value or pass private settings to a child.
web=$HOME/credentials/gdgoc-web/web.env
regular "$web"
awk -v site="$site" -v league="$league" -v convex="$convex" -v auth="$auth" -v api="$api" '
  BEGIN {
    expected["NEXT_PUBLIC_SITE_URL"] = site
    expected["NEXT_PUBLIC_LEAGUE_URL"] = league
    expected["NEXT_PUBLIC_CONVEX_URL"] = convex
    expected["NEXT_PUBLIC_CONVEX_SITE_URL"] = auth
    expected["NEXT_PUBLIC_API_URL"] = api
  }
  /[\r\000]/ { exit 1 }
  /^[ \t]*(#|$)/ { next }
  !/^[A-Za-z_][A-Za-z0-9_]*=/ { exit 1 }
  /^NEXT_PUBLIC_/ {
    key = substr($0, 1, index($0, "=") - 1)
    if (!(key in expected) || $0 != key "=" expected[key]) exit 1
    delete expected[key]
  }
  END { for (key in expected) if (key != "NEXT_PUBLIC_API_URL") exit 1 }
' "$web" || die 'Invalid web.env assignments or public origins'

[[ -d $root && ! -L $root && -d $root/repo.git && ! -L $root/repo.git ]] || die 'Invalid deploy root'
git_() { GIT_ALLOW_PROTOCOL= git --no-replace-objects --git-dir="$root/repo.git" "$@"; }
check_tip() {
  [[ $(git_ show-ref --verify --hash "refs/remotes/origin/$branch") == "$sha" ]] || die 'Wrong branch tip'
}
[[ $(git_ rev-parse --is-bare-repository) == true && $(git_ cat-file -t "$sha") == commit ]] || die 'Invalid bare repo or commit'
check_tip
out=$root/cutover-$sha
absent "$out"
work=$(mktemp -d "$root/.cutover.XXXXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
trap 'exit 1' HUP INT TERM

clean() {
  local file
  for file in .env*; do
    if [[ $file == .env.example ]]; then regular "$file"; else absent "$file"; fi
  done
  absent .deploy-ok
  absent .deploy-commit
  absent .backend
}
check_build() {
  clean
  [[ -d .next && ! -L .next ]] || die 'Invalid build directory'
  regular .next/BUILD_ID
  grep -q '[^[:space:]]' .next/BUILD_ID || die 'Empty build ID'
}
export NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=2560
for backend in convex elysia; do
  dir=$work/$sha-$backend
  mkdir "$dir"
  git_ archive "$sha" | tar -x -C "$dir"
  cd "$dir"
  clean
  absent .next
  absent node_modules
  pnpm install --offline --frozen-lockfile --package-import-method=copy </dev/null
  clean
  absent .next
  origin=$auth
  extra=()
  if [[ $backend == elysia ]]; then
    origin=$api
    extra=(NEXT_PUBLIC_API_URL="$api")
  fi
  env NEXT_PUBLIC_BACKEND="$backend" NEXT_PUBLIC_SITE_URL="$site" NEXT_PUBLIC_LEAGUE_URL="$league" \
    NEXT_PUBLIC_CONVEX_URL="$convex" NEXT_PUBLIC_CONVEX_SITE_URL="$auth" "${extra[@]}" pnpm exec next build </dev/null
  check_build
  node "$here/verify-cutover.mjs" "$origin" </dev/null
done

# Recheck each tree after both builds and probes have finished.
for backend in convex elysia; do
  cd "$work/$sha-$backend"
  check_build
  printf '%s\n' "$sha" >.deploy-commit
  printf '%s\n' "$backend" >.backend
done
cd "$root"
check_tip
mv -Tn -- "$work" "$out"
absent "$work"
trap - EXIT
printf 'Prepared %s\n' "$out"
CUTOVER
