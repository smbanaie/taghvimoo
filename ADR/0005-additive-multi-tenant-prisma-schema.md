# ADR 0005: Additive Multi-Tenant Evolution of Prisma Schema

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Engineering

## Context
The initial v1 Prisma schema (`User`, `EventType`, `Availability`, `BusyTime`, `Booking`) was strictly single-host. Moving abruptly to brand-new model names without transitional compatibility would break existing API routes, tests, and database-less fallback paths during Phase P0 stabilization.

## Decision
We evolved `prisma/schema.prisma` additively:
1. Retained `User`, `VerificationToken`, `EventType`, `Availability`, `BusyTime`, `Booking`, and `SmsLog` with all existing fields intact.
2. Added optional foreign keys (`businessId`, `branchId`, `memberId`, `staffMemberId`, `customerId`) and domain fields (`serviceKind`, `capacity`, `priceToman`, `requiresApproval`, `platformFeeToman`, `sourceChannel`, `paymentMethod`, `paymentStatus`) to existing models so single-host routes work seamlessly while multi-tenant routes onboard.
3. Introduced full Phase P1–P4 domain models (`Business`, `Branch`, `BusinessMember`, `ServiceStaff`, `IntakeFormField`, `BookingIntakeAnswer`, `MembershipPlan`, `CustomerMembership`, `RescheduleRequest`, `PaymentTransaction`, `LedgerEntry`, `PayoutRequest`, `Coupon`, `ReferralReward`, `ClientNote`, `ChatThread`, `ChatMessage`, `NotificationPreference`, `NotificationOutbox`, `RefreshToken`).

## Consequences
- Positive: Zero regression in existing API routes and migrations; `prisma validate` and strict TypeScript compile against the full target domain model immediately.
- Positive: Database-less preview fallback stores remain decoupled behind repository interfaces (`src/lib/*/repository.ts`).
- Negative: Nullable `businessId`/`memberId` columns on legacy tables will need a backfill & `NOT NULL` tightening migration once Phase P1 onboarding backfills default businesses for legacy users.
