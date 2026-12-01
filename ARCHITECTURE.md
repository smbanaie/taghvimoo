# System Architecture — time-table.ir (Target & Audit)

**Document Version:** 2.0  
**Supersedes:** `architecture.md` (v1 MVP blueprint)  
**Scope:** Web (Next.js), Mobile (React Native Android/iOS), Omnichannel Bots (Telegram/Instagram), Multi-Tenant Core, Payments & 1% Commission Ledger

---

## 1. Current State vs. Target Architecture (Audit Findings)

Before designing the target system, an engineering audit of the existing repository identified these foundational issues that **must** be resolved in Phase 0/1:

1. **Production Auth Lockout Bug:** `src/lib/auth/session.ts` sets `tt_session` as `httpOnly: true` in production, while `src/app/dashboard/layout.tsx` checks auth client-side via `document.cookie` (`getSessionFromCookie()`). In production, `document.cookie` cannot read `HttpOnly` cookies, causing an infinite redirect loop to `/auth`.
2. **Mocked Core Features:**
   - `src/app/dashboard/event-types/page.tsx` uses client-only `useState` (zero persistence).
   - `src/app/dashboard/profile/page.tsx` simulates saving with `setTimeout(800)` (zero persistence).
   - `src/app/[username]/page.tsx` hardcodes `HOST` and `EVENT_TYPES`, ignoring `[username]` and ignoring `Availability` / `BusyTime`.
   - `src/components/ui/jalali-date-picker.tsx` renders a native Gregorian `<input type="date">`, not a Persian Jalali calendar grid.
   - `PATCH /api/bookings/[id]` only handles cancellation; rescheduling is unimplemented.
3. **Single-Tenant Schema:** `prisma/schema.prisma` lacks `Business`, `Branch`, `StaffMember`, `IntakeForm`, `MembershipPlan`, `PaymentTransaction`, `LedgerEntry`, `Coupon`, `Referral`, `PrivateNote`, `ChatThread`, `NotificationPreference`, and `BotLink` models.
4. **Security & Test Hygiene:**
   - `src/middleware.ts` exempts `/api/bookings` and `/api/availability` from CSRF checks.
   - `src/app/api/auth/send-otp/route.ts` uses `process.env.NEXTAUTH_SECRET` without guard, while `src/lib/auth/session-client.ts` references `process.env.NEXTAUTH_SECRET` inside a `'use client'` file.
   - Several E2E tests (`booking-cancel.spec.ts`, `booking-reschedule.spec.ts`, `availability.spec.ts`) contain `if (count > 0)` branches that silently pass when the real feature or data is absent.

---

## 2. Target High-Level System Architecture

We recommend a **Modular Monolith + Asynchronous Outbox Worker + Shared API Contract** architecture. This avoids premature microservices complexity while cleanly serving Web, React Native Mobile, Telegram, and Instagram from a single authoritative core.

```mermaid
flowchart TB
    subgraph Clients
        Web[Next.js Web App<br/>SSR + RTL + Marketplace]
        RN[React Native App<br/>iOS & Android]
        TG[Telegram Bot & Mini App]
        IG[Instagram DM Webhook]
    end

    subgraph Edge["API & Security Layer (Next.js / Node.js)"]
        GW[REST v1 / tRPC API Gateway<br/>Zod Validation + RBAC + Rate Limit]
        Auth[Auth Service<br/>Phone OTP / Web Cookie / Mobile JWT + Refresh / Bot HMAC]
    end

    subgraph Domain["Modular Monolith Core"]
        Tenant[Tenant & Branding<br/>Businesses, Branches, Slugs, Public/Private]
        Sched[Scheduling Engine<br/>Multi-Staff Slots, Buffers, Approval, Concurrency Lock]
        Gym[Gym & Membership Engine<br/>Monthly Passes, Session Quotas, Class Capacity]
        Forms[Custom Intake Forms<br/>Dynamic Schema + Answers]
        Pay[Payments & 1% Ledger<br/>ZarinPal/IDPay, Cash, 99%/1% Split, Payouts]
        Growth[Growth Engine<br/>Coupons & Referrals]
        Collab[Inbox Chat & Private Notes<br/>Client Dossiers, Staff/Owner Scoped Notes]
        Search[Discovery & Search<br/>Location, Category, Newest Public Businesses]
    end

    subgraph Async["Outbox & Omnichannel Workers"]
        Queue[(PostgreSQL Outbox / BullMQ + Redis)]
        Notif[Notification Router<br/>Preferences & Channel Dispatch]
        SMS[Iranian SMS<br/>Kavenegar / SMS.ir]
        Push[Mobile Push<br/>FCM / APNs]
        BotPush[Telegram / IG Sender]
    end

    subgraph Data["Data & Storage"]
        PG[(PostgreSQL 16 + PostGIS)]
        Redis[(Redis<br/>Rate Limit, Cache, WebSocket Pub/Sub)]
        S3[(Object Storage<br/>Custom Headers, Business Photos, Attachments)]
    end

    Web & RN & TG & IG --> GW
    GW --> Auth
    GW --> Tenant & Sched & Gym & Forms & Pay & Growth & Collab & Search
    Tenant & Sched & Gym & Forms & Pay & Growth & Collab & Search --> PG
    GW --> Redis
    Collab --> Redis
    Tenant & Forms & Collab --> S3
    Sched & Pay & Collab --> Queue
    Queue --> Notif
    Notif --> SMS & Push & BotPush
```

