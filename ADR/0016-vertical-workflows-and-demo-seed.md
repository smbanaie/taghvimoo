# ADR 0016: Vertical Workflows, Holiday Overrides & Preview Demo Seed

- **Status:** Accepted
- **Date:** 2027-01-01
- **Owners:** Engineering / Product

## Context
Walkthroughs of all five vertical sample businesses (salon, dental clinic, data consulting, Pilates gym, and private executive coaching) showed missing daily front-desk workflows: walk-in/phone booking entry, attendance check-in/roster, completion and no-show statuses, cash settlement action, holiday/leave blocking, consulting meeting links and deposit percentages, membership plan deletion, optional private-page passcode protection, and realistic demo bookings in database-less preview mode.

## Decision
1. **Additive schema migration (`20270101000000_vertical_features`):**
   - `Business.accessPasscodeHash` (`TEXT NULL`): stores an `scryptSync` + random-salt hash checked via `timingSafeEqual` before exposing slots on private businesses. The hash is never serialized to clients.
   - `EventType.meetingUrl` (`TEXT NULL`) and `EventType.depositPercent` (`INT NOT NULL DEFAULT 0`): validated to `https?://` and integer `0..99`.
   - `Booking.meetingUrl` (`TEXT NULL`), `Booking.checkedInAt` (`TIMESTAMPTZ NULL`), and `Booking.bookingOrigin` (`TEXT NULL`): snapshots the service's online meeting link and tracks check-in plus `ONLINE` / `WALK_IN` / `PHONE` / `STAFF` origin.
2. **Reuse existing `BusyTime` model for holidays & leave:** Added `/api/availability/overrides` and enforced `BusyTime` overlap checks in both `validateBookingWindowAndAvailability()` and `getAvailableSlotsForDate()`.
3. **Front-desk booking operations & safe exports:** Added `complete`, `no_show`, `mark_paid_cash`, `check_in`/`uncheck_in`, and `set_meeting_url` actions with RBAC and audit logging, plus formula-injection-neutralized CSV exports for bookings and clients.
4. **Preview-only demo bookings (`src/lib/bookings/demo-seed.ts`):** Seeded exclusively when `DATABASE_URL` is unset so production databases are never polluted.
5. **Audit hardening:**
   - Restored post-commit `eventDispatcher.broadcast()` plus `branchId`, `ipAddress`, and `sanitizeAuditMetadata()` on Telegram DB approve/reject paths.
   - Hardened `getClientIp()` to respect `TRUSTED_PROXY_HOPS` rather than blindly reading the leftmost spoofable `X-Forwarded-For` entry.
   - Made ownership-transfer `confirmText` strictly required.
   - Split E2E Telegram webhook assertions into fail-closed checks plus secret-gated full flow checks with unique `update_id` values.

## Consequences
- All five vertical businesses can complete core real-life daily operations end-to-end with zero breaking changes to existing API contracts.
- Private businesses gain optional passcode protection without leaking plaintext secrets or hashes.
- Live PostgreSQL 18 execution of migration `20270101000000_vertical_features` and checksum check for previously rewritten `20261231000000` remain required prior to production deploy.
