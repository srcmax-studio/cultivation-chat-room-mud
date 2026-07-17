#!/bin/sh
set -eu

interval=${BACKUP_INTERVAL_SECONDS:-86400}
case "$interval" in
  *[!0-9]*|'') echo "BACKUP_INTERVAL_SECONDS must be a positive integer" >&2; exit 1 ;;
esac
if [ "$interval" -lt 60 ]; then
  echo "BACKUP_INTERVAL_SECONDS must be at least 60" >&2
  exit 1
fi

while true; do
  /bin/sh /opt/backup/backup-database.sh
  sleep "$interval" &
  wait $!
done
