#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)
BACKUP_DIR=${BACKUP_DIR:-"$ROOT_DIR/backups/drill"}
DB_HOST=${DB_HOST:-host.docker.internal}
DB_PORT=${DB_PORT:-3306}
DB_NAME=${DB_NAME:-cultivation_chat_room}
DB_USER=${DB_USER:-root}
: "${DB_PASSWORD:?DB_PASSWORD is required}"
MARIADB_IMAGE=${MARIADB_IMAGE:-mariadb:11.4}
restore_database="cultivation_restore_$(date -u +%Y%m%d%H%M%S)"
mkdir -p "$BACKUP_DIR"

docker run --rm --add-host host.docker.internal:host-gateway \
  -e DB_HOST -e DB_PORT -e DB_NAME -e DB_USER -e DB_PASSWORD \
  -e BACKUP_DIR=/backups -e BACKUP_PREFIX=drill -e BACKUP_RETENTION_DAYS=14 \
  -v "$ROOT_DIR/scripts:/scripts:ro" -v "$BACKUP_DIR:/backups" \
  "$MARIADB_IMAGE" /bin/sh /scripts/backup-database.sh

backup_file=$(find "$BACKUP_DIR" -type f -name 'drill-*.sql.gz' -print | sort | tail -n 1)
test -n "$backup_file"
docker run --rm --add-host host.docker.internal:host-gateway \
  -e DB_HOST -e DB_PORT -e DB_USER -e DB_PASSWORD \
  -v "$ROOT_DIR/scripts:/scripts:ro" -v "$BACKUP_DIR:/backups:ro" \
  "$MARIADB_IMAGE" /bin/sh /scripts/restore-verify.sh "/backups/$(basename "$backup_file")" "$restore_database"

if [[ ${KEEP_RESTORE_DATABASE:-false} != true ]]; then
  docker run --rm --add-host host.docker.internal:host-gateway \
    -e MYSQL_PWD="$DB_PASSWORD" "$MARIADB_IMAGE" \
    mariadb -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -e "DROP DATABASE \`$restore_database\`"
fi
echo "BACKUP_RESTORE_DRILL_OK backup=$backup_file restore_database=$restore_database"
