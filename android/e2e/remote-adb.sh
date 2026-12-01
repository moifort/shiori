#!/bin/bash
# The test Pixel plugged into pi6, used from the Mac as if it were on the Mac's own USB: adb,
# logcat, screencap, Maestro, ./gradlew installDebug.
#
#   android/e2e/remote-adb.sh up        # take the phone: tunnel + lock (refused while it is busy)
#   android/e2e/remote-adb.sh status    # who holds the phone, and is the tunnel up
#   android/e2e/remote-adb.sh run <cmd> # one command against the Pixel (needed on port 5038)
#   android/e2e/remote-adb.sh env       # the export line, to point a whole shell at the Pixel
#   android/e2e/remote-adb.sh down      # give the phone back
#
# Never `adb kill-server` during a borrow: it would stop the container's server (the night run
# starts it again, but a Maestro run in progress would die).
#
# The adb server stays in the holyclaude container, where the USB device is: `up` starts
# adb-relay.py there, which takes the phone lock the nightly run.sh takes and relays that server
# on the docker bridge, and opens an SSH tunnel from 127.0.0.1:$REMOTE_ADB_PORT on the Mac to it.
# Nothing listens on the network. The relay ends when the tunnel closes or after
# REMOTE_ADB_HOURS (4) at most; the nightly run waits 15 minutes for the phone, then takes it
# back from a session older than two hours, or skips the night.
#
# The port: 5037 by default, adb's own, because Maestro knows no other (it ignores
# ANDROID_ADB_SERVER_PORT): adb, Gradle, Android Studio and Maestro reach the Pixel unset. The
# Mac's own adb server is stopped for that (its USB phones are hidden until `down`; the next adb
# command after it starts it again). REMOTE_ADB_PORT=5038 keeps the Mac's server and its phones
# beside the Pixel, reached through ANDROID_ADB_SERVER_PORT (adb and Gradle, not Maestro).
set -euo pipefail

HOST=${REMOTE_ADB_HOST:-pi6}
CONTAINER=holyclaude
PORT=${REMOTE_ADB_PORT:-5037}
RELAY_PORT=15037
HOURS=${REMOTE_ADB_HOURS:-4}
STATE=${XDG_STATE_HOME:-$HOME/.local/state}/remote-adb
DIR=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$STATE"

tunnel_pid() { # the job leader of the tunnel, if it is alive
  local pid
  pid=$(cat "$STATE/pid" 2>/dev/null) || return 1
  kill -0 "$pid" 2>/dev/null && echo "$pid"
}

holder() { # who holds the phone, in words
  ssh "$HOST" "docker exec $CONTAINER sh -c 'cat /home/claude/.claude/taches-donnees/shiori-e2e-android/phone.holder 2>/dev/null'" |
    describe
}

describe() { # who=… since=<epoch> pid=… → "who, since HH:MM"
  local line who since
  read -r line || { echo nobody; return; }
  who=$(sed -n 's/.*who=\([^ ]*\).*/\1/p' <<<"$line")
  since=$(sed -n 's/.*since=\([0-9]*\).*/\1/p' <<<"$line")
  if [ -n "$since" ]; then
    echo "$who, since $(date -r "$since" '+%d/%m %H:%M')"
  else
    echo "$who"
  fi
}

up() {
  if tunnel_pid >/dev/null; then
    echo "already up on 127.0.0.1:$PORT"
    return
  fi
  if [ "$PORT" = 5037 ] && lsof -nP -a -c adb -iTCP:5037 -sTCP:LISTEN >/dev/null 2>&1; then
    local mine
    mine=$(ANDROID_ADB_SERVER_PORT=5037 adb devices | sed 1d | grep -c . || true)
    adb kill-server
    echo "the Mac's own adb server stopped: its $mine device(s) come back after down"
  fi
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "port $PORT is taken on the Mac (a local adb server started on it?): REMOTE_ADB_PORT=<other> $0 up" >&2
    exit 1
  fi
  local ip code
  ip=$(ssh "$HOST" "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $CONTAINER")
  [ -n "$ip" ] || { echo "$CONTAINER has no bridge address on $HOST" >&2; exit 1; }
  code=$(base64 <"$DIR/adb-relay.py" | tr -d '\n')
  : >"$STATE/relay.log"
  # Its own process group (set -m), so `down` stops the ssh and the sleep that keeps its stdin
  # open: the relay ends when that stdin closes.
  set -m
  (sleep 2147483647 | ssh -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
    -L "127.0.0.1:$PORT:$ip:$RELAY_PORT" "$HOST" \
    "docker exec -i -u claude $CONTAINER python3 -c 'import base64; exec(base64.b64decode(\"$code\"))' e2e-adb-relay --label mac:$USER@$(hostname -s) --bind $ip --port $RELAY_PORT --hours $HOURS" \
    >>"$STATE/relay.log" 2>&1) &
  local pid=$!
  set +m
  disown "$pid" 2>/dev/null || true
  for _ in $(seq 60); do
    grep -qE '^(ready|busy)' "$STATE/relay.log" && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.5
  done
  if ! grep -q '^ready' "$STATE/relay.log"; then
    kill -- -"$pid" 2>/dev/null || true
    if grep -q '^busy' "$STATE/relay.log"; then
      echo "the Pixel is busy: $(sed -n 's/^busy //p' "$STATE/relay.log" | describe). Try again later." >&2
    else
      echo "the tunnel did not come up:" >&2
      cat "$STATE/relay.log" >&2
    fi
    exit 1
  fi
  echo "$pid" >"$STATE/pid"
  echo "up: the Pixel on 127.0.0.1:$PORT for ${HOURS} h at most"
  ANDROID_ADB_SERVER_PORT=$PORT adb devices -l | sed 1d | sed '/^$/d'
  if [ "$PORT" = 5037 ]; then
    echo "adb, Maestro and Gradle now reach the Pixel; $0 down to give it back"
  else
    echo "use: $0 run <cmd>, or eval \"\$($0 env)\""
  fi
}

down() {
  local pid
  if pid=$(tunnel_pid); then
    kill -- -"$pid" 2>/dev/null || true
  fi
  rm -f "$STATE/pid"
  # The relay stops when its stdin closes; this makes sure of it without waiting.
  ssh "$HOST" "docker exec $CONTAINER pkill -f e2e-adb-relay" >/dev/null 2>&1 || true
  echo "down: the Pixel is free"
}

case ${1:-} in
up) up ;;
down) down ;;
status)
  if tunnel_pid >/dev/null; then echo "tunnel up on 127.0.0.1:$PORT"; else echo "tunnel down"; fi
  echo "phone held by: $(holder)"
  ;;
env) echo "export ANDROID_ADB_SERVER_PORT=$PORT" ;;
run)
  shift
  tunnel_pid >/dev/null || { echo "tunnel down: $0 up first" >&2; exit 1; }
  ANDROID_ADB_SERVER_PORT=$PORT exec "$@"
  ;;
*)
  sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'
  exit 2
  ;;
esac
