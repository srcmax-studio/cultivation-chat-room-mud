#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT_DIR"

run_coverage() {
  NODE_ENV=test \
  DB_HOST="${TEST_DB_HOST:-127.0.0.1}" \
  DB_PORT="${TEST_DB_PORT:-3306}" \
  DB_NAME="$TEST_DB_NAME" \
  DB_USER="${TEST_DB_USER:-root}" \
  DB_PASSWORD="${TEST_DB_PASSWORD:-}" \
  npm run db:migrate
  npm run test:coverage:run
}

if [[ -n "${TEST_DB_NAME:-}" ]]; then
  run_coverage
  exit
fi

CONTAINER="cultivation-mud-coverage-${PPID}-$$"
PASSWORD="local-coverage-password"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

docker run -d --name "$CONTAINER" \
  --tmpfs /var/lib/mysql:rw,size=1g \
  -e MARIADB_DATABASE=cultivation_chat_room_coverage \
  -e MARIADB_ROOT_PASSWORD="$PASSWORD" \
  -p 127.0.0.1::3306 \
  mariadb:11.4 >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$CONTAINER" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$CONTAINER" healthcheck.sh --connect --innodb_initialized >/dev/null

MAPPING=$(docker port "$CONTAINER" 3306/tcp)
PORT=${MAPPING##*:}
TEST_DB_HOST=127.0.0.1 \
TEST_DB_PORT="$PORT" \
TEST_DB_NAME=cultivation_chat_room_coverage \
TEST_DB_USER=root \
TEST_DB_PASSWORD="$PASSWORD" \
run_coverage
