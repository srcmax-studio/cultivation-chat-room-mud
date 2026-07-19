#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT_DIR"

# 发行验证不得继承被忽略的根 .env 中的开发者本机配置；
# 本脚本依赖的运行参数均在下方显式声明。
export DOTENV_CONFIG_PATH=/dev/null

pick_port() {
  node -e '
    const net = require("node:net");
    const start = Number(process.argv[1]);
    const excluded = new Set(process.argv.slice(2).map(Number));
    const tryPort = port => {
      if (excluded.has(port)) return tryPort(port + 1);
      const server = net.createServer();
      server.once("error", () => tryPort(port + 1));
      server.listen(port, "127.0.0.1", () => server.close(() => console.log(port)));
    };
    tryPort(start);
  ' "$@"
}

require_distinct_ports() {
  node -e '
    const ports = process.argv.slice(1).map(Number);
    if (ports.some(port => !Number.isInteger(port) || port < 1 || port > 65535)) {
      throw new Error(`本地验证端口无效：${ports.join(", ")}`);
    }
    if (new Set(ports).size !== ports.length) {
      throw new Error(`本地验证端口不得重复：${ports.join(", ")}`);
    }
  ' "$@"
}

DB_CONTAINER=${LOCAL_TEST_DB_CONTAINER:-cultivation-mud-local-verify}
DB_PORT=${LOCAL_TEST_DB_PORT:-3307}
WS_PORT=${LOCAL_TEST_WS_PORT:-3013}
OPS_PORT=${LOCAL_TEST_OPS_PORT:-3014}
TELNET_PORT=${LOCAL_TEST_TELNET_PORT:-3015}
API_PORT=${LOCAL_TEST_API_PORT:-3016}
DB_PASSWORD=${LOCAL_TEST_DB_PASSWORD:-local-test-password}
STAGING_DB_NAME=${LOCAL_TEST_STAGING_DB_NAME:-cultivation_chat_room_stage_test}
INTERNAL_SERVICE_TOKEN=${LOCAL_TEST_SERVICE_TOKEN:-local-test-service-token-change-me}
ADMIN_USERNAME=${LOCAL_TEST_ADMIN_USERNAME:-release-admin}
ADMIN_PASSWORD=${LOCAL_TEST_ADMIN_PASSWORD:-local-admin-password}
APP_VERSION=$(node -p "require('./package.json').version")
APP_PID=""

