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
PLAYER_ORIGIN="http://127.0.0.1:${PLAYER_WEB_PORT}"
ADMIN_ORIGIN="http://127.0.0.1:${ADMIN_WEB_PORT}"
PLAYER_PID=""
ADMIN_PID=""

if [[ "$PLAYER_WEB_PORT" == "$ADMIN_WEB_PORT" ]]; then
  echo "Player 与 Admin 浏览器端口不得相同：$PLAYER_WEB_PORT" >&2
  exit 1
fi

cleanup() {
  [[ -z "$PLAYER_PID" ]] || kill "$PLAYER_PID" 2>/dev/null || true
  [[ -z "$ADMIN_PID" ]] || kill "$ADMIN_PID" 2>/dev/null || true
  [[ -z "$PLAYER_PID" ]] || wait "$PLAYER_PID" 2>/dev/null || true
  [[ -z "$ADMIN_PID" ]] || wait "$ADMIN_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

preflight_websocket() {
  node --input-type=module -e '
    import WebSocket from "ws";
    const [url, origin] = process.argv.slice(1);
    await new Promise((resolve, reject) => {
      let settled = false;
      const socket = new WebSocket(url, { origin, handshakeTimeout: 5_000 });
      const timer = setTimeout(() => finish(new Error("WebSocket 握手预检超时。")), 6_000);
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          socket.terminate();
          reject(error);
          return;
        }
        socket.close(1000);
        resolve();
      };
      socket.once("open", () => finish());
      socket.once("unexpected-response", (_request, response) => {
        response.resume();
        finish(new Error(`WebSocket 握手被拒绝：HTTP ${response.statusCode} ${response.statusMessage ?? ""}`.trim()));
      });
      socket.once("error", finish);
    });
    console.log(`BROWSER_WS_PREFLIGHT_OK url=${url} origin=${origin}`);
  ' "$WS_URL" "$PLAYER_ORIGIN"
}

wait_for_vite() {
  local name=$1
  local pid=$2
  local url=$3
  local signature=$4
  local log_file=$5
  local body=""
  for _ in $(seq 1 60); do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "$name Vite 在就绪前退出。日志：$log_file" >&2
      tail -80 "$log_file" >&2 || true
      return 1
    fi
    body=$(curl --fail --silent "$url" 2>/dev/null || true)
    if [[ "$body" == *"$signature"* ]]; then
      return 0
    fi
    sleep 0.5
  done
  echo "$name Vite 未在 30 秒内返回预期页面。日志：$log_file" >&2
  tail -80 "$log_file" >&2 || true
  return 1
}

python3 -c 'import playwright' >/dev/null 2>&1 || {
  echo "Python Playwright is required: python3 -m pip install playwright && python3 -m playwright install chromium" >&2
  exit 1
}

cd "$ROOT_DIR"
mkdir -p "$ARTIFACT_DIR"
preflight_websocket
(
  cd "$ROOT_DIR/apps/player-web"
  export VITE_WS_URL="$WS_URL"
  exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$PLAYER_WEB_PORT" --strictPort
) > "$ARTIFACT_DIR/player-vite.log" 2>&1 &
PLAYER_PID=$!
(
  cd "$ROOT_DIR/apps/admin-web"
  export ADMIN_API_PROXY="$API_PROXY"
  exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$ADMIN_WEB_PORT" --strictPort
) > "$ARTIFACT_DIR/admin-vite.log" 2>&1 &
ADMIN_PID=$!

wait_for_vite "Player" "$PLAYER_PID" "$PLAYER_ORIGIN" "<title>修真聊天群 MUD</title>" "$ARTIFACT_DIR/player-vite.log"
wait_for_vite "Admin" "$ADMIN_PID" "$ADMIN_ORIGIN" "<title>九州灵网管理台</title>" "$ARTIFACT_DIR/admin-vite.log"

PLAYER_WEB_URL="$PLAYER_ORIGIN" \
ADMIN_WEB_URL="$ADMIN_ORIGIN" \
EXPECTED_WS_URL="$WS_URL" \
BROWSER_ARTIFACT_DIR="$ARTIFACT_DIR" \
python3 tests/browser/web_e2e.py
