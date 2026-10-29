#!/bin/bash
# PostgreSQL backup script for time-table.ir
# Usage: ./scripts/backup-db.sh
# Requires: pg_dump, DATABASE_URL environment variable

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_NAME="${PGDATABASE:-timetable}"
DB_USER="${PGUSER:-postgres}"
DB_HOST="${PGHOST:-localhost}"
DB_PORT="${PGPORT:-5432}"
DB_PASSWORD="${PGPASSWORD:-postgres}"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/timetable_${TIMESTAMP}.sql.gz"
RETENTION_DAYS="${RETENTION_DAYS:-7}"

mkdir -p "$BACKUP_DIR"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting backup of ${DB_NAME}..."

export PGPASSWORD="$DB_PASSWORD"

pg_dump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USER" \
  --dbname="$DB_NAME" \
  --verbose \
  --no-password \
  --format=custom \
  --compress=9 \
  --file="${BACKUP_FILE}"

if [ $? -eq 0 ]; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup completed: ${BACKUP_FILE}"
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup size: $(du -h "${BACKUP_FILE}" | cut -f1)"
else
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: Backup failed!" >&2
  exit 1
fi

# Retention: remove backups older than RETENTION_DAYS
find "$BACKUP_DIR" -name "timetable_*.sql.gz" -type f -mtime +$RETENTION_DAYS -delete

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Retention cleanup completed (keep ${RETENTION_DAYS} days)."
