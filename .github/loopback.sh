#!/bin/bash
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkfifo "$dir/ready" "$dir/started"
echo "nameserver 10.0.2.3" > "$dir/dns"
runner_uid=$(id -u)
runner_gid=$(id -g)
export dir runner_uid runner_gid
# shellcheck disable=SC2016
unshare --user --map-root-user --mount --net bash -ec '
  echo "$$" > "$dir/started"
  read -r -N1 ready < "$dir/ready"
  test "$ready" = 1
  mount --bind "$dir/dns" /etc/resolv.conf
  exec unshare --user --map-user="$runner_uid" --map-group="$runner_gid" "$@"
' sh "$@" &
child=$!
# Wait only until unshare is in the new namespace. Fail if setup died.
exec 4<>"$dir/started"
read -rt 5 -u 4 pid
slirp4netns --configure --disable-host-loopback --ready-fd=3 "$pid" tap0 3>"$dir/ready" &
network=$!
trap 'kill "$network"; rm -rf "$dir"' EXIT
wait "$child"
