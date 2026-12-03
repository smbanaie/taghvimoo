# Prioritized Engineering Task List — time-table.ir

**Priority Tiers:**
- **P0 (Critical Foundation & Bugfixes):** Fix production blockers, wire real DB persistence, fix auth/CSRF, fix silent-pass tests, implement core multi-tenant & true Jalali foundation.
- **P1 (Core Business & Customer MVP):** Multi-branch/multi-staff scheduling, custom/preset headers, public/private visibility, custom intake forms, approval workflows, reschedule, marketplace landing & search.
- **P2 (Monetization, Gyms & Growth):** Online + Cash payments, 1% platform fee ledger & payouts, Gym monthly/session memberships, coupons/discounts, referral system, business/staff reports.
- **P3 (Communication, Notes & Mobile SDK):** Private consultant/owner notes & client dossiers, in-app chat inbox, multi-channel notification engine (`نوتیف چنل`), rotating refresh-token auth & shared typed API client (`packages/api-client`).
- **P4 (Omnichannel Bots & Scale):** Telegram Bot + Mini App, Instagram DM booking bot, Redis distributed rate limit/pub-sub, performance & load hardening.
- **P5 (Native Mobile Apps):** React Native Android & iOS customer and provider applications (`apps/mobile`) powered by `@time-table/api-client`.

---

## Phase P0 — Critical Bugfixes & Foundation Hardening (Completed)

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P0-1** ✅ | Fix production auth lockout in Dashboard | `src/app/dashboard/layout.tsx`, `src/lib/auth/session.ts`, `GET /api/v1/auth/me` | Dashboard validates `HttpOnly` session via `/api/v1/auth/me`; secret reference removed from `session-client.ts`. |
| **P0-2** ✅ | Fix OTP secret guard & clean i18n strings | `src/lib/auth/secret.ts`, `src/app/api/auth/send-otp/route.ts`, `src/lib/translations/fa.ts` | Guarded auth secret via `getAuthSecret()`; fixed corrupted Persian strings (`ورstieg` → `ورود`). |
| **P0-3** ✅ | Re-enable CSRF protection for web mutations | `src/middleware.ts`, `src/lib/security/csrf.ts` | Same-origin / CSRF checks enforced on cookie-authenticated mutations; `Bearer` auth exempt for mobile. |
| **P0-4** ✅ | Replace fake Event Types & Profile pages with real APIs | `src/app/dashboard/event-types/page.tsx`, `profile/page.tsx`, `/api/v1/services`, `/api/v1/profile` | Full CRUD persists via Prisma / in-memory store and survives page reload. |
| **P0-5** ✅ | Implement real Booking Reschedule & fix E2E tests | `src/app/api/bookings/[id]/route.ts`, `dashboard/bookings/page.tsx`, `tests/e2e/*.spec.ts` | Rescheduling with overlap check + SMS implemented; in-app confirmation modals replace `window.confirm`; `if (count > 0)` silent skips removed. |
| **P0-6** ✅ | Build true interactive Jalali Calendar & real slot selection | `src/components/ui/jalali-date-picker.tsx`, `src/lib/jalali/adapter.ts`, `/api/v1/public/slots` | Interactive RTL Jalali month grid (`شنبه`–`جمعه`, holidays, Persian digits) + real Tehran time slots wired into `/book/[demo]` & `/[username]`. |
| **P0-7** ✅ | Design multi-tenant Prisma schema | `prisma/schema.prisma`, `ADR/0005` | Added `Business`, `Branch`, `BusinessMember`, `ServiceStaff`, `IntakeFormField`, `BookingIntakeAnswer`, `MembershipPlan`, `PaymentTransaction`, `LedgerEntry`, `Coupon`, `ReferralReward`, `ClientNote`, `ChatThread`, `NotificationOutbox` (validated & generated). |

---

