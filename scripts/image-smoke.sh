#!/usr/bin/env bash
# Builds the image and probes the one published port, the loopback-only relay
# and the spoofed-forwarded-for rate-limit case that the one-hop default must
# share one bucket behind the in-image proxy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="${IMAGE:-satbasis-image-smoke:$$}"
CONTAINER="${CONTAINER:-satbasis-image-smoke-$$}"
PORT="${PORT:-18080}"
RELAY_PORT=4000
BUDGET=3

fail() {
  echo "image smoke failed: $*" >&2
  exit 1
}

cleanup() {
  docker rm --force "$CONTAINER" >/dev/null 2>&1 || true
  docker image rm --force "$IMAGE" >/dev/null 2>&1 || true
}

trap cleanup EXIT

status_of() {
  curl --silent --show-error --output /dev/null --write-out '%{http_code}' "$@" || true
}

docker build --tag "$IMAGE" "$ROOT"

docker run --detach --name "$CONTAINER" \
  --publish "127.0.0.1:${PORT}:8080" \
  --env CHAIN_RATE_LIMIT_BUDGET="$BUDGET" \
  --env CHAIN_UPSTREAM_BASE_URL="http://127.0.0.1:1" \
  --env CHAIN_UPSTREAM_ALLOWED_HOSTS="127.0.0.1" \
  "$IMAGE" >/dev/null

ready=1
for _ in $(seq 1 60); do
  if [ "$(status_of "http://127.0.0.1:${PORT}/")" = "200" ] &&
    [ "$(status_of "http://127.0.0.1:${PORT}/api/v1/health")" = "200" ]; then
    ready=0
    break
  fi
  sleep 1
done

if [ "$ready" -ne 0 ]; then
  docker logs "$CONTAINER" >&2 || true
  fail "the container did not answer both probes within 60 seconds"
fi

web_status="$(status_of "http://127.0.0.1:${PORT}/")"
[ "$web_status" = "200" ] ||
  fail "the web page returned ${web_status}, expected 200"

health_status="$(status_of "http://127.0.0.1:${PORT}/api/v1/health")"
[ "$health_status" = "200" ] ||
  fail "/api/v1/health returned ${health_status}, expected 200"

if curl --silent --show-error --max-time 2 --fail --output /dev/null \
  "http://127.0.0.1:${RELAY_PORT}/api/v1/health" 2>/dev/null; then
  fail "the relay's internal port ${RELAY_PORT} answered from the host"
fi

published="$(docker port "$CONTAINER")"
printf '%s\n' "$published" | grep -q '^8080/tcp' ||
  fail "the container does not publish port 8080"
if printf '%s\n' "$published" | grep -q ':4000'; then
  fail "the container publishes the relay's internal port"
fi

for attempt in $(seq 1 "$BUDGET"); do
  attempt_status="$(status_of \
    -H "X-Forwarded-For: 198.51.100.${attempt}" \
    "http://127.0.0.1:${PORT}/api/v1/chain/tip")"
  [ "$attempt_status" != "429" ] ||
    fail "the rate limit refused request ${attempt} before the budget was spent"
  [ "$attempt_status" = "502" ] ||
    fail "request ${attempt} returned ${attempt_status}, expected the unreachable-upstream 502"
done

response="$(curl --silent --show-error --write-out '\n%{http_code}' \
  -H 'X-Forwarded-For: 9.9.9.9, 203.0.113.99' \
  "http://127.0.0.1:${PORT}/api/v1/chain/tip")"
spoofed_status="${response##*$'\n'}"
spoofed_body="${response%$'\n'*}"

[ "$spoofed_status" = "429" ] ||
  fail "a spoofed X-Forwarded-For earned a fresh bucket: ${spoofed_status}"
case "$spoofed_body" in
  *CHAIN_RATE_LIMITED*) ;;
  *) fail "the spoofed request was refused without CHAIN_RATE_LIMITED" ;;
esac

echo "image smoke passed: page, health, loopback relay and one-hop rate limit"