---

## 3. Monorepo & Codebase Organization (Target)

```text
time-table/
├── apps/
│   ├── web/                       # Next.js App Router (Marketplace, Booking, Admin/Business/Staff Dashboards)
│   ├── mobile/                    # React Native (Expo / RN CLI) Android & iOS app
│   └── worker/                    # Background worker: Outbox notifications, reminders, membership expiry
├── packages/
│   ├── shared/                    # Shared TypeScript types, Zod schemas, 1% fee math, Jalali adapter, i18n
│   ├── api-client/                # Typed SDK consumed by Web & React Native
│   └── db/                        # Prisma schema, migrations, seeders
├── docs/ / UserStories/           # SRS.md, ARCHITECTURE.md, AGENTS.md, Task-List.md, UserStories/
└── tests/                         # Playwright E2E, Vitest concurrency/unit, Supertest API, Maestro mobile
```
*(Note: During initial migration phases in this repo, `apps/web` remains at the root Next.js structure while domain modules under `src/lib/` are cleanly separated so extraction to a workspace monorepo for `mobile` and `worker` is seamless.)*

---

## 4. Core Domain Data Model (PostgreSQL / Prisma)

All timestamps remain **Gregorian UTC (`TIMESTAMPTZ`)**; Jalali strings are display-only.

### 4.1 Identity & Multi-Tenancy
- **`User`**: `id`, `phoneNumber` (unique `+98...`), `name`, `avatarUrl`, `platformRole` (`USER | SUPER_ADMIN`), `telegramChatId`, `instagramPsid`, `referralCode` (unique), `referredByUserId`, `locale`, `timezone`.
- **`RefreshToken`**: `id`, `userId`, `tokenHash`, `deviceInfo`, `fcmToken`, `expiresAt`, `revokedAt` (for React Native mobile sessions).
- **`Business`**: `id`, `ownerId`, `name`, `slug` (unique, URL-safe), `categoryId`, `description`, `headerType` (`CUSTOM | PRESET`), `headerImageUrl`, `presetThemeId`, `logoUrl`, `isPublic` (boolean — controls Marketplace search visibility), `status` (`ACTIVE | SUSPENDED`), `requiresApprovalDefault`, `allowCashPayment`, `allowOnlinePayment`, `createdAt`.
- **`Branch`**: `id`, `businessId`, `name`, `city`, `neighborhood`, `address`, `latitude`, `longitude` (indexed for geo/location search), `phone`, `isDefault`, `isActive`.
- **`BusinessMember` (Staff / Admins)**: `id`, `businessId`, `branchId` (nullable = all branches), `userId`, `role` (`OWNER | ADMIN | BRANCH_MANAGER | STAFF`), `displayName`, `specialtyTitle`, `bio`, `avatarUrl`, `isBookable` (true for barbers/doctors/consultants), `isActive`.

### 4.2 Services, Intake Forms & Gym Memberships
- **`Service` (evolves `EventType`)**: `id`, `businessId`, `branchId` (optional), `serviceKind` (`APPOINTMENT | GROUP_CLASS | GYM_PASS`), `title`, `titleFa`, `descriptionFa`, `durationMinutes`, `bufferBeforeMin`, `bufferAfterMin`, `capacity` (default `1`; `>1` for group fitness classes), `priceToman` (integer >= 0), `requiresApproval` (boolean), `allowCash` (boolean), `allowOnline` (boolean), `bookingMinLeadMin`, `isActive`.
- **`ServiceStaff`**: many-to-many join between `Service` and `BusinessMember` (which barbers/doctors provide which service).
- **`IntakeFormField`**: `id`, `serviceId`, `key`, `labelFa`, `fieldType` (`TEXT | TEXTAREA | NUMBER | SELECT | MULTI_SELECT | CHECKBOX | JALALI_DATE | FILE`), `optionsJson`, `isRequired`, `sortOrder`.
- **`MembershipPlan`** (for Gyms/Clubs): `id`, `businessId`, `branchId`, `nameFa`, `billingCycle` (`MONTHLY | QUARTERLY | SESSION_PACK`), `durationDays`, `sessionCredits` (null = unlimited), `priceToman`, `isActive`.
- **`CustomerMembership`**: `id`, `planId`, `customerId`, `businessId`, `remainingCredits`, `startsAt`, `expiresAt`, `status` (`ACTIVE | EXPIRED | CANCELLED`).

