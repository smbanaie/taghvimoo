# Database Design Document (`DATABASE-DESIGN.md`) — وقت من (Vaght.Me)

> **Synchronization Policy (Mandatory per `AGENTS.md` §2.7):**
> This document is the single source of truth for the relational database architecture of `Vaght.Me` (**وقت من**).
> **Every change** to `prisma/schema.prisma` (models, columns, enums, relations, constraints, or indexes) **must** update:
> 1. `prisma/migrations/` (forward-compatible PostgreSQL migration)
> 2. `prisma/schema.test.prisma` (via `npm run db:test:sync`)
> 3. `DATABASE-DESIGN.md` (this file)
> 4. `/ADR/NNNN-*.md` (Architecture Decision Record)

---

## 1. Dual-Database Architecture

| Environment | Engine | Schema File | Client Output | Lifecycle Command |
|---|---|---|---|---|
| **Main / Production / Staging** | **PostgreSQL 18** (`postgres:18-alpine`) | `prisma/schema.prisma` | `@prisma/client` | `npx prisma migrate deploy` (automated via `docker-compose.prod.yml` `migrate` service) |
| **Automated Test Suite** | **SQLite 3** (`file:./test.db`) | `prisma/schema.test.prisma` *(auto-generated)* | `node_modules/.prisma/test-client` | `npm run db:test:push` |
| **Local UI Sandbox (No DB)** | In-memory `globalThis` store | — | Fallback when `DATABASE_URL` unreachable | `npm run dev` |

### Why Two Schemas Synchronized Automatically?
- Prisma 5 does not allow dynamic `provider` switching via environment variables inside a single `schema.prisma`, and SQLite does not support native PostgreSQL `enum` types or `JSONB` columns identically.
- `scripts/sync-sqlite-schema.mjs` deterministically compiles `prisma/schema.prisma` into `prisma/schema.test.prisma`:
  - Switches `provider` to `sqlite` using `TEST_DATABASE_URL`.
  - Strips `enum` declarations and maps enum fields to `String` (preserving default literals).
  - Maps `Json` / `JSONB` columns to `String` (serialized JSON) and removes PostgreSQL `@db.*` modifiers.
  - Preserves **100% of all 29 tables, foreign keys, unique constraints, and composite indexes**.

---

## 2. Core Data Invariants

1. **Gregorian UTC Timestamps:** All `DateTime` columns (`startTime`, `endTime`, `startsAt`, `expiresAt`, `createdAt`, etc.) are stored in Gregorian UTC (`TIMESTAMP(3)`). Jalali dates are computed at display/input time via `src/lib/jalali/adapter.ts` (`Asia/Tehran`), except display-only `Booking.jalaliDateFa`.
2. **Integer Currency Only:** All financial values (`priceToman`, `grossAmountToman`, `discountAmountToman`, `netAmountToman`, `basePlatformFeeToman`, `platformFeeDiscountToman`, `platformFeeToman`, `merchantNetToman`, `balanceAfterToman`) are stored as signed/unsigned integer **Tomans** — never floating point.
3. **Immutable Append-Only Ledger:** `LedgerEntry` rows are never updated or deleted; refunds and payouts append compensating signed entries.
4. **Configurable 3% Standard / 5% Pro Platform Commission & Fee Waivers:** Standard fee rate is `300` bps (`3%`, `FeeTier.STANDARD_3PCT`, computed via `Math.round(netAmountToman * 0.03)`). The `FeeTier.PRO_5PCT` tier (`500` bps = `5%`) is reserved for upcoming professional features. Super Admins can assign per-business overrides (`Business.platformFeeRateBps`, e.g., `0` bps = free for early-adopter businesses) with optional UTC expiration (`platformFeeExpiresAt`) and note (`platformFeeNote`). Every `Booking`, `CustomerMembership`, and `PaymentTransaction` snapshots `basePlatformFeeToman`, `platformFeeDiscountToman` (waiver/discount), and net `platformFeeToman` deducted from the merchant ledger.
5. **Strict Multi-Tenant Isolation & Auditability:** Every tenant resource carries `businessId` (and optionally `branchId`). Business admin/manager/staff mutations append an immutable row to `BusinessAuditLog`.