cleanup() {
  if [[ -n "$APP_PID" ]]; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  docker rm -f "$DB_CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

if [[ "$(node -p 'process.versions.node.split(".")[0]')" != "22" ]]; then
  NODE22_EXECUTABLE=$(npx --yes node@22 -p 'process.execPath')
  export PATH="$(dirname "$NODE22_EXECUTABLE"):$PATH"
  hash -r
fi
node -e 'const major=Number(process.versions.node.split(".")[0]); if(major!==22){throw new Error(`需要 Node.js 22，当前为 ${process.versions.node}`)}'
docker rm -f "$DB_CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$DB_CONTAINER" \
  --tmpfs /var/lib/mysql:rw,size=1g \
  -e MARIADB_DATABASE=cultivation_chat_room_test \
  -e MARIADB_ROOT_PASSWORD="$DB_PASSWORD" \
  -p "127.0.0.1:${DB_PORT}:3306" \
  mariadb:11.4 >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$DB_CONTAINER" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$DB_CONTAINER" healthcheck.sh --connect --innodb_initialized >/dev/null

npm ci
npm run build
npm run check
npm run lint
npm run content:validate
TEST_DB_HOST=127.0.0.1 \
TEST_DB_PORT="$DB_PORT" \
TEST_DB_NAME=cultivation_chat_room_test \
TEST_DB_USER=root \
TEST_DB_PASSWORD="$DB_PASSWORD" \
npm run test:coverage
npm run test --workspaces --if-present
npm audit --registry=https://registry.npmjs.org --audit-level=high

docker exec -e MYSQL_PWD="$DB_PASSWORD" "$DB_CONTAINER" \
  mariadb -uroot -e "CREATE DATABASE IF NOT EXISTS \`$STAGING_DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
NODE_ENV=test \
DB_HOST=127.0.0.1 \
DB_PORT="$DB_PORT" \
DB_NAME="$STAGING_DB_NAME" \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
npm run db:migrate

# 在应用启动前才选择浏览器 Origin，让白名单和 Vite 复用同一组短期端口。
PLAYER_WEB_PORT=${LOCAL_TEST_PLAYER_WEB_PORT:-${PLAYER_WEB_PORT:-$(pick_port 4173 "$DB_PORT" "$WS_PORT" "$OPS_PORT" "$TELNET_PORT" "$API_PORT")}}
ADMIN_WEB_PORT=${LOCAL_TEST_ADMIN_WEB_PORT:-${ADMIN_WEB_PORT:-$(pick_port 4174 "$DB_PORT" "$WS_PORT" "$OPS_PORT" "$TELNET_PORT" "$API_PORT" "$PLAYER_WEB_PORT")}}
require_distinct_ports \
  "$DB_PORT" "$WS_PORT" "$OPS_PORT" "$TELNET_PORT" "$API_PORT" \
  "$PLAYER_WEB_PORT" "$ADMIN_WEB_PORT"

NODE_ENV=test \
APP_VERSION="$APP_VERSION" \
DB_HOST=127.0.0.1 \
DB_PORT="$DB_PORT" \
DB_NAME=cultivation_chat_room_test \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
WS_HOST=127.0.0.1 \
WS_PORT="$WS_PORT" \
WS_ALLOWED_ORIGINS="http://127.0.0.1:${PLAYER_WEB_PORT}" \
WS_COMMANDS_PER_WINDOW=1000 \
WS_MAX_CONNECTIONS=600 \
WS_MAX_CONNECTIONS_PER_IP=600 \
TELNET_HOST=127.0.0.1 \
TELNET_PORT="$TELNET_PORT" \
TELNET_COMMANDS_PER_WINDOW=1000 \
TELNET_MAX_CONNECTIONS=200 \
TELNET_MAX_CONNECTIONS_PER_IP=200 \
API_HOST=127.0.0.1 \
API_PORT="$API_PORT" \
API_ALLOWED_ORIGINS="http://127.0.0.1:${ADMIN_WEB_PORT}" \
INTERNAL_SERVICE_TOKEN="$INTERNAL_SERVICE_TOKEN" \
ADMIN_BOOTSTRAP_USERNAME="$ADMIN_USERNAME" \
ADMIN_BOOTSTRAP_PASSWORD="$ADMIN_PASSWORD" \
AUTH_ATTEMPTS_PER_WINDOW=1000 \
REGISTRATIONS_PER_IP_PER_DAY=1000 \
RISK_HASH_SALT=local-test-risk-hash-salt \
OPS_HOST=127.0.0.1 \
OPS_PORT="$OPS_PORT" \
GAME_SERVER_ID=local \
CONTENT_STAGING_DATABASE="$STAGING_DB_NAME" \
node dist/src/Main.js > local-e2e-app.log 2>&1 &
APP_PID=$!

for _ in $(seq 1 30); do
  if curl --fail --silent "http://127.0.0.1:${OPS_PORT}/readyz" >/dev/null; then
    break
  fi
  sleep 1
done
curl --fail --silent "http://127.0.0.1:${OPS_PORT}/readyz"

E2E_HOST=127.0.0.1 \
E2E_PORT="$WS_PORT" \
E2E_TELNET_HOST=127.0.0.1 \
E2E_TELNET_PORT="$TELNET_PORT" \
E2E_API_URL="http://127.0.0.1:${API_PORT}" \
E2E_STEP_DELAY_MS=50 \
E2E_SKIP_RATE_LIMIT=true \
INTERNAL_SERVICE_TOKEN="$INTERNAL_SERVICE_TOKEN" \
ADMIN_BOOTSTRAP_USERNAME="$ADMIN_USERNAME" \
ADMIN_BOOTSTRAP_PASSWORD="$ADMIN_PASSWORD" \
DB_HOST=127.0.0.1 \
DB_PORT="$DB_PORT" \
DB_NAME=cultivation_chat_room_test \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
npm run test:e2e

VITE_WS_URL="ws://127.0.0.1:${WS_PORT}/game" \
ADMIN_API_PROXY="http://127.0.0.1:${API_PORT}" \
PLAYER_WEB_PORT="$PLAYER_WEB_PORT" \
ADMIN_WEB_PORT="$ADMIN_WEB_PORT" \
ADMIN_BOOTSTRAP_USERNAME="$ADMIN_USERNAME" \
ADMIN_BOOTSTRAP_PASSWORD="$ADMIN_PASSWORD" \
npm run test:e2e:browser

LOAD_WS_URL="ws://127.0.0.1:${WS_PORT}/game" \
LOAD_OPS_URL="http://127.0.0.1:${OPS_PORT}" \
LOAD_CONNECTIONS=500 \
npm run test:load

SOAK_WS_URL="ws://127.0.0.1:${WS_PORT}/game" \
SOAK_OPS_URL="http://127.0.0.1:${OPS_PORT}" \
SOAK_DURATION_SECONDS=10 \
SOAK_CLIENTS=5 \
SOAK_TICK_MS=500 \
SOAK_COMMAND_INTERVAL_MS=1000 \
npm run test:soak

SLOW_CONSUMER_WS_URL="ws://127.0.0.1:${WS_PORT}/game" \
npm run test:slow-consumer

FAULT_DB_CONTAINER="$DB_CONTAINER" \
FAULT_OPS_URL="http://127.0.0.1:${OPS_PORT}" \
npm run test:fault

DB_HOST=host.docker.internal \
DB_PORT="$DB_PORT" \
DB_NAME=cultivation_chat_room_test \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
npm run backup:drill

echo "本地全功能验证通过。应用日志：$ROOT_DIR/local-e2e-app.log"
