# ADR 0012: Dual Database (SQLite Test / PostgreSQL 18 Prod), Business Admin Audit Log & Monthly Management Reports

- **Status:** Accepted
- **Date:** 2026-12-02
- **Owners:** Engineering / Architecture

## Context
1. Running automated tests against PostgreSQL requires booting Docker containers in every CI or sandbox environment, whereas production requires PostgreSQL 18 with reliable, automated `prisma migrate deploy` orchestration.
2. Business owners need full transparency and accountability over every administrative/staff action performed in their workspace (`BusinessAuditLog`), visible right alongside the unified Inbox (`صندوق پیام`).
3. Both Business Owners and Platform Super Admins need comprehensive monthly Jalali management reports tracking registrations/signups, memberships, cancellations (plus cancellation rate), revenue breakdowns, and 1% platform fees.

## Decision
1. **PostgreSQL 18 Production Stack:** Added `docker-compose.prod.yml` with `postgres:18-alpine` (PG 18 `/var/lib/postgresql` persistent volume), a dedicated `migrator` target in `Dockerfile`, a one-shot `migrate` service (`npx prisma migrate deploy`) gating `app` startup, and an optional `seed` profile.
2. **SQLite Test Database (`prisma/schema.test.prisma`):** Created `scripts/sync-sqlite-schema.mjs` (`npm run db:test:sync` / `npm run db:test:push`) to deterministically derive `prisma/schema.test.prisma` (`provider = "sqlite"`) and generate `node_modules/.prisma/test-client` from the canonical PostgreSQL `prisma/schema.prisma`.
3. **Mandatory Schema Documentation Sync:** Added `DATABASE-DESIGN.md` and updated `AGENTS.md` (§2.7) so every future change to `prisma/schema.prisma` must update PostgreSQL migrations, `prisma/schema.test.prisma`, `DATABASE-DESIGN.md`, and `/ADR/`.
4. **Business Audit Log (`BusinessAuditLog`):** Added `BusinessAuditLog` model + migration `20261203000000_p4_business_audit_log`, repository (`src/lib/audit/repository.ts`), RBAC-protected API (`GET /api/v1/audit-logs`), dashboard view (`/dashboard/audit-logs`) positioned next to `/dashboard/inbox`, and instrumentation across all business/branch/staff/service/booking/coupon/membership/finance/note/chat mutations.
5. **Monthly Management Reports:** Created `src/lib/reports/monthly.ts` and endpoints `/api/v1/reports/monthly` (per-business monthly report) and `/api/v1/admin/reports/monthly` (platform-wide monthly user signups, business registrations, memberships, cancellations, revenue, and 1% fees), integrated into `/dashboard/reports` and `/admin`.

## Consequences
- **Positive:** Tests can verify real relational SQL/Prisma transactions locally via SQLite in milliseconds while production runs hardened PostgreSQL 18 migrations; business managers have an immutable audit trail next to their inbox and monthly executive reporting.
- **Negative / Mitigations:** Engineers must run `npm run db:test:sync` and update `DATABASE-DESIGN.md` whenever `prisma/schema.prisma` changes (enforced via `AGENTS.md` §2.7).
- **Affected Modules:** `prisma/schema.prisma`, `prisma/schema.test.prisma`, `scripts/sync-sqlite-schema.mjs`, `docker-compose.prod.yml`, `Dockerfile`, `DATABASE-DESIGN.md`, `AGENTS.md`, `src/lib/audit/*`, `src/lib/reports/monthly.ts`, `src/app/dashboard/audit-logs/page.tsx`, `src/app/dashboard/reports/page.tsx`, `src/app/admin/page.tsx`.
