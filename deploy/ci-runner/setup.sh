#!/usr/bin/env bash
# Installs, registers and removes the self-hosted GitHub Actions runners on Tsukuru.
# Run as root, install from a checkout of this directory and the rest from the copy it
# leaves in /usr/local/lib/gh-runner; see README.md. Tokens are read from
# stdin and passed to the runner through its environment, never on a command line.
#
#   setup.sh install           user, runner files, Node tool cache, units, firewall
#   setup.sh register N        registers runner N with a registration token on stdin
#   setup.sh unregister N      unregisters runner N with a removal token on stdin
#   setup.sh remove            unregisters every runner (removal token on stdin) and
#                              deletes the user, its home, the units and the firewall
#   setup.sh status            units, the slice's memory and CPU, disk use
set -euo pipefail

RUNNER_VERSION=2.338.2
RUNNER_SHA256=baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40
NODE_MAJOR=24 # engines.node in gdgoc-web and gdgoc-bot
ORG_URL=https://github.com/gdgoc-ipb-university
GROUP=tsukuru
LABELS=tsukuru # the runner adds self-hosted, linux and x64 itself
USER_NAME=gh-runner
HOME_DIR=/home/gh-runner
LIB=/usr/local/lib/gh-runner
UNITS=/etc/systemd/system

here=$(cd "$(dirname "$0")" && pwd)
tmp=""
trap '[ -z "$tmp" ] || rm -rf "$tmp"' EXIT

die() { echo "setup.sh: $*" >&2; exit 1; }
as_runner() { runuser -u "$USER_NAME" -- "$@"; }
runner_dir() {
  [[ ${1:-} =~ ^[1-9]$ ]] || die "give the runner number, 1 to 9"
  echo "$HOME_DIR/runner-$1"
}
read_token() {
  [ -t 0 ] && die "pipe the token in: gh api -X POST orgs/gdgoc-ipb-university/actions/runners/$1 --jq .token | ssh … 'sudo $LIB/setup.sh …'"
  IFS= read -r token || true
  [ -n "${token:-}" ] || die "no token on stdin"
}

# Downloads go to a directory gh-runner can read, removed on exit.
scratch() {
  [ -n "$tmp" ] || tmp=$(mktemp -d /var/tmp/gh-runner.XXXXXX)
  chmod 755 "$tmp"
}

install_runner_files() {
  for n in 1 2; do
    local dir="$HOME_DIR/runner-$n"
    if [ -x "$dir/config.sh" ]; then
      echo "runner-$n is already unpacked; it updates itself"
    else
      if [ ! -f "$tmp/runner.tar.gz" ]; then
        scratch
        curl -fsSL -o "$tmp/runner.tar.gz" \
          "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-linux-x64-$RUNNER_VERSION.tar.gz"
        echo "$RUNNER_SHA256  $tmp/runner.tar.gz" | sha256sum --check --quiet
        chmod 644 "$tmp/runner.tar.gz"
      fi
      install -d -o "$USER_NAME" -g "$USER_NAME" -m 700 "$dir"
      as_runner tar -xzf "$tmp/runner.tar.gz" -C "$dir"
      echo "Unpacked runner $RUNNER_VERSION into $dir"
    fi
    # The service starts runsvc.sh from the runner's root, as the runner's own svc.sh sets up.
    [ -f "$dir/runsvc.sh" ] || as_runner cp "$dir/bin/runsvc.sh" "$dir/runsvc.sh"
  done
}

