#!/usr/bin/env bash
# ports.sh -- who has a port of this host, said in a log.
#
#   scripts/ports.sh before PORT...   # what is on the host now
#   scripts/ports.sh failed PORT...   # that, and what Docker knows of it
#   scripts/ports.sh watch FILE PORT...   # who has them, from now until stopped
#
# CI's `bundle` job publishes Caddy on 80 and 443, and on 2026-12-22 the
# daemon twice answered `failed to bind host port 0.0.0.0:443/tcp: address
# already in use` on a runner where nothing of the job's had the port. What
# had it then is not known, and the job's log did not say. Since 2026-12-25 it
# is known: the runner's own `outbound-proxy`, on 127.0.0.2:443, which is there
# in `before` and is no matter to a Caddy published on 127.0.0.1 alone, as the
# job publishes it. `before` runs on every
# run, ahead of the first `docker compose up`; `failed` runs as soon as one has
# failed, since what has the port may be gone seconds later. It may be gone
# by then: compose says that a container could not start only once the others
# it was starting are up, about six seconds after for Caddy, which PostgreSQL's
# health check is most of. The daemon's own lines have the moment itself, and
# `watch`, run beside that `up`, has who came and went meanwhile.
#
# `watch` looks about ten times a second and writes to FILE what is there at
# first, and then only what differs from the last look, under the time of the
# look. A hold shorter than the time between two looks can fall between them.
# It ends at SIGTERM, or when what started it is gone, with one more look and a
# line that says how many changes it saw and how far apart its looks were.
#
# It only looks. It stops nothing, and exits 0 whatever it
# finds, so the caller still says how its step ends. Other people's processes
# are named to root alone: it asks `sudo` where that needs no password, as on
# a runner, and prints what it can where it does.
set -uo pipefail

usage() {
	echo "usage: scripts/ports.sh before | failed PORT..." >&2
	echo "       scripts/ports.sh watch FILE PORT..." >&2
	exit 2
}

mode=${1:-}
case ${mode} in
before | failed) shift ;;
watch)
	[ $# -gt 2 ] || usage
	file=$2
	shift 2
	stop=
	trap 'stop=1' TERM INT
	;;
*) usage ;;
esac
[ $# -gt 0 ] || usage
filter=
for port in "$@"; do
	case ${port} in '' | *[!0-9]*) usage ;; esac
	filter="${filter:+${filter} or }sport = :${port}"
done

root=()
if [ "$(id -u)" != 0 ] && sudo -n true 2> /dev/null; then root=(sudo -n); fi

# The errors belong in the log, where they are read, in the order they came.
exec 2>&1

# as_root COMMAND... -- as root where that needs no password, and as whoever
# this is where it does.
as_root() { ${root[@]+"${root[@]}"} "$@"; }

if [ "${mode}" = watch ]; then
	: > "${file}" || exit 0
	last=unseen looks=0 changes=-1 widest=0 before=

	look() {
		local now seen gap
		now=${EPOCHREALTIME//[!0-9]/} # microseconds
		seen=$(as_root ss -Htuanpe "( ${filter} )")
		looks=$((looks + 1))
		gap=$((now - ${before:-${now}}))
		before=${now}
		[ "${gap}" -le "${widest}" ] || widest=${gap}
		[ "${seen}" != "${last}" ] || return 0
		last=${seen}
		changes=$((changes + 1))
		TZ=UTC printf '%(%Y-%m-%dT%H:%M:%S)T.%03dZ\n%s\n' \
			$((now / 1000000)) $((now / 1000 % 1000)) "${seen:-nobody}" >> "${file}"
	}

	while [ -z "${stop}" ] && [ -d "/proc/${PPID}" ]; do
		look
		sleep 0.07
	done
	look
	echo "ports $*: ${changes} changes in ${looks} looks, at most $((widest / 1000)) ms apart"
	exit 0
fi

echo "== ports $* (${mode}), $(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
if [ "$(id -u)" != 0 ] && [ ${#root[@]} = 0 ]; then
	echo "not root, and sudo asks for a password: a process of somebody else's has no name below"
fi

# First, and in every state: a connection's own end has its port as a listener
# has, one in TIME-WAIT has no process, and a socket that is bound and does
# nothing (UNCONN, for TCP) has its port too. The `ss` of Ubuntu 26.04 lists
# that last one; an older one (iproute2 6.1) leaves it out and does not say so.
echo "-- every socket whose local port is one of them ($(ss -V))"
held=$(as_root ss -tuanpe "( ${filter} )")
printf '%s\n' "${held}"

pids=$(printf '%s\n' "${held}" | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -un | paste -sd, -)
if [ -n "${pids}" ]; then
	echo "-- the processes that have them"
	as_root ps -ww -o pid,ppid,user,lstart,args -p "${pids}"
fi

echo "-- what listens on the host"
as_root ss -tulnp

echo "-- the ports the kernel gives out by itself, and the ones it is told not to"
sysctl net.ipv4.ip_local_port_range net.ipv4.ip_local_reserved_ports

echo "-- the Docker engine"
docker version --format 'client {{.Client.Version}}, engine {{.Server.Version}}, kernel {{.Server.KernelVersion}}'

[ "${mode}" = failed ] || exit 0

echo "-- every container on the host"
docker ps -a --no-trunc --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Networks}}\t{{.Ports}}'

echo "-- the processes that hold a published port, or could"
# By the kernel's name for each, which is its first fifteen letters.
ps -ww -o pid,ppid,user,lstart,args \
	-C dockerd,docker-proxy,containerd,containerd-shim,rootlesskit,slirp4netns,pasta,conmon,podman

echo "-- the Docker daemon's last lines"
as_root journalctl -u docker -n 100 --no-pager --utc -o short-precise
exit 0
