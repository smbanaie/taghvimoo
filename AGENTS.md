# Engineering & AI Agent Guidelines (`AGENTS.md`) — time-table.ir

This file defines mandatory architectural, security, localization, and testing rules for engineers and AI coding agents working on `time-table.ir`.

---

## 1. Repository Mental Model & Current Caveats

- **Current Phase:** Multi-tenant scheduling, membership, and marketplace platform (Web + Telegram/Instagram bots + API v1 for mobile clients).
- **Verified Resolved From Early MVP:**
  - `src/app/dashboard/layout.tsx` now authenticates via `/api/v1/auth/me` (no `document.cookie` session parsing).
  - `src/app/dashboard/event-types/page.tsx` and `src/app/dashboard/profile/page.tsx` are backed by real `/api/v1/*` routes (Prisma with in-memory fallback when `DATABASE_URL` is unset).
  - `src/app/[username]/page.tsx` resolves real business slugs and live calculated slots via `/api/v1/public/*`.
  - `src/components/ui/jalali-date-picker.tsx` renders a genuine Jalali calendar grid with `jalaali-js`.
- **Current Environment Caveats:**
  - Local/preview runtimes without `DATABASE_URL` use in-memory fallback repositories (`globalThis` Maps); production deployments require PostgreSQL 18 (`prisma migrate deploy`) and `TRUSTED_PROXY_HOPS` configured accurately for reverse proxies.
  - Before deploying migration `20261231000000_operator_role_and_invitations` to any pre-existing PostgreSQL database, verify `_prisma_migrations` checksums because the enum `ALTER TYPE` was split from table creation in `20261231000001`.

---

## 2. Non-Negotiable Engineering Invariants

### 2.1 Date, Time & Calendar Rules
1. **Gregorian UTC in Backend/DB:** All database timestamps (`startTime`, `endTime`, `expiresAt`, `createdAt`) MUST be stored as Gregorian UTC (`TIMESTAMPTZ` / ISO-8601).
2. **Jalali Only at Presentation/Input:** Convert dates via `src/lib/jalali/adapter.ts` (`jalaali-js`). Never perform slot overlap, lead time, or billing-cycle math on Jalali strings.
3. **Week Start & Timezone:** Default timezone is `Asia/Tehran` (with full IANA support). Weekdays are indexed `0 = شنبه (Saturday)` through `6 = جمعه (Friday)`.

### 2.2 Scheduling & Concurrency Safety
1. **No Client-Trusted Slots:** Always revalidate slot availability and capacity inside a PostgreSQL transaction (`SELECT ... FOR UPDATE` or exclusion constraint) when creating or rescheduling a booking.
2. **Multi-Staff Awareness:** Conflict checks must be scoped to `(staffMemberId, startTime, endTime)` for 1-on-1 services (so multiple barbers/dentists in one branch can serve different clients at the same time) and to `capacity` for group classes.

### 2.3 Financial & 1% Platform Fee Rules
1. **Integer Currency Only:** Store all prices, discounts, fees, and ledger balances as integer Tomans (or Rials) — never floats.
2. **Immutable Ledger:** Never mutate `PaymentTransaction` amounts or delete `LedgerEntry` rows. Adjustments/refunds append compensating ledger entries.
3. **1% Commission:** Platform fee calculation (`Math.round(netAmount * 0.01)`) must live in a single shared domain helper tested with unit tests (covering online, cash, and discounted amounts).
4. **Payment Idempotency:** Payment gateway verification callbacks must be idempotent using gateway `authority`/`refId` unique keys.

### 2.4 Multi-Tenancy, RBAC & Privacy
1. **Server-Side Ownership Checks:** Every query/mutation on `Business`, `Branch`, `Service`, `Booking`, `Coupon`, `ClientNote`, or `ChatThread` MUST verify `session.userId` + `BusinessMember` role against the target `businessId`.
2. **Private Consultant Notes Isolation:** `ClientNote` routes MUST enforce `authorMemberId === currentMember.id` when `visibility === 'AUTHOR_ONLY'`. Never serialize private notes into any customer-facing or public API response.
3. **Public vs. Private Businesses:** Directory, search, and recommendation queries MUST include `isPublic = true AND status = 'ACTIVE'`.