## Phase P1 — Multi-Tenant Scheduling, Branding & Marketplace Landing (Completed)

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P1-1** ✅ | Multi-step Business Onboarding + Slug + Visibility | `src/app/onboarding/page.tsx`, `POST /api/v1/businesses` | Business sets name, unique URL slug (`/[slug]`), category, phone, branch location, and `isPublic` (Public vs. Private) toggle. |
| **P1-2** ✅ | Multi-Business & Multi-Branch Management | `src/app/dashboard/businesses/page.tsx`, `branches/page.tsx` | Single admin can create/switch between multiple businesses and branches with independent addresses & hours. |
| **P1-3** ✅ | Custom Header Upload & Preset Header Gallery | `/api/v1/uploads/header`, `/api/v1/uploads/[id]`, `src/lib/tenants/presets.ts`, `public/assets/presets/*` | Owners upload validated custom banner (PNG/JPEG/WebP magic bytes) or select category-matched preset headers; rendered on `/[slug]`. |
| **P1-4** ✅ | Multi-Staff / Specialist Management & Slot Engine | `src/app/dashboard/staff/page.tsx`, `src/lib/scheduling/slots.ts` | Add multiple barbers/doctors/consultants per branch; compute concurrent open slots per staff or "First Available" + group capacity. |
| **P1-5** ✅ | Dynamic Public Booking Page (`/[slug]`) | `src/app/[username]/page.tsx`, `/api/v1/public/hosts/[username]` | Loads real business header, branches, staff, services, live Jalali slots; replaces all hardcoded `HOST`/`EVENT_TYPES`. |
| **P1-6** ✅ | Custom Intake Form Builder & Booking Submission | `src/app/dashboard/event-types/page.tsx`, `/api/v1/services/[id]/intake-fields` | Businesses define custom questions (e.g., Data Infra tech stack & problem); answers server-validated & shown in booking details. |
| **P1-7** ✅ | Booking Approval Workflow & Reschedule Requests | `PENDING_APPROVAL`, `/api/bookings/[id]`, `/api/v1/reschedule-requests` | Services marked `requiresApproval` enter pending queue; owner approves/rejects; customers request time changes. |
| **P1-8** ✅ | Modern Marketplace Landing Page & Search | `src/app/page.tsx`, `MarketplaceSearch.tsx`, `GET /api/v1/marketplace/search` | World-class RTL landing page with new slogan, location + category search, newest public businesses, and Iranian business visuals. |
| **P1-9** ✅ | Super Admin Console (v1) | `src/app/admin/page.tsx`, `/api/v1/admin/businesses` | Platform admin can view businesses, toggle moderation/visibility, and review global metrics (`SUPER_ADMIN` RBAC). |

---

## Phase P2 — Payments, 1% Platform Fee, Gyms, Coupons & Referrals

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P2-1** ✅ | Payment Gateway Adapter (ZarinPal / IDPay) & Cash Flow | `src/lib/payments/*`, `/api/v1/payments/*`, `/pay/[authority]` | Customers choose Online Payment or Cash On-Site; idempotent callback verifies payment and updates booking status. |
| **P2-2** ✅ | 1% Platform Fee & Immutable Double-Entry Ledger | `src/lib/ledger/*`, `src/lib/finance/*`, `/dashboard/finance`, `/admin` | Automatically records 99% merchant / 1% platform split for online payments and tracks 1% owed fee on cash bookings; Sheba payout requests & admin moderation work. |
| **P2-3** ✅ | Gym / Club Monthly & Per-Session Memberships | `/dashboard/memberships`, `/api/v1/memberships/*`, class capacity | Gyms sell monthly/quarterly/session-pack passes and per-session classes; booking deducts credits and restores on cancellation. |
| **P2-4** ✅ | Discount / Coupon Engine | `/dashboard/coupons`, `/api/v1/coupons/*` | Businesses create `%` or fixed Toman promo codes with usage/date limits; applied cleanly at checkout before 1% fee calculation. |
| **P2-5** ✅ | Referral Program (`معرفی دوستان`) | `/dashboard/referrals`, `/api/v1/referrals` | Unique referral code + Telegram/WhatsApp/X share; grants wallet bonus rewards on referred user's first verified payment. |
| **P2-6** ✅ | Business, Per-Staff & Monthly Management Reports | `/dashboard/reports`, `/admin`, `/api/v1/reports/monthly`, `/api/v1/admin/reports/monthly` | Jalali-range branch/staff reports + monthly executive reports covering registrations/signups, cancellations & rates, revenue splits, payouts, 1% fees, and CSV export. |

---