### 4.3 Scheduling & Bookings
- **`AvailabilityRule`**: `id`, `businessId`, `branchId`, `memberId` (nullable = branch default), `weekday` (`0..6`, Saturday=0), `startTime` (`HH:MM`), `endTime` (`HH:MM`), `isActive`.
- **`BusyOverride`**: `id`, `memberId`, `branchId`, `startAt`, `endAt`, `reason`, `isFullDay`.
- **`Booking`**: `id`, `businessId`, `branchId`, `serviceId`, `staffMemberId` (assigned specialist), `customerId` (User), `attendeeName`, `attendeePhone`, `startTime`, `endTime`, `status` (`PENDING_PAYMENT | PENDING_APPROVAL | CONFIRMED | RESCHEDULE_REQUESTED | COMPLETED | CANCELLED | REJECTED | NO_SHOW`), `sourceChannel` (`WEB | MOBILE_ANDROID | MOBILE_IOS | TELEGRAM | INSTAGRAM`), `paymentMethod` (`ONLINE | CASH | MEMBERSHIP | FREE`), `paymentStatus` (`UNPAID | PAID | REFUNDED | SETTLED_CASH`), `grossAmountToman`, `discountAmountToman`, `netAmountToman`, `platformFeeToman` (`1%`), `couponId`, `customerMembershipId`, `jalaliDateFa`, `rejectionReason`.
- **`BookingIntakeAnswer`**: `id`, `bookingId`, `fieldId`, `valueJson`.
- **`RescheduleRequest`**: `id`, `bookingId`, `requestedByUserId`, `proposedStartTime`, `proposedEndTime`, `reason`, `status` (`PENDING | APPROVED | DECLINED`).

### 4.4 Payments, 1% Fee Ledger, Coupons & Referrals
- **`PaymentTransaction`**: `id`, `bookingId`, `membershipId`, `businessId`, `customerId`, `gateway` (`ZARINPAL | IDPAY | CASH`), `authority` (idempotency/gateway ref), `refId`, `amountToman`, `platformFeeToman`, `merchantNetToman`, `status` (`INITIATED | VERIFIED | FAILED | REFUNDED`).
- **`LedgerEntry`** (immutable): `id`, `businessId` (null = platform account), `transactionId`, `entryType` (`MERCHANT_CREDIT | PLATFORM_FEE_1PCT | CASH_FEE_OWED | PAYOUT_DEBIT | REFUND_DEBIT | REFERRAL_BONUS`), `amountToman` (signed integer), `balanceAfterToman`, `createdAt`.
- **`PayoutRequest`**: `id`, `businessId`, `amountToman`, `shebaNumber`, `status` (`PENDING | PROCESSING | PAID | REJECTED`), `processedByAdminId`.
- **`Coupon`**: `id`, `businessId`, `code`, `discountType` (`PERCENT | FIXED`), `discountValue`, `maxUses`, `usedCount`, `perUserLimit`, `minAmountToman`, `validFrom`, `validUntil`, `isActive`.
- **`ReferralReward`**: `id`, `referrerUserId`, `referredUserId`, `triggerEvent` (`SIGNUP | FIRST_PAID_BOOKING`), `rewardType` (`WALLET_CREDIT | PREMIUM_DAYS | FEE_WAIVER`), `rewardValue`, `status` (`PENDING | GRANTED`).

### 4.5 Private Notes, Chat Inbox & Multi-Channel Notifications
- **`ClientNote`** (private to business/consultant): `id`, `businessId`, `authorMemberId`, `customerId`, `bookingId` (nullable), `visibility` (`AUTHOR_ONLY | BUSINESS_STAFF`), `title`, `content`, `checklistJson`, `colorTag`, `attachmentsJson`, `isArchived`, `deletedAt` (soft delete).
- **`ChatThread`**: `id`, `businessId`, `customerId`, `bookingId` (nullable), `lastMessageAt`.
- **`ChatMessage`**: `id`, `threadId`, `senderUserId`, `senderType` (`CUSTOMER | STAFF | SYSTEM`), `body`, `attachmentsJson`, `readAt`, `createdAt`.
- **`NotificationPreference`**: `id`, `userId`, `channel` (`SMS | PUSH | TELEGRAM | IN_APP | EMAIL`), `eventType`, `isEnabled`.
- **`NotificationOutbox`**: `id`, `userId`, `channel`, `eventType`, `payloadJson`, `status` (`PENDING | SENT | FAILED`), `attempts`, `nextRetryAt`, `idempotencyKey`.