### 2.5 Localization & RTL Discipline
1. **No Hardcoded UI Strings:** Place all Persian copy in `src/lib/translations/fa.ts` (and fix existing corrupted strings such as `ورstieg`).
2. **Proper Persian Typography:** Use Zero-Width Non-Joiner (نیم‌فاصله, `\u200C`) consistently (e.g., `می‌شود`, `نوبت‌ها`, `برنامه‌ریزی`), `dir="rtl"`, and CSS logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`) so RTL and LTR layouts stay clean.

### 2.6 Omnichannel Notifications & Outbox
1. Never await external SMS/Telegram/Push HTTP calls inside DB transactions or block HTTP responses on provider uptime.
2. Write notification jobs to `NotificationOutbox` within the transaction and dispatch asynchronously.
3. Never log plaintext OTP codes, secrets, or sensitive medical/consulting intake answers.

### 2.7 Dual-Database Strategy & Mandatory `DATABASE-DESIGN.md` Sync
1. **Primary / Production DB (PostgreSQL 18):** `prisma/schema.prisma` is the canonical PostgreSQL schema for development & production (`docker-compose.prod.yml` runs PostgreSQL 18 + `prisma migrate deploy`).
2. **Test DB (SQLite):** Automated tests use `prisma/schema.test.prisma` (`provider = "sqlite"`, generated cleanly via `npm run db:test:sync` / `npm run db:test:push`). Never manually diverge `schema.test.prisma` from `schema.prisma`.
3. **Mandatory Documentation Update on Every Schema Change:** Whenever ANY table, column, enum, constraint, index, or relation in `prisma/schema.prisma` is added or modified, you MUST in the same change:
   - Add a forward-compatible PostgreSQL migration under `prisma/migrations/`.
   - Regenerate `prisma/schema.test.prisma` via `npm run db:test:sync`.
   - Update **`DATABASE-DESIGN.md`** (ERD diagram, table definition, indexes, and relation descriptions) to reflect the exact new schema.
   - Add or update an Architecture Decision Record in `/ADR/`.

---

## 3. Security Checklist for Every PR

- [ ] All request bodies validated with `Zod` on the server.
- [ ] Cookie-based web mutations protected by CSRF; mobile clients use `Authorization: Bearer` tokens.
- [ ] No `process.env.*` secrets referenced in `'use client'` files (remove `NEXTAUTH_SECRET` from `session-client.ts`).
- [ ] Rate limiting applied to OTP, booking creation, search, coupons, and chat endpoints.
- [ ] Upload endpoints validate MIME type, file size, and store in object storage (not local container disk).
- [ ] Sensitive admin mutations record an immutable `BusinessAuditLog` entry scoped to `businessId`.

---

## 4. Architecture Decision Records (ADRs)

1. **Mandatory ADR Creation:** Every significant architectural decision — including database schema changes, auth/session model updates, payment/ledger rules, API versioning, mobile/bot protocols, or third-party provider integrations — MUST be documented in `/ADR/NNNN-kebab-case-title.md` using the template in `/ADR/README.md`.
2. **Lifecycle:** Never overwrite historical accepted ADRs silently. If a decision changes, mark the old ADR `Superseded by ADR-XXXX` and add a new numbered ADR.
3. **Index Sync:** Update the table in `/ADR/README.md` whenever a new ADR is added or its status changes.

---

## 5. Testing & Quality Gates

1. **No Silent-Pass Tests:** Playwright E2E tests MUST NOT wrap assertions in `if (count > 0)` that pass when data is missing. Seed or create prerequisites via API and assert real state transitions.
2. **Required Checks Before Merge:**
   - `npm run lint` (0 warnings/errors)
   - `npx tsc --noEmit` (strict TypeScript pass)
   - `npm run db:test:push` + SQLite relational test verification
   - Unit/integration tests (Jalali conversions, 1% fee ledger, concurrent booking race condition test)
   - Playwright E2E suite covering Super Admin, Business Admin, Staff, Customer, and Bot/Mobile API contracts.
