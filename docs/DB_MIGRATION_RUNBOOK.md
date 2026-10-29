# Database Migration & Recovery Runbook — time-table.ir

## Overview

This document covers migration deployment, rollback strategy, and disaster recovery for the time-table.ir PostgreSQL database.

---

## 1. Migration Strategy

### Additive-only migrations

All schema changes follow these rules:

1. **Additive first**: New nullable columns, tables, and indexes are deployed before application code that uses them.
2. **No destructive changes**: Do not drop columns or tables in the same deploy that removes their usage.
3. **Two-step removal**: 
   - Step 1: Stop writing to the column/table (deploy app change).
   - Step 2: After confirming no data loss, drop in a later migration.
4. **Prisma migrations**: Use `prisma migrate dev` locally and `prisma migrate deploy` in production.

### Running migrations

```bash
# Production
DATABASE_URL="..." npx prisma migrate deploy

# Local
DATABASE_URL="..." npx prisma migrate dev --name <migration_name>

# Reset local (dev only)
DATABASE_URL="..." npx prisma migrate reset
```

---

## 2. Rollback Strategy

### Preferred: Forward-compatible changes

Prefer forward-only migrations that can coexist with both old and new code versions. This avoids destructive rollbacks.

### Restore-based recovery (for destructive changes)

If a migration cannot be reversed safely:

1. Stop the application.
2. Restore the pre-migration database backup.
3. Deploy the previous application version.
4. Investigate and plan a forward fix.

**Never** assume `prisma migrate --rollback` is safe after new data has been written.

---

## 3. Backup & Recovery

### Automated backups

Run `scripts/backup-db.sh` on a schedule (e.g., hourly via cron or systemd timer):

```bash
# Example cron entry (hourly)
0 * * * * /path/to/time-table.ir/scripts/backup-db.sh >> /var/log/timetable-backup.log 2>&1
```

### Backup configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `BACKUP_DIR` | `./backups` | Directory for backup files |
| `PGHOST` | `localhost` | PostgreSQL host |
| `PGPORT` | `5432` | PostgreSQL port |
| `PGUSER` | `postgres` | PostgreSQL user |
| `PGDATABASE` | `timetable` | Database name |
| `PGPASSWORD` | `postgres` | PostgreSQL password |
| `RETENTION_DAYS` | `7` | Days to retain backups |

### Recovery (restore from backup)

```bash
# Stop the application first

# Restore from a custom-format backup
pg_restore \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USER" \
  --dbname="$DB_NAME" \
  --verbose \
  --clean \
  --if-exists \
  --no-password \
  /path/to/timetable_20261028_120000.sql.gz

# Restore from a plain SQL dump
psql \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USER" \
  --dbname="$DB_NAME" \
  --no-password \
  < /path/to/timetable_20261028_120000.sql
```

### Recovery Point Objective (RPO)

- Hourly automated backups → RPO of up to 1 hour.
- For lower RPO, enable PostgreSQL Point-in-Time Recovery (PITR) with WAL archiving.

### Recovery Time Objective (RTO)

- Target: < 30 minutes (restore from backup + deploy app).
- **Test restores monthly** to verify RTO.

---

## 4. Backup verification

Run a restore drill to a staging environment:

```bash
# 1. Take a production backup
./scripts/backup-db.sh

# 2. Restore to staging database
pg_restore --dbname=timetable_staging ./backups/timetable_*.sql.gz

# 3. Run migrations against restored data
DATABASE_URL="staging_url" npx prisma migrate deploy

# 4. Run test suite
npm run test:e2e -- --project chromium
```

Document results in the backup log.

---

## 5. Emergency contacts

| Role | Contact |
|------|---------|
| Database owner | [DBA email] |
| On-call engineer | [On-call email] |
| Hosting provider | [Provider support] |

---

## 6. Checklist before production launch

- [ ] Automated backups scheduled (hourly)
- [ ] Backup restoration drill completed
- [ ] RPO and RTO documented and agreed
- [ ] Migration rollback procedure tested
- [ ] Prisma migrations reviewed for destructive changes
- [ ] Database credentials stored in secrets manager (not in code)
- [ ] Connection pooling configured (PgBouncer recommended for serverless)
- [ ] Database monitoring and alerting configured (connections, slow queries, replication lag)
