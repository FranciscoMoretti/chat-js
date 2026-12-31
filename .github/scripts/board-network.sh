#!/usr/bin/env bash
# Each Docker sandbox creates and removes a host interface. Chromium can cancel
# even a loopback POST on an address change (net::ERR_NETWORK_CHANGED). Give the
# browser, app and database a stable network without changing the Docker daemon.
set -euo pipefail

scratch=$(mktemp -d)
cleanup() {
  if [[ -n ${network:-} ]] && kill -0 "$network" 2>/dev/null; then
    kill "$network"
  fi
  rm -rf "$scratch"
}
trap cleanup EXIT
mkfifo "$scratch/started" "$scratch/ready"
# The hosted resolver listens on the host's loopback. Use slirp's DNS proxy in
# the private mount namespace. Only setup runs as namespace root.
echo "nameserver 10.0.2.3" >"$scratch/resolv.conf"
uid=$(id -u)
gid=$(id -g)
# shellcheck disable=SC2016
unshare --user --map-root-user --mount --net bash -euc '
  echo "$$" >"$1/started"
  read -r -N1 ready <"$1/ready"
  test "$ready" = 1
  mount --bind "$1/resolv.conf" /etc/resolv.conf
  exec unshare --user --map-user="$2" --map-group="$3" -- "${@:4}"
' board "$scratch" "$uid" "$gid" "$@" &
child=$!

# Use both readiness signals, and propagate the exact test exit status.
exec 4<>"$scratch/started"
read -rt 5 -u 4 pid
slirp4netns --configure --disable-host-loopback --ready-fd=3 "$pid" tap0 3>"$scratch/ready" &
network=$!
wait "$child"
