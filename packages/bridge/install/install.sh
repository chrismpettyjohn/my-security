#!/bin/sh
set -eu

API_URL="${1:-${API_URL:-}}"
TOKEN="${2:-${BRIDGE_TOKEN:-}}"

fail() { echo "$*" >&2; exit 1; }
[ -n "$API_URL" ] && [ -n "$TOKEN" ] || fail "Usage: install.sh <api-url> <bridge-token>  (copy the full command from Settings → Bridge)"
API_URL="${API_URL%/}"
command -v docker >/dev/null 2>&1 || fail "Docker is required: https://docs.docker.com/get-docker/"
docker info >/dev/null 2>&1 || fail "Docker isn't running (or needs sudo). Start it and run this again."

ALIAS=""
case "$API_URL" in
  http://localhost[:/]* | http://localhost | http://127.0.0.1*) ALIAS=host.docker.internal ;;
esac

LOCAL=""
case "$0" in
  *install.sh) LOCAL="$(cd "$(dirname "$0")/.." && pwd)" && [ -f "$LOCAL/src/agent.ts" ] || LOCAL="" ;;
esac
NAME=security-bridge${LOCAL:+-local}

echo "Building $NAME image${LOCAL:+ from $LOCAL}…"
if [ -n "$LOCAL" ]; then
  command -v bun >/dev/null 2>&1 || fail "bun is required to build the bridge from source"
  BUILD="$(mktemp -d)"
  trap 'rm -rf "$BUILD"' EXIT
  bun build "$LOCAL/src/agent.ts" --target=bun --outfile "$BUILD/agent.js" >/dev/null
  printf 'FROM oven/bun:1-alpine\nCOPY agent.js /app/agent.js\nCMD ["bun", "/app/agent.js"]\n' |
    docker build --pull -q -t "$NAME" -f - "$BUILD" >/dev/null
else
  printf 'FROM oven/bun:1-alpine\nADD --chmod=644 %s/bridge/agent.js /app/agent.js\nCMD ["bun", "/app/agent.js"]\n' "$API_URL" |
    docker build --pull --no-cache -q -t "$NAME" - >/dev/null
fi

docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --restart unless-stopped \
  -e API_URL="$API_URL" \
  -e BRIDGE_TOKEN="$TOKEN" \
  -e BRIDGE_HOSTNAME="$(hostname)" \
  -e LOCALHOST_ALIAS="$ALIAS" \
  -e BRIDGE_AUTO_UPDATE=1 \
  "$NAME" >/dev/null

echo "Security bridge is running."
echo "  Logs:      docker logs -f $NAME"
echo "  Uninstall: docker rm -f $NAME"
case "$(uname -s)" in
  Darwin) echo "It restarts with Docker. Turn on Docker Desktop → Settings → General → Start Docker Desktop when you sign in." ;;
  Linux) command -v systemctl >/dev/null 2>&1 && ! systemctl is-enabled docker >/dev/null 2>&1 && echo "Run 'sudo systemctl enable docker' so the bridge starts on boot." || true ;;
esac
