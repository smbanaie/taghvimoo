# ADR 0006: Multi-Tenant Scheduling, Custom Intake Validation, Approval Queues & Header Uploads

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Engineering / Product

## Context
Phase P1 transforms `time-table.ir` from a single-host booking prototype into a multi-tenant scheduling and discovery marketplace serving multi-branch businesses (barbershops, dental clinics, fitness clubs, and technical consulting practices). Several architectural invariants needed explicit contracts:
1. Unique public URLs (`/[slug]`) with public/private marketplace visibility isolation (`isPublic` + `status === 'ACTIVE'`).
2. Multi-staff concurrent capacity at a single branch (e.g., two barbers serving two clients at 10:00, or a group Pilates class supporting `capacity > 1`) plus "First Available" auto-assignment (`staffMemberId = 'any'`).
3. Custom pre-booking intake forms (e.g., current data stack, problem summary) validated on the server before creating bookings.
4. Host approval queues (`PENDING_APPROVAL`) and customer reschedule requests (`RescheduleRequest`).
5. Branded business headers via both curated local preset themes and custom image uploads without risking arbitrary file execution or unsafe SVG XSS.

## Decision
1. **Slug Normalization, Reservation & Public Visibility Gate:**
   - Business slugs are normalized to lowercase `[a-z0-9-]` (3–48 chars) and checked against `RESERVED_SLUGS` (`api`, `auth`, `dashboard`, `onboarding`, `admin`, `book`, `assets`, `public`, etc.) as well as uniqueness across `Business.slug`.
   - `GET /api/v1/marketplace/search` strictly enforces `isPublic = true AND status = 'ACTIVE'`, preventing private/unlisted businesses from leaking into marketplace discovery while still allowing direct `/[slug]` link access when `status === 'ACTIVE'`.
2. **Staff-Scoped Concurrent Slot & Buffer Engine (`src/lib/scheduling/slots.ts`):**
   - Each `Service` maps to assigned `BusinessMember` records via `ServiceStaff`.
   - For 1-on-1 services (`capacity === 1`), a slot `[start, end]` is available if *at least one* candidate staff member has no blocking booking overlapping `[start - bufferBeforeMin, end + bufferAfterMin]`.
   - For group sessions (`capacity > 1`), slot availability checks total non-cancelled/non-rejected overlapping bookings against `capacity` and surfaces `remainingSpots`.
   - `POST /api/bookings` always resolves and assigns a concrete `staffMemberId` server-side inside the slot verification check (never trusting client slot state).
3. **Server-Validated Dynamic Intake Forms:**
   - Each `Service` defines ordered `IntakeFormField` items (`text`, `textarea`, `select`, `multiselect`, `checkbox`, `number`).
   - `POST /api/bookings` fetches the service's intake schema server-side, enforces required fields, and persists sanitized `BookingIntakeAnswer` rows transactionally with the booking.
4. **Approval State Machine & Customer Reschedule Requests:**
   - Services with `requiresApproval = true` initialize bookings in `PENDING_APPROVAL` status (blocking the slot until approved or rejected). Owners approve (`confirmed`) or reject (`rejected` + `rejectionReason`) via `PATCH /api/bookings/[id]` after `requireBusinessRole` verification.
   - Customers submit proposed new timestamps (`POST /api/v1/reschedule-requests`) validated against attendee phone / customer ID; business owners approve or reject via `PATCH /api/v1/reschedule-requests/[id]`, re-checking staff overlap before moving the booking.
5. **Validated Header Uploads & Curated Presets:**
   - `POST /api/v1/uploads/header` requires an authenticated session, rejects payloads > 2 MB, verifies magic bytes for `PNG`, `JPEG`, and `WebP` (disallowing SVG/HTML), and serves uploaded banners via `GET /api/v1/uploads/[id]` with `X-Content-Type-Options: nosniff`.
   - Category-matched local preset banners (`/public/assets/presets/*.jpg`) work offline and with zero external CDN dependencies.
6. **Super Admin Moderation (`SUPER_ADMIN`):**
   - Platform-level moderation (`GET/PATCH /api/v1/admin/businesses`) checks `isSuperAdminSession()` backed by `SUPER_ADMIN_PHONES` (with `+989120000000` enabled in non-production) to verify, suspend, or toggle `isPublic` across tenants.

## Consequences
- **Positive:** Prevents double bookings across concurrent branch specialists, enforces zero leak of private businesses in marketplace search, blocks XSS/executable uploads via magic-byte checks, and keeps all P1 workflows functional both on PostgreSQL and in the `globalThis` fallback store.
- **Mitigations:** Uploaded header binaries stored in memory/DB during early MVP must migrate to S3-compatible object storage with signed upload URLs in production scale-out (tracked in `Task-List.md` / P4).
- **Affected Modules:** `src/lib/tenants/*`, `src/lib/scheduling/slots.ts`, `src/lib/uploads/header-store.ts`, `src/app/api/bookings/*`, `src/app/api/v1/businesses/*`, `src/app/api/v1/services/*`, `src/app/api/v1/reschedule-requests/*`, `src/app/api/v1/admin/businesses/*`, `src/app/api/v1/marketplace/search/*`, `src/app/[username]/page.tsx`, `src/app/onboarding/page.tsx`, `src/app/dashboard/*`, `src/app/admin/page.tsx`.
