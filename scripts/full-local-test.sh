#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT_DIR"

DB_CONTAINER=${LOCAL_TEST_DB_CONTAINER:-cultivation-mud-local-verify}
DB_PORT=${LOCAL_TEST_DB_PORT:-3307}
WS_PORT=${LOCAL_TEST_WS_PORT:-3013}
OPS_PORT=${LOCAL_TEST_OPS_PORT:-3014}
DB_PASSWORD=${LOCAL_TEST_DB_PASSWORD:-local-test-password}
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

npm run build
npm run check
npm run lint
npm run content:validate
TEST_DB_HOST=127.0.0.1 \
TEST_DB_PORT="$DB_PORT" \
TEST_DB_NAME=cultivation_chat_room_test \
TEST_DB_USER=root \
TEST_DB_PASSWORD="$DB_PASSWORD" \
npm test

NODE_ENV=test \
DB_HOST=127.0.0.1 \
DB_PORT="$DB_PORT" \
DB_NAME=cultivation_chat_room_test \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
WS_HOST=127.0.0.1 \
WS_PORT="$WS_PORT" \
WS_COMMANDS_PER_WINDOW=1000 \
OPS_HOST=127.0.0.1 \
OPS_PORT="$OPS_PORT" \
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
E2E_STEP_DELAY_MS=50 \
E2E_SKIP_RATE_LIMIT=true \
DB_HOST=127.0.0.1 \
DB_PORT="$DB_PORT" \
DB_NAME=cultivation_chat_room_test \
DB_USER=root \
DB_PASSWORD="$DB_PASSWORD" \
npm run test:e2e

echo "本地全功能验证通过。应用日志：$ROOT_DIR/local-e2e-app.log"