# actions/setup-node finds this copy for "24.x" and downloads nothing, so the first two
# jobs don't race to fill the cache. Newer 24.x releases are not needed: setup-node keeps
# using a cached version that matches unless a workflow asks for check-latest.
seed_node() {
  local base=https://nodejs.org/dist/latest-v$NODE_MAJOR.x line file version dest
  line=$(curl -fsSL "$base/SHASUMS256.txt" | grep -E "  node-v$NODE_MAJOR\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz$")
  file=${line##* }
  version=${file#node-v}
  version=${version%-linux-x64.tar.xz}
  dest="$HOME_DIR/toolcache/node/$version"
  if [ -f "$dest/x64.complete" ]; then
    echo "Node $version is already in the tool cache"
    return
  fi
  scratch
  curl -fsSL -o "$tmp/$file" "$base/$file"
  (cd "$tmp" && echo "$line" | sha256sum --check --quiet)
  chmod 644 "$tmp/$file"
  as_runner mkdir -p "$dest/x64"
  as_runner tar -xJf "$tmp/$file" -C "$dest/x64" --strip-components=1
  as_runner touch "$dest/x64.complete"
  echo "Node $version is in the tool cache"
}

cmd_install() {
  [ "$here" != "$LIB" ] || die "run install from a checkout of deploy/ci-runner, which holds the units"
  command -v nft >/dev/null || die "nft is missing (apt install nftables)"
  ldconfig -p | grep -q libicuuc || die "the runner needs ICU (apt install libicu76)"

  if ! id "$USER_NAME" >/dev/null 2>&1; then
    useradd --system --user-group --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin "$USER_NAME"
    echo "Created user $USER_NAME"
  fi
  chmod 700 "$HOME_DIR"
  for group in sudo docker adm; do
    if id -nG "$USER_NAME" | tr ' ' '\n' | grep -qx "$group"; then die "$USER_NAME is in $group; take it out"; fi
  done

  install_runner_files
  seed_node

  install -d -m 755 "$LIB"
  install -m 755 "$here/setup.sh" "$here/job-hook.sh" "$here/prune.sh" "$LIB/"
  install -m 644 "$here/firewall.nft" "$LIB/"
  install -m 644 "$here/ghrunners.slice" "$here/gh-runner@.service" "$here/gh-runner-firewall.service" \
    "$here/gh-runner-prune.service" "$here/gh-runner-prune.timer" "$UNITS/"

  # The service refuses private networks; let DNS through to this host's resolvers.
  local resolvers
  resolvers=$(awk '$1 == "nameserver" { printf "%s ", $2 }' /etc/resolv.conf)
  [ -n "$resolvers" ] || die "no nameserver in /etc/resolv.conf"
  install -d -m 755 "$UNITS/gh-runner@.service.d"
  printf '# Written by setup.sh from /etc/resolv.conf; rerun install if the resolvers change.\n[Service]\nIPAddressAllow=%s\n' \
    "${resolvers% }" >"$UNITS/gh-runner@.service.d/dns.conf"

  systemctl daemon-reload
  systemctl enable --now gh-runner-firewall.service gh-runner-prune.timer
  for dir in "$HOME_DIR"/runner-*/; do
    local n=${dir%/}
    n=${n##*-}
    if [ -f "$dir/.runner" ]; then systemctl enable gh-runner@"$n".service; systemctl restart gh-runner@"$n".service; fi
  done
  echo "Installed. Register each runner with: setup.sh register N (token on stdin)."
}

cmd_register() {
  local dir
  dir=$(runner_dir "${1:-}")
  [ -x "$dir/config.sh" ] || die "run setup.sh install first"
  read_token registration-token
  systemctl stop gh-runner@"$1".service 2>/dev/null || true
  (cd "$dir" && ACTIONS_RUNNER_INPUT_TOKEN=$token as_runner ./config.sh --unattended --replace \
    --url "$ORG_URL" --runnergroup "$GROUP" --name "tsukuru-$1" --labels "$LABELS" --work _work)
  systemctl enable --now gh-runner@"$1".service
}

unregister() {
  local n=$1 dir=$HOME_DIR/runner-$1
  systemctl disable --now gh-runner@"$n".service 2>/dev/null || true
  if [ -f "$dir/.runner" ]; then
    (cd "$dir" && ACTIONS_RUNNER_INPUT_TOKEN=$token as_runner ./config.sh remove)
  fi
}

cmd_unregister() {
  runner_dir "${1:-}" >/dev/null
  read_token remove-token
  unregister "$1"
}

cmd_remove() {
  read_token remove-token
  for dir in "$HOME_DIR"/runner-*/; do
    [ -d "$dir" ] || continue
    local n=${dir%/}
    unregister "${n##*-}"
  done
  systemctl disable --now gh-runner-prune.timer gh-runner-firewall.service 2>/dev/null || true
  rm -f "$UNITS"/ghrunners.slice "$UNITS"/gh-runner@.service "$UNITS"/gh-runner-firewall.service \
    "$UNITS"/gh-runner-prune.service "$UNITS"/gh-runner-prune.timer
  rm -rf "$UNITS/gh-runner@.service.d" "$LIB"
  systemctl daemon-reload
  if id "$USER_NAME" >/dev/null 2>&1; then userdel --remove "$USER_NAME" 2>/dev/null || true; fi
  rm -rf "$HOME_DIR"
  echo "Removed the runners, their user and home, the units and the firewall table."
}

cmd_status() {
  systemctl --no-pager --lines=0 status 'gh-runner@*.service' gh-runner-firewall.service gh-runner-prune.timer || true
  local cg=/sys/fs/cgroup/ghrunners.slice
  if [ -d "$cg" ]; then
    echo "memory now $(($(cat "$cg/memory.current") / 1048576)) MB, peak $(($(cat "$cg/memory.peak") / 1048576)) MB"
    grep -E '^(usage_usec|nr_throttled|throttled_usec)' "$cg/cpu.stat"
  fi
  ionice -c3 du -sh "$HOME_DIR"/runner-* "$HOME_DIR"/toolcache "$HOME_DIR"/.local/share/pnpm "$HOME_DIR"/.cache 2>/dev/null || true
}

[ "$(id -u)" -eq 0 ] || die "run as root"
case ${1:-} in
  install) cmd_install ;;
  register) cmd_register "${2:-}" ;;
  unregister) cmd_unregister "${2:-}" ;;
  remove) cmd_remove ;;
  status) cmd_status ;;
  *) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
