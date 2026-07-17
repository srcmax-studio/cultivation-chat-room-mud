#!/bin/sh
set -eu

: "${DB_HOST:?DB_HOST is required}"
: "${DB_NAME:?DB_NAME is required}"
: "${DB_USER:?DB_USER is required}"
: "${DB_PASSWORD:?DB_PASSWORD is required}"

DB_PORT=${DB_PORT:-3306}
BACKUP_DIR=${BACKUP_DIR:-/backups}
BACKUP_PREFIX=${BACKUP_PREFIX:-cultivation}
BACKUP_RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-14}
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
target="$BACKUP_DIR/${BACKUP_PREFIX}-${timestamp}.sql.gz"
raw="$target.raw"
temporary="$target.tmp"
client_config=$(mktemp)

cleanup() {
  rm -f "$client_config" "$raw" "$temporary"
}
trap cleanup EXIT INT TERM
umask 077
mkdir -p "$BACKUP_DIR"
cat > "$client_config" <<EOF
[client]
host=$DB_HOST
port=$DB_PORT
user=$DB_USER
password=$DB_PASSWORD
EOF

mariadb-dump --defaults-extra-file="$client_config" \
  --single-transaction --quick --routines --triggers --events \
  --default-character-set=utf8mb4 "$DB_NAME" > "$raw"
test -s "$raw"
gzip -c "$raw" > "$temporary"
gzip -t "$temporary"
mv "$temporary" "$target"
chmod 600 "$target"
sha256sum "$target" > "$target.sha256"
chmod 600 "$target.sha256"
find "$BACKUP_DIR" -type f \( -name "${BACKUP_PREFIX}-*.sql.gz" -o -name "${BACKUP_PREFIX}-*.sql.gz.sha256" \) \
  -mtime "+$BACKUP_RETENTION_DAYS" -delete
printf 'BACKUP_OK file=%s bytes=%s\n' "$target" "$(wc -c < "$target" | tr -d ' ')"
