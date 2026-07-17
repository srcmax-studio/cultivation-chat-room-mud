#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)

pick_port() {
  node -e '
    const net = require("node:net");
    const start = Number(process.argv[1]);
    const excluded = Number(process.argv[2] || 0);
    const tryPort = port => {
      if (port === excluded) return tryPort(port + 1);
      const server = net.createServer();
      server.once("error", () => tryPort(port + 1));
      server.listen(port, "127.0.0.1", () => server.close(() => console.log(port)));
    };
    tryPort(start);
  ' "$1" "${2:-}"
}

PLAYER_WEB_PORT=${PLAYER_WEB_PORT:-$(pick_port 4173)}
ADMIN_WEB_PORT=${ADMIN_WEB_PORT:-$(pick_port 4174 "$PLAYER_WEB_PORT")}
WS_URL=${VITE_WS_URL:-ws://127.0.0.1:3001/game}
API_PROXY=${ADMIN_API_PROXY:-http://127.0.0.1:3003}
ARTIFACT_DIR=${BROWSER_ARTIFACT_DIR:-/tmp/cultivation-mud-browser-e2e}
PLAYER_PID=""
ADMIN_PID=""

cleanup() {
  [[ -z "$PLAYER_PID" ]] || kill "$PLAYER_PID" 2>/dev/null || true
  [[ -z "$ADMIN_PID" ]] || kill "$ADMIN_PID" 2>/dev/null || true
  [[ -z "$PLAYER_PID" ]] || wait "$PLAYER_PID" 2>/dev/null || true
  [[ -z "$ADMIN_PID" ]] || wait "$ADMIN_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

python3 -c 'import playwright' >/dev/null 2>&1 || {
  echo "Python Playwright is required: python3 -m pip install playwright && python3 -m playwright install chromium" >&2
  exit 1
}

cd "$ROOT_DIR"
mkdir -p "$ARTIFACT_DIR"
VITE_WS_URL="$WS_URL" npm run dev --workspace @cultivation-mud/player-web -- --port "$PLAYER_WEB_PORT" --strictPort > "$ARTIFACT_DIR/player-vite.log" 2>&1 &
PLAYER_PID=$!
ADMIN_API_PROXY="$API_PROXY" npm run dev --workspace @cultivation-mud/admin-web -- --port "$ADMIN_WEB_PORT" --strictPort > "$ARTIFACT_DIR/admin-vite.log" 2>&1 &
ADMIN_PID=$!

for port in "$PLAYER_WEB_PORT" "$ADMIN_WEB_PORT"; do
  for _ in $(seq 1 60); do
    curl --fail --silent "http://127.0.0.1:$port" >/dev/null && break
    sleep 0.5
  done
  curl --fail --silent "http://127.0.0.1:$port" >/dev/null
done

PLAYER_WEB_URL="http://127.0.0.1:$PLAYER_WEB_PORT" \
ADMIN_WEB_URL="http://127.0.0.1:$ADMIN_WEB_PORT" \
BROWSER_ARTIFACT_DIR="$ARTIFACT_DIR" \
python3 tests/browser/web_e2e.py