---

## 3. Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    User ||--o{ RefreshToken : "has sessions"
    User ||--o{ Business : "owns (ownerId)"
    User ||--o{ BusinessMember : "works at"
    User ||--o{ Booking : "hosts / books"
    User ||--o{ CustomerMembership : "subscribes"
    User ||--o{ PaymentTransaction : "pays"
    User ||--o{ ReferralReward : "refers / referred"
    User ||--o{ NotificationPreference : "configures"
    User ||--o{ InAppNotification : "receives"
    User ||--o{ NotificationOutbox : "queued delivery"
    User ||--o{ BusinessAuditLog : "performs actions"
    User ||--o{ BusinessInvitation : "accepts invite"

    Business ||--o{ Branch : "has branches"
    Business ||--o{ BusinessMember : "has team"
    Business ||--o{ BusinessInvitation : "invites members"
    Business ||--o{ EventType : "offers services"
    Business ||--o{ MembershipPlan : "defines gym plans"
    Business ||--o{ CustomerMembership : "tracks active passes"
    Business ||--o{ Booking : "receives bookings"
    Business ||--o{ Coupon : "issues discounts"
    Business ||--o{ PaymentTransaction : "processes payments"
    Business ||--o{ LedgerEntry : "tracks balance"
    Business ||--o{ PayoutRequest : "requests settlement"
    Business ||--o{ ClientNote : "private CRM notes"
    Business ||--o{ ChatThread : "customer threads"
    Business ||--o{ BusinessAuditLog : "records audit trail"

    Branch ||--o{ BusinessMember : "assigns staff"
    Branch ||--o{ BusinessInvitation : "scopes invite"
    Branch ||--o{ EventType : "hosts service"
    Branch ||--o{ Booking : "serves booking"

    BusinessMember ||--o{ ServiceStaff : "assigned to"
    BusinessMember ||--o{ Availability : "weekly hours"
    BusinessMember ||--o{ BusyTime : "blocked intervals"
    BusinessMember ||--o{ Booking : "serves 1:1 / class"
    BusinessMember ||--o{ ClientNote : "authors note"
    BusinessMember ||--o{ BusinessInvitation : "sends invite"

    EventType ||--o{ ServiceStaff : "staffed by"
    EventType ||--o{ IntakeFormField : "requires intake"
    EventType ||--o{ Booking : "booked via"

    Booking ||--o{ BookingIntakeAnswer : "stores answers"
    Booking ||--o{ RescheduleRequest : "change requests"
    Booking ||--o{ PaymentTransaction : "paid by"
    Booking ||--o{ ClientNote : "linked notes"
    Booking ||--o{ ChatThread : "linked chat"

    IntakeFormField ||--o{ BookingIntakeAnswer : "answered in"
    MembershipPlan ||--o{ CustomerMembership : "instantiates"
    MembershipPlan ||--o{ PaymentTransaction : "purchased via"
    Coupon ||--o{ Booking : "applied to"
    PaymentTransaction ||--o{ LedgerEntry : "credits/debits"
    ChatThread ||--o{ ChatMessage : "contains"
    User ||--o{ UserBusinessList : "curates lists"
    User ||--o{ UserActivityEvent : "generates tracking events"
    UserBusinessList ||--o{ UserBusinessListItem : "contains"
    Business ||--o{ UserBusinessListItem : "saved in"
    Business ||--o{ UserActivityEvent : "tracked on"
```

---

## 4. Schema Summary by Domain (33 Models, 27 Enums)

### 4.1 Identity, Authentication & Referrals

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `User` | Core account (customers, staff, owners, super admins) | `id` (UUID PK), `phoneNumber` (UNIQUE), `name`, `timezone` (`Asia/Tehran`), `locale` (`fa`), `email` (UNIQUE?), `phoneVerified`, `platformRole` (`PlatformRole`), `telegramChatId` (UNIQUE?), `instagramPsid` (UNIQUE?), `referralCode` (UNIQUE?), `referredByUserId` | Self-relation `UserReferrals` (`SetNull`); parent to `Business`, `BusinessMember`, `Booking`, `RefreshToken`, `CustomerMembership`, `BusinessAuditLog`, etc. |
| `RefreshToken` | Mobile rotating refresh tokens + FCM device tokens | `id` (PK), `userId`, `tokenHash` (UNIQUE), `deviceInfo`, `fcmToken`, `expiresAt`, `revokedAt`. Indexes: `(userId)`, `(expiresAt)` | `user` -> `User` (`Cascade`) |
| `VerificationToken` | Hashed SMS OTP challenge tokens | `id` (PK), `identifier`, `token`, `expires`. Indexes: `(identifier)`, `(expires)` | Standalone challenge table |
| `ReferralReward` | Invite-a-friend rewards upon signup / first paid booking | `id` (PK), `referrerUserId`, `referredUserId`, `triggerEvent` (`RewardTrigger`), `rewardType` (`RewardType`), `rewardValue`, `status` (`RewardStatus`), `grantedAt`. Indexes: `(referrerUserId, status)`, `(referredUserId)` | `referrerUser`, `referredUser` -> `User` (`Cascade`) |

### 4.2 Multi-Tenancy, Branches, Staff & Services

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `Business` | Tenant workspace & public booking page (`/{slug}`) | `id` (PK), `ownerId`, `name`, `slug` (UNIQUE), `categoryId`, `description`, `headerType` (`HeaderType`), `headerImageUrl`, `presetThemeId`, `logoUrl`, `isPublic`, `status` (`BusinessStatus`), `requiresApprovalDefault`, `allowCashPayment`, `allowOnlinePayment`, `platformFeeRateBps` (default `300` = 3%), `feeTier` (`FeeTier`, default `STANDARD_3PCT`), `platformFeeExpiresAt?`, `platformFeeNote?`, `accessPasscodeHash?`. Indexes: `(ownerId)`, `(isPublic, status, createdAt)`, `(categoryId)` | `owner` -> `User` (`Cascade`); owns `Branch`, `BusinessMember`, `EventType`, `MembershipPlan`, `Booking`, `LedgerEntry`, `PayoutRequest`, `Coupon`, `ClientNote`, `ChatThread`, `BusinessAuditLog`, `UserBusinessListItem`, `UserActivityEvent` |
| `Branch` | Physical or virtual branch/location per business | `id` (PK), `businessId`, `name`, `city`, `neighborhood`, `address`, `latitude`, `longitude`, `phone`, `isDefault`, `isActive`. Indexes: `(businessId, isActive)`, `(city, neighborhood)` | `business` -> `Business` (`Cascade`) |
| `BusinessMember` | Staff, operators, branch managers, admins & owners | `id` (PK), `businessId`, `branchId?`, `userId`, `role` (`BusinessMemberRole`), `displayName`, `specialtyTitle`, `bio`, `avatarUrl`, `isBookable`, `isActive`, `deactivatedAt?`, `deactivatedByMemberId?`. Constraints: `UNIQUE(businessId, userId)`. Indexes: `(businessId, isBookable, isActive)`, `(branchId)` | `business` -> `Business` (`Cascade`), `branch` -> `Branch` (`SetNull`), `user` -> `User` (`Cascade`) |
| `BusinessInvitation` | Verified team invitations with hashed token & expiry | `id` (PK), `businessId`, `branchId?`, `phoneNumber`, `displayName`, `specialtyTitle?`, `role` (`BusinessMemberRole`, default `OPERATOR`), `isBookable`, `tokenHash` (UNIQUE), `status` (`BusinessInvitationStatus`), `invitedByMemberId?`, `acceptedByUserId?`, `expiresAt`, `acceptedAt?`, `revokedAt?`. Indexes: `(businessId, status, createdAt)`, `(phoneNumber, status)`, `(expiresAt)` | `business` -> `Business` (`Cascade`), `branch` -> `Branch` (`SetNull`), `invitedByMember` -> `BusinessMember` (`SetNull`), `acceptedByUser` -> `User` (`SetNull`) |
| `EventType` | Services, group classes, or gym drop-in passes | `id` (PK), `userId`, `businessId?`, `branchId?`, `serviceKind` (`ServiceKind`), `title`, `titleFa`, `description`, `descriptionFa`, `duration`, `bufferBeforeMin`, `bufferAfterMin`, `capacity`, `priceToman`, `requiresApproval`, `allowCash`, `allowOnline`, `isActive`, `bookingMinLead`, `meetingUrl?` (online session link), `depositPercent` (default `0`, integer `0..99`). Indexes: `(userId)`, `(businessId, isActive)`, `(isActive)` | `user` (`Cascade`), `business` (`Cascade`), `branch` (`SetNull`) |
| `ServiceStaff` | Many-to-many join between `EventType` and `BusinessMember` | Composite PK `(serviceId, memberId)`. Index: `(memberId)` | `service` -> `EventType` (`Cascade`), `member` -> `BusinessMember` (`Cascade`) |
| `IntakeFormField` | Dynamic pre-booking questions defined per service | `id` (PK), `serviceId`, `key`, `labelFa`, `fieldType` (`IntakeFieldType`), `optionsJson` (`Json?`), `isRequired`, `sortOrder`. Unique: `(serviceId, key)`. Index: `(serviceId, sortOrder)` | `service` -> `EventType` (`Cascade`) |

### 4.3 Availability, Scheduling & Intake Answers

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `Availability` | Weekly recurring schedule (`weekday` `0`=Saturday .. `6`=Friday) | `id` (PK), `userId`, `businessId?`, `branchId?`, `memberId?`, `weekday`, `startTime` (`HH:MM`), `endTime` (`HH:MM`), `isActive`. Indexes: `(userId, weekday)`, `(businessId, memberId, weekday)` | `user`/`business`/`member` (`Cascade`), `branch` (`SetNull`) |
| `BusyTime` | One-off date/time overrides or blocked periods | `id` (PK), `userId`, `businessId?`, `branchId?`, `memberId?`, `startAt`, `endAt`, `reason`, `isFullDay`. Indexes: `(userId, startAt, endAt)`, `(memberId, startAt, endAt)` | `user`/`business`/`member` (`Cascade`), `branch` (`SetNull`) |
| `Booking` | Core appointment / class / pass reservation | `id` (PK), `eventTypeId`, `userId?` (host), `businessId?`, `branchId?`, `staffMemberId?`, `customerId?`, `attendeeName`, `attendeePhone`, `attendeeEmail?`, `startTime` (UTC), `endTime` (UTC), `status` (`confirmed`, `pending`, `PENDING_APPROVAL`, `completed`, `no_show`, `cancelled`, `rejected`), `sourceChannel` (`SourceChannel`), `bookingOrigin?` (`ONLINE` / `WALK_IN` / `PHONE` / `STAFF`), `paymentMethod`, `paymentStatus`, `grossAmountToman`, `discountAmountToman`, `netAmountToman`, `basePlatformFeeToman`, `platformFeeDiscountToman`, `platformFeeToman`, `couponId?`, `customerMembershipId?`, `jalaliDateFa?`, `meetingUrl?`, `checkedInAt?`, `notes?`, `rejectionReason?`. Indexes: `(eventTypeId, startTime)`, `(userId, status)`, `(businessId, status, startTime)`, `(staffMemberId, startTime, endTime)`, `(startTime, endTime)`, `(attendeePhone)` | `eventType` (`Restrict`), `business`/`branch`/`staffMember`/`customer`/`coupon`/`customerMembership` (`SetNull`) |
| `BookingIntakeAnswer` | Customer responses to custom `IntakeFormField` prompts | `id` (PK), `bookingId`, `fieldId`, `valueJson` (`Json`). Unique: `(bookingId, fieldId)` | `booking` -> `Booking` (`Cascade`), `field` -> `IntakeFormField` (`Cascade`) |
| `RescheduleRequest` | Customer-submitted request to move booking to a new slot | `id` (PK), `bookingId`, `requestedByUserId?`, `proposedStartTime`, `proposedEndTime`, `reason?`, `status` (`RescheduleStatus`). Index: `(bookingId, status)` | `booking` (`Cascade`), `requestedByUser` (`SetNull`) |

### 4.4 Memberships, Payments, Coupons & Immutable 1% Ledger

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `MembershipPlan` | Gym/club monthly, quarterly, or session-pack plans | `id` (PK), `businessId`, `branchId?`, `nameFa`, `billingCycle` (`BillingCycle`), `durationDays`, `sessionCredits?`, `priceToman`, `isActive`. Index: `(businessId, isActive)` | `business` (`Cascade`), `branch` (`SetNull`) |
| `CustomerMembership` | Active customer subscription instance & remaining credits | `id` (PK), `planId`, `customerId`, `businessId`, `remainingCredits?`, `startsAt`, `expiresAt`, `status` (`MembershipStatus`), `basePlatformFeeToman`, `platformFeeDiscountToman`, `platformFeeToman`. Indexes: `(customerId, businessId, status)`, `(expiresAt)` | `plan` (`Restrict`), `customer`/`business` (`Cascade`) |
| `PaymentTransaction` | Idempotent online gateway (`ZarinPal`/`IDPay`) or cash payment record | `id` (PK), `bookingId?`, `membershipId?`, `businessId`, `customerId?`, `gateway` (`PaymentGateway`), `authority` (UNIQUE), `refId` (UNIQUE?), `amountToman`, `basePlatformFeeToman`, `platformFeeDiscountToman`, `platformFeeToman`, `merchantNetToman`, `status` (`TransactionStatus`). Indexes: `(businessId, status)`, `(bookingId)` | `business` (`Cascade`), `booking`/`membership`/`customer` (`SetNull`) |
| `LedgerEntry` | Append-only double-entry financial ledger per business | `id` (PK), `businessId?`, `transactionId?`, `entryType` (`LedgerEntryType`), `amountToman` (signed), `balanceAfterToman`. Indexes: `(businessId, createdAt)`, `(transactionId)` | `business`/`transaction` (`SetNull`) |
| `PayoutRequest` | Merchant Sheba (`IR...`) settlement requests reviewed by Super Admin | `id` (PK), `businessId`, `amountToman`, `shebaNumber`, `status` (`PayoutStatus`), `processedByAdminId?`. Index: `(businessId, status)` | `business` (`Cascade`), `processedByAdmin` (`SetNull`) |
| `Coupon` | Per-business promo codes (`PERCENT` or `FIXED` Toman) | `id` (PK), `businessId`, `code`, `discountType` (`CouponDiscountType`), `discountValue`, `maxUses?`, `usedCount`, `perUserLimit`, `minAmountToman`, `validFrom?`, `validUntil?`, `isActive`. Unique: `(businessId, code)`. Index: `(businessId, isActive)` | `business` (`Cascade`) |

### 4.5 Private Notes, Omnichannel Chat, Notifications & Audit Trail

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `ClientNote` | Private consultant/admin CRM notes & checklists per customer | `id` (PK), `businessId`, `authorMemberId`, `customerId`, `bookingId?`, `visibility` (`AUTHOR_ONLY` or `BUSINESS_STAFF`), `title`, `content`, `checklistJson?`, `colorTag?`, `attachmentsJson?`, `isArchived`, `deletedAt?`. Indexes: `(businessId, authorMemberId, deletedAt)`, `(businessId, customerId, deletedAt)` | `business`/`authorMember`/`customer` (`Cascade`), `booking` (`SetNull`) |
| `ChatThread` | Customer <-> Business conversation thread (optionally linked to a booking) | `id` (PK), `businessId`, `customerId`, `bookingId?`, `lastMessageAt`. Unique: `(businessId, customerId, bookingId)`. Indexes: `(businessId, lastMessageAt)`, `(customerId, lastMessageAt)` | `business`/`customer` (`Cascade`), `booking` (`SetNull`) |
| `ChatMessage` | Messages inside a `ChatThread` with read receipts | `id` (PK), `threadId`, `senderUserId?`, `senderType` (`ChatSenderType`), `body`, `attachmentsJson?`, `readAt?`. Index: `(threadId, createdAt)` | `thread` (`Cascade`), `senderUser` (`SetNull`) |
| `NotificationPreference` | Per-user channel opt-in matrix (`channel` x `eventType`) | `id` (PK), `userId`, `channel` (`NotificationChannel`), `eventType`, `isEnabled`. Unique: `(userId, channel, eventType)` | `user` (`Cascade`) |
| `InAppNotification` | Materialized bell/inbox alerts for logged-in users | `id` (PK), `userId`, `eventType`, `title`, `body`, `href?`, `readAt?`. Index: `(userId, readAt, createdAt)` | `user` (`Cascade`) |
| `NotificationOutbox` | Transactional outbox queue with idempotency key & retry backoff | `id` (PK), `userId?`, `channel`, `eventType`, `payloadJson` (`Json`), `status` (`OutboxStatus`), `attempts`, `nextRetryAt?`, `idempotencyKey` (UNIQUE). Index: `(status, nextRetryAt)` | `user` (`SetNull`) |
| `SmsLog` | Provider delivery audit (`kavenegar`, `sms_ir`, `farazsms`, `ghasedak`) | `id` (PK), `phone`, `provider`, `messageType`, `status`, `providerId?`, `error?`. Index: `(phone, createdAt)` | Standalone telemetry log |
| `BusinessAuditLog` | **Audit log of every Business Owner / Admin / Manager / Staff action** | `id` (PK), `businessId`, `branchId?`, `actorUserId?`, `actorName?`, `actorPhone?`, `actorRole`, `action`, `entityType`, `entityId?`, `summaryFa`, `metadataJson?` (`Json?`), `ipAddress?`, `createdAt`. Indexes: `(businessId, createdAt)`, `(businessId, branchId, createdAt)`, `(businessId, entityType, createdAt)`, `(actorUserId, createdAt)` | `business` -> `Business` (`Cascade`), `actorUser` -> `User` (`SetNull`) |

### 4.6 Customer Favorite Lists & Activity Tracking

| Model | Purpose | Key Columns & Constraints | Relations & Delete Rules |
|---|---|---|---|
| `UserBusinessList` | Default (`isDefault = true`) & custom favorite business lists per customer | `id` (PK), `userId`, `name`, `isDefault`, `description?`, `colorTag?`, `sortOrder`, `createdAt`, `updatedAt`. Unique: `(userId, name)`. Index: `(userId, isDefault)` | `user` -> `User` (`Cascade`); owns `UserBusinessListItem` |
| `UserBusinessListItem` | Saved business entry in a user list (supports manual & auto-booking sync) | `id` (PK), `listId`, `businessId`, `note?`, `source` (`MANUAL` / `AUTO_BOOKING`), `lastBookedAt?`, `lastBookedServiceTitle?`, `bookingCount`, `createdAt`, `updatedAt`. Unique: `(listId, businessId)`. Indexes: `(listId, lastBookedAt)`, `(businessId)` | `list` -> `UserBusinessList` (`Cascade`), `business` -> `Business` (`Cascade`) |
| `UserActivityEvent` | User search, click, view, list, and booking-start tracking for personalization | `id` (PK), `userId?`, `visitorId?`, `eventType` (`ActivityEventType`), `businessId?`, `query?`, `city?`, `categoryId?`, `metadataJson?`, `createdAt`. Indexes: `(userId, createdAt)`, `(visitorId, createdAt)`, `(businessId, eventType, createdAt)`, `(eventType, createdAt)` | `user` -> `User` (`SetNull`), `business` -> `Business` (`SetNull`) |

---

## 5. Enumerations Reference (27 Enums)

- **Auth & Roles:** `PlatformRole` (`USER`, `SUPER_ADMIN`), `BusinessMemberRole` (`OWNER`, `ADMIN`, `BRANCH_MANAGER`, `OPERATOR`, `STAFF`), `BusinessInvitationStatus` (`PENDING`, `ACCEPTED`, `DECLINED`, `REVOKED`, `EXPIRED`)
- **Business & Services:** `HeaderType` (`CUSTOM`, `PRESET`), `BusinessStatus` (`ACTIVE`, `SUSPENDED`), `ServiceKind` (`APPOINTMENT`, `GROUP_CLASS`, `GYM_PASS`), `IntakeFieldType` (`TEXT`, `TEXTAREA`, `NUMBER`, `SELECT`, `MULTI_SELECT`, `CHECKBOX`, `JALALI_DATE`, `FILE`), `FeeTier` (`STANDARD_3PCT`, `PRO_5PCT`)
- **Memberships:** `BillingCycle` (`MONTHLY`, `QUARTERLY`, `SESSION_PACK`), `MembershipStatus` (`ACTIVE`, `EXPIRED`, `CANCELLED`)
- **Bookings & Channels:** `SourceChannel` (`WEB`, `MOBILE_ANDROID`, `MOBILE_IOS`, `TELEGRAM`, `INSTAGRAM`), `RescheduleStatus` (`PENDING`, `APPROVED`, `DECLINED`)
- **Payments, Ledger & Rewards:** `PaymentMethod` (`ONLINE`, `CASH`, `MEMBERSHIP`, `FREE`), `PaymentStatus` (`UNPAID`, `PAID`, `REFUNDED`, `SETTLED_CASH`), `PaymentGateway` (`ZARINPAL`, `IDPAY`, `CASH`), `TransactionStatus` (`INITIATED`, `VERIFIED`, `FAILED`, `REFUNDED`), `LedgerEntryType` (`MERCHANT_CREDIT`, `PLATFORM_FEE_1PCT` *[legacy enum key kept for ledger immutability]*, `CASH_FEE_OWED`, `PAYOUT_DEBIT`, `REFUND_DEBIT`, `REFERRAL_BONUS`), `PayoutStatus` (`PENDING`, `PROCESSING`, `PAID`, `REJECTED`), `CouponDiscountType` (`PERCENT`, `FIXED`), `RewardTrigger` (`SIGNUP`, `FIRST_PAID_BOOKING`), `RewardType` (`WALLET_CREDIT`, `PREMIUM_DAYS`, `FEE_WAIVER`), `RewardStatus` (`PENDING`, `GRANTED`)
- **CRM, Chat & Notifications:** `NoteVisibility` (`AUTHOR_ONLY`, `BUSINESS_STAFF`), `ChatSenderType` (`CUSTOMER`, `STAFF`, `SYSTEM`), `NotificationChannel` (`SMS`, `PUSH`, `TELEGRAM`, `IN_APP`, `EMAIL`), `OutboxStatus` (`PENDING`, `SENT`, `FAILED`)
- **Discovery & Analytics:** `ActivityEventType` (`SEARCH`, `BUSINESS_CLICK`, `BUSINESS_VIEW`, `LIST_ADD`, `LIST_REMOVE`, `BOOKING_INITIATED`)

---

## 6. Operational Commands

### 6.1 Production PostgreSQL 18 (`docker-compose.prod.yml`)
```bash
# Start PostgreSQL 18 + run `prisma migrate deploy` + start standalone Next.js app
docker compose -f docker-compose.prod.yml up -d --build

# Run migrations manually / in CI/CD
npm run db:prod:migrate

# Seed initial data (optional)
docker compose -f docker-compose.prod.yml --profile seed run --rm seed
```

### 6.2 Automated SQLite Test Database (`prisma/schema.test.prisma`)
```bash
# Regenerate schema.test.prisma from schema.prisma, reset & push SQLite tables, generate test client
npm run db:test:push

# Sync schema.test.prisma only (mandatory after editing prisma/schema.prisma)
npm run db:test:sync
```
