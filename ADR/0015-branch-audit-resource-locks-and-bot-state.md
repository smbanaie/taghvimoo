# ADR 0015: Branch-Scoped Audit Logs, Resource-Level Booking Locks & Persistent Bot State

- **Status:** Accepted
- **Date:** 2026-12-31
- **Owners:** Engineering / Security

## Context
A post-commit audit of `ddfd63d` identified four structural gaps:
1. Client-supplied booking `endTime` values and skipped working-hours validation allowed arbitrary/past/overlapping slots across web, bot, and reschedule paths.
2. Narrow per-slot advisory locks (`booking:<service>:<startISO>`) failed to serialize staggered overlapping intervals (e.g., `10:00` vs `10:15`) or different services sharing the same staff member.
3. Bot linking codes and webhook deduplication lived only in process memory and marked messages seen before processing completed.
4. `BusinessAuditLog` lacked a first-class `branchId` column, forcing branch managers/operators to receive post-filtered, incorrectly counted operational audit logs.

## Decision
1. **Shared Availability & Server-Derived Duration:** Introduce `validateBookingWindowAndAvailability` in `src/lib/scheduling/slots.ts`, used by web `POST /api/bookings`, bot bookings, `PATCH /api/v1/reschedule-requests/[id]`, and `PATCH /api/bookings/[id]`. Reject mismatched client `endTime` payloads.
2. **Sorted Resource-Level Advisory Locks:** Replace exact-start locks with deterministic sorted `staff:<id>` and `event:<id>` advisory locks (`acquirePgBookingLocks` / `withBookingResourceLocks`), selecting staff inside the locked transaction.
3. **Persistent Bot State & Mark-After-Success:** Store Telegram link-code hashes and Telegram/Instagram processed event keys in the existing `VerificationToken` table (with memory fallback), consuming link codes atomically and marking webhook IDs processed only after handler completion.
4. **First-Class `BusinessAuditLog.branchId`:** Add nullable `branchId` plus index `(businessId, branchId, createdAt)` to `BusinessAuditLog`, populate it from explicit input or `metadata.branchId`, and push role/branch visibility predicates directly into Prisma `where` clauses so `count()` is exact.
5. **Strict Branch Matching & Invitation Races:** Add `strictBranchMatch` (never treating `null === null` as matching for branch-scoped roles), require `branchId` for both `BRANCH_MANAGER` and `OPERATOR`, enforce `canActorGrantRole` on invitation revoke, use conditional `updateMany` on resend/revoke, and verify `inviteToken` hashes when provided.

## Consequences
- Overlapping and cross-service booking races serialize safely across workers and support group classes (`capacity > 1`) without risky global exclusion constraints.
- Bot state survives process restarts and multi-instance deployments when PostgreSQL is active, and failed webhook executions remain retryable.
- Forward-compatible additive migration `20261231000002_audit_branch_scope` requires syncing `prisma/schema.test.prisma` and verifying against live PostgreSQL 18 in CI.