---

## 5. Key Architectural Flows

### 5.1 Concurrency-Safe Multi-Staff Slot Booking
1. Customer chooses `Business` → `Branch` → `Service` → `Staff Member` (or `ANY`).
2. `GET /api/v1/public/businesses/[slug]/slots?serviceId=...&date=2026-12-05&staffId=...` computes open slots in `Asia/Tehran` based on `AvailabilityRule` minus `BusyOverride` and overlapping `Booking` rows (`status IN ('CONFIRMED','PENDING_APPROVAL','PENDING_PAYMENT')`).
3. On `POST /api/v1/bookings`:
   - Server begins a PostgreSQL `SERIALIZABLE` or `READ COMMITTED` + `SELECT ... FOR UPDATE` lock on the target `(staffMemberId)` (or `Service` capacity row for gym group classes).
   - Validates intake answers against `IntakeFormField` schema, validates `Coupon`, computes `netAmountToman` and `platformFeeToman = Math.round(netAmountToman * 0.01)`.
   - If `paymentMethod === 'ONLINE'` and `netAmountToman > 0`, creates booking with `PENDING_PAYMENT` (10-minute reservation TTL) and returns payment gateway URL; otherwise sets `PENDING_APPROVAL` or `CONFIRMED` directly and enqueues `NotificationOutbox` events.

### 5.2 1% Platform Fee Accounting
- All monetary values are stored in **integer Tomans (or Rials)** — never floating-point numbers.
- **Online Payment Verified:**
  - `MERCHANT_CREDIT`: `+ (netAmount - platformFee)` to Business Wallet.
  - `PLATFORM_FEE_1PCT`: `+ platformFee` (`1%`) to Platform Ledger.
- **Cash Payment Selected:**
  - Booking records `platformFeeToman = round(netAmount * 0.01)`.
  - When business marks booking `SETTLED_CASH` (or at booking completion), `CASH_FEE_OWED` (`-platformFeeToman`) is recorded against Business Balance (offsetting future online payouts or settled via monthly invoice).

### 5.3 Authentication for Web, Mobile & Bots
- **Web:** `tt_session` (`HttpOnly`, `Secure`, `SameSite=Lax`) verified in Next.js Server Components & API middleware; `/api/v1/auth/me` returns hydrated user + business memberships for client components (fixing the current production lockout bug).
- **React Native Mobile:** Sends `Authorization: Bearer <accessToken>` (15m expiry) + rotates via `/api/v1/auth/refresh`.
- **Telegram Mini App:** Validates `Telegram.WebApp.initData` HMAC-SHA256 signature on backend and issues standard user session/JWT linked to `telegramChatId`.

### 5.4 Omnichannel Notification Router (`نوتیف چنل`)
- API routes never call SMS/FCM/Telegram synchronously inside booking transactions.
- Domain actions insert rows into `NotificationOutbox` inside the **same DB transaction** as the booking/chat/approval update.
- Background worker polls `NotificationOutbox`, reads target user's `NotificationPreference`, and dispatches concurrently to Kavenegar/SMS.ir, FCM/APNs, Telegram Bot API, and In-App notification feed (with Redis pub/sub for live UI updates).

---

## 6. Security & Compliance Boundaries

1. **Tenant & Role Isolation:** Every dashboard/API query MUST scope by `businessId` and verify `BusinessMember` membership & role. `STAFF` cannot view financial payouts or other staff members' `AUTHOR_ONLY` private notes.
2. **Private Notes Encryption & Isolation:** `ClientNote` endpoints explicitly verify `authorMemberId === currentMember.id` when `visibility === 'AUTHOR_ONLY'`. Customers have zero access to any `/notes` route.
3. **CSRF & CORS:** Re-enable strict CSRF validation for cookie-authenticated Web mutations (`POST/PATCH/DELETE`), while allowing explicit `Authorization: Bearer` tokens (immune to CSRF) for React Native mobile clients.
4. **Rate Limiting:** Replace in-memory `Map` in `src/lib/security/rate-limit.ts` with Redis sliding-window rate limiter before horizontal scaling.
5. **Public vs. Private Business Leakage:** Search & directory endpoints strictly enforce `WHERE isPublic = true AND status = 'ACTIVE'`.
