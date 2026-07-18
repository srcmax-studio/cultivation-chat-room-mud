#!/bin/sh
set -eu

: "${1:?usage: restore-verify.sh BACKUP_FILE RESTORE_DATABASE}"
: "${2:?usage: restore-verify.sh BACKUP_FILE RESTORE_DATABASE}"
: "${DB_HOST:?DB_HOST is required}"
: "${DB_USER:?DB_USER is required}"
: "${DB_PASSWORD:?DB_PASSWORD is required}"

backup_file=$1
restore_database=$2
DB_PORT=${DB_PORT:-3306}
case "$restore_database" in
  cultivation_restore_[A-Za-z0-9_]*) ;;
  *) echo "restore database must start with cultivation_restore_" >&2; exit 1 ;;
esac
test -s "$backup_file"
gzip -t "$backup_file"

client_config=$(mktemp)
raw=$(mktemp)
cleanup() { rm -f "$client_config" "$raw"; }
trap cleanup EXIT INT TERM
umask 077
cat > "$client_config" <<EOF
[client]
host=$DB_HOST
port=$DB_PORT
user=$DB_USER
password=$DB_PASSWORD
EOF

gzip -dc "$backup_file" > "$raw"
mariadb --defaults-extra-file="$client_config" -e \
  "DROP DATABASE IF EXISTS \`$restore_database\`; CREATE DATABASE \`$restore_database\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mariadb --defaults-extra-file="$client_config" "$restore_database" < "$raw"

query() {
  mariadb --defaults-extra-file="$client_config" --batch --skip-column-names "$restore_database" -e "$1"
}

migrations=$(query "SELECT COUNT(*) FROM schema_migrations;")
imbalance=$(query "SELECT COALESCE(SUM(amount), 0) FROM ledger_entries;")
negative_wallets=$(query "SELECT COUNT(*) FROM wallet_accounts WHERE owner_type <> 'SYSTEM' AND balance < 0;")
orphan_entries=$(query "SELECT COUNT(*) FROM ledger_entries e LEFT JOIN wallet_accounts w ON w.id=e.account_id WHERE w.id IS NULL;")
active_states=$(query "SELECT (SELECT COUNT(*) FROM retreat_instances WHERE status='ACTIVE') + (SELECT COUNT(*) FROM expedition_instances WHERE status='ACTIVE') + (SELECT COUNT(*) FROM company_orders WHERE status='ACTIVE');")

[ "$migrations" -ge 13 ]
[ "$imbalance" = "0" ]
[ "$negative_wallets" = "0" ]
[ "$orphan_entries" = "0" ]
printf 'RESTORE_VERIFY_OK database=%s migrations=%s imbalance=%s negative_wallets=%s orphan_entries=%s active_states=%s\n' \
  "$restore_database" "$migrations" "$imbalance" "$negative_wallets" "$orphan_entries" "$active_states"