## Phase P3 — Private Notes, In-App Chat, Audit Trail, DB Infra & Mobile SDK

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P3-1** ✅ | Private Consultant / Business Notes & Client Dossiers | `/dashboard/notes`, `/dashboard/clients/[id]`, `/api/v1/notes`, `/api/v1/clients`, `src/lib/notes/*`, `ADR/0008` | Staff/owners write rich private notes, checklists, tags, attachments per client/booking (`AUTHOR_ONLY` or `BUSINESS_STAFF`); strictly hidden from customers. |
| **P3-2** ✅ | In-App Chat & Unified Inbox | `/dashboard/inbox`, `/account/inbox`, `/api/v1/chat/threads/*`, `src/lib/chat/*`, `ADR/0009` | Real-time customer ↔ business/staff chat linked to bookings; unread counters and quick booking cards. |
| **P3-3** ✅ | Multi-Channel Notification Router (`نوتیف چنل`) & Outbox | `NotificationOutbox` worker + `/settings/notifications` | Transactional outbox dispatches to SMS, In-App, Push (FCM/APNs), and Telegram based on user/business preferences. |
| **P3-4** ✅ | Mobile Auth & Shared API SDK | `/api/v1/auth/refresh`, `src/lib/auth/refresh-tokens.ts`, `packages/api-client`, `ADR/0011` | Rotating JWT refresh tokens (HMAC-SHA256 hashed, single-use rotation, reuse detection) + shared typed SDK ready for React Native & bots. |
| **P3-5** ✅ | Business Admin Audit Log (`گزارش فعالیت‌های کسب‌وکار`) | `BusinessAuditLog`, `/dashboard/audit-logs`, `/api/v1/audit-logs`, `src/lib/audit/*` | Every owner/admin/manager/staff mutation logged with actor, role, IP, Jalali timestamp; RBAC-protected and linked directly beside Inbox (`صندوق پیام`). |
| **P3-6** ✅ | Dual-DB (SQLite Tests + PG18 Prod Compose) & `DATABASE-DESIGN.md` | `docker-compose.prod.yml`, `Dockerfile`, `scripts/sync-sqlite-schema.mjs`, `DATABASE-DESIGN.md`, `ADR/0012` | SQLite test schema & client for fast isolated testing; PostgreSQL 18 production Docker Compose with `prisma migrate deploy`; `AGENTS.md` mandates `DATABASE-DESIGN.md` sync. |

---

## Phase P4 — Omnichannel Bots & Production Scale (Completed)

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P4-1** ✅ | Telegram Bot & Telegram Mini App | `src/lib/bots/telegram.ts`, `src/lib/bots/channel-booking.ts`, `/api/v1/bots/telegram/webhook`, `/api/v1/bots/telegram/link`, `src/app/tg/page.tsx` | Users discover/book via `/start`, `/book`, or `/tg` Mini App (`sourceChannel = TELEGRAM`); linked hosts approve/reject via inline buttons with RBAC & audit log. |
| **P4-2** ✅ | Instagram DM Booking Bot | `src/lib/bots/instagram.ts`, `/api/v1/bots/instagram/webhook` | Meta Webhook handshake + HMAC signature verification, bio deep-link attribution (`slug:` / `BOOK:`), and DM booking command (`sourceChannel = INSTAGRAM`). |
| **P4-3** ✅ | Distributed Rate Limiting, Slot Concurrency Lock & Test Login Suite | `src/lib/security/rate-limit.ts` (`rateLimitAsync`), `src/lib/bookings/store.ts` (`withBookingSlotLock`), `src/lib/auth/test-accounts.ts`, `/api/auth/password-login`, `tests/e2e/p4-bots-test-login-concurrency.spec.ts` | Zero double bookings under concurrent slot requests; Upstash Redis REST distributed rate limiter with memory fallback; OTP-free scrollable test user login on `/auth` & `/login`. |

---

## Phase P5 — React Native Mobile Apps (Android & iOS)

| ID | Task | Details & Files | Acceptance Criteria |
|---|---|---|---|
| **P5-1** | React Native Mobile App (Android & iOS) | `apps/mobile` (RTL, Vazirmatn, Jalali picker, SecureStore, Push, `@time-table/api-client`) | Customer mode (search, book, pay, chat, gym passes, referrals) + Provider mode (schedule, approvals, notes, chat) tested on iOS & Android. |
