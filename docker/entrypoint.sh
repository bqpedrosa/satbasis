#!/usr/bin/env bash
# Supervises the proxy, web app and relay: starts all three as the non-root
# user, restarts a child that exits unexpectedly, and forwards SIGTERM/SIGINT so
# the container stops them together and exits.
set -u

proxy_pid=""
web_pid=""
relay_pid=""

start_proxy() {
  node /app/docker/proxy.mjs &
  proxy_pid=$!
}

start_web() {
  NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3000 \
    node /app/apps/web/server.js &
  web_pid=$!
}

start_relay() {
  NODE_ENV=production HOST="${HOST:-127.0.0.1}" PORT=4000 \
    node /app/api/server.mjs &
  relay_pid=$!
}

shutdown() {
  trap - TERM INT
  for pid in "$proxy_pid" "$web_pid" "$relay_pid"; do
    if [ -n "$pid" ]; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  for pid in "$proxy_pid" "$web_pid" "$relay_pid"; do
    if [ -n "$pid" ]; then
      wait "$pid" 2>/dev/null || true
    fi
  done
  exit 0
}

trap shutdown TERM INT

start_proxy
start_web
start_relay

while true; do
  wait -n
  if ! kill -0 "$proxy_pid" 2>/dev/null; then
    wait "$proxy_pid" 2>/dev/null || true
    sleep 1
    start_proxy
  fi
  if ! kill -0 "$web_pid" 2>/dev/null; then
    wait "$web_pid" 2>/dev/null || true
    sleep 1
    start_web
  fi
  if ! kill -0 "$relay_pid" 2>/dev/null; then
    wait "$relay_pid" 2>/dev/null || true
    sleep 1
    start_relay
  fi
done
