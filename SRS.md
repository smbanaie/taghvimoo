# Software Requirements Specification (SRS) — time-table.ir

**Version:** 2.0 (Target Platform Specification)  
**Date:** 2026-12-01  
**Status:** Draft for Engineering & Product Alignment  
**Languages / Locales:** Persian (`fa-IR`, RTL primary), English (`en`, secondary)  
**Target Platforms:** Web (Next.js), Mobile (React Native — Android & iOS), Messaging Bots (Telegram & Instagram)

---

## 1. Executive Summary & Product Vision

**time-table.ir** aims to evolve from an individual Cal.com-style Persian scheduling prototype into a **full-stack, multi-tenant, omnichannel Persian appointment booking, membership, and business management platform**.

It serves three major segments in the Iranian market:
1. **Multi-Staff Service Businesses & Clinics:** Barbershops, beauty salons, dental clinics, psychology/counseling centers, medical offices, and multi-branch franchises.
2. **Solo Consultants & Freelancers:** Technical/data infrastructure consultants, coaches, tutors, lawyers, and therapists who require custom client intake questionnaires, private session notes, and optional booking approval.
3. **Gyms, Studios & Clubs:** Fitness clubs, yoga/pilates studios, and sports centers offering both per-session bookings and monthly/recurring membership subscriptions.

Customers can discover public businesses via a modern marketplace landing page (search by location, category, and newest listings), or book directly via a business's unique custom URL, React Native mobile app, Telegram Bot/Mini App, or Instagram DM integration.

---

## 2. Brand Positioning & Slogan Proposals

The current tagline (*«زمان‌بندی ساده برای فارسی‌زبان‌ها»*) is functional but generic. Below are stronger, market-ready brand slogans aligned with Persian service businesses and end users:

| # | Persian Slogan (شعار پیشنهادی) | English Meaning | Best Positioning Fit |
|---|---|---|---|
| 1 | **نوبت‌دهی هوشمند، ساده مثل یک پیام** | Smart scheduling, as simple as a message | Omnichannel focus (Web + App + Telegram/Instagram) — **Recommended Primary** |
| 2 | **وقت‌تنظیم، کسب‌وکار منظم** | Organized time, organized business | B2B SaaS appeal for salons, clinics, and gyms |
| 3 | **از جستجو تا رزرو، در چند ثانیه** | From discovery to booking, in seconds | Marketplace & end-customer landing hero |
| 4 | **مدیریت زمان و مشتریان، یک‌جا و به وقت ایران** | Time & client management, all in one place on Iranian time | Consultants, clinics, and multi-branch owners |
| 5 | **هر نوبت، یک تجربه حرفه‌ای** | Every appointment, a professional experience | Premium branding for clinics & consultants |

**Recommended Landing Hero Combination:**
- **Headline:** *«نوبت‌دهی هوشمند، ساده مثل یک پیام»*
- **Subheadline:** *«صفحه رزرو اختصاصی بسازید، همکاران و شعبه‌ها را مدیریت کنید، هزینه را آنلاین یا نقدی بگیرید و از وب، موبایل، تلگرام و اینستاگرام نوبت ثبت کنید.»*

---

## 3. Current Codebase Audit Summary (Gap Baseline)

A technical inspection of the imported repository reveals that it is currently an **early-stage single-host MVP prototype** with critical gaps between documentation and actual implementation:

| Area | Claimed / Expected | Actual State in Codebase |
|---|---|---|
| **Database Persistence** | Full PostgreSQL via Prisma | Only `auth`, `availability`, and `bookings` (create/list/cancel) hit Prisma. `event-types` and `profile` are **client-side mocks** (`useState` / `setTimeout`). |
| **Public Booking (`/[username]`, `/book/[demo]`)** | Dynamic host pages with real slot generation | `HOST` and `EVENT_TYPES` are **hardcoded constants**. No slot generation from availability; `JalaliDatePicker` wraps native `<input type="date">` and books midnight UTC + hardcoded 30 min. |
| **Booking Reschedule** | Implemented & E2E tested | **Not implemented.** `PATCH /api/bookings/[id]` only accepts `status: 'cancelled'`. E2E test silently passes on empty tables. |
| **Production Auth Bug** | Seamless dashboard access | `session.ts` sets `httpOnly: true` in production, while `dashboard/layout.tsx` reads `document.cookie` client-side — **every user would be locked out in production**. |
| **Multi-Tenant / Multi-Staff / Branches** | Multiple businesses, branches, barbers/doctors | **Missing.** Schema only has flat `User -> EventType / Availability / Booking`. |
| **Payments, 1% Fee, Cash, Gyms** | Online/Cash payments, 1% commission, gym plans | **Missing.** No payment gateway, no ledger, no membership plans. |
| **Mobile, Bots, Chat, Notes, Coupons, Referrals** | React Native, Telegram/Instagram, Inbox, Notes, Discounts | **Missing.** Only SMS adapter scaffolding (Kavenegar/SMS.ir) exists. |

---

## 4. User Roles & Multi-Tenant Hierarchy

### 4.1 Role Hierarchy
1. **Super Admin (`SUPER_ADMIN`):** Platform operator managing categories, preset banners, business verification/moderation, 1% fee ledger, payouts, SMS/payment gateway configs, and platform-wide analytics.
2. **Business Owner / Multi-Business Admin (`BUSINESS_OWNER` / `BUSINESS_ADMIN`):** Can create and manage **multiple businesses** and **multiple branches** under one account; configures branding, URL slugs, visibility (Public vs. Private), staff, services, intake forms, approval rules, coupons, and financial/staff reports.
3. **Branch Manager (`BRANCH_MANAGER`):** Manages day-to-day operations, staff rosters, bookings, and cash reconciliations for assigned branch(es).
4. **Staff / Specialist / Consultant (`STAFF`):** Individual provider (barber, dentist, psychologist, trainer, consultant). Manages personal schedule, accepts/rejects pending bookings (if permitted), chats with clients, and writes **private client/session notes**.
5. **End Customer (`CUSTOMER`):** Searches public marketplace or opens direct slug/bot link; books appointments or gym memberships; selects staff, fills intake forms, pays online or cash, applies discount codes, requests reschedule/cancellation, chats in inbox, and refers friends.

---

## 5. Functional Requirements

### FR-01: Authentication, Identity & Security
- **FR-01.1:** Passwordless Iranian mobile OTP login (`+98 9XXXXXXXXX`) with Persian & Latin digit normalization.
- **FR-01.2:** Dual session strategy: `HttpOnly`, `Secure`, `SameSite=Lax` cookies + server-validated session endpoint (`/api/auth/me`) for Web; short-lived JWT access token + rotating refresh token for React Native mobile apps.
- **FR-01.3:** Account linking for Telegram ID (`chat_id` / Mini App `initData` HMAC verification) and Instagram handle/PSID.
- **FR-01.4:** Strict Role-Based Access Control (RBAC) enforced on every server API endpoint and resource ownership check.

### FR-02: Multi-Business, Multi-Branch & Custom Branding
- **FR-02.1:** Multi-step onboarding flow (inspired by SimplyBook.me reference `t11_2b334f3a.png`): Business Name, Unique URL Slug (`time-table.ir/[slug]` and/or `[slug].time-table.ir`), Work Phone (`+98`), Business Category, Location/Branch address, and Directory Visibility toggle.
- **FR-02.2:** **Public vs. Private Visibility:** Business owners toggle whether the business appears in public marketplace search & "Newest Businesses" or is accessible strictly via direct link/QR code.
- **FR-02.3:** **Custom or Preset Header:** Owners can upload a custom banner/header image & logo OR choose from curated preset header templates per business category (barbershop, dental clinic, psychology, gym, tech consulting).
- **FR-02.4:** **Multi-Business & Multi-Branch Switcher:** A single admin account can create multiple businesses and branches (each branch with its own address, coordinates, phone, working hours, and staff assignments).

### FR-03: Multi-Staff / Resource Management & Reporting
- **FR-03.1:** Businesses can add unlimited staff/specialists (barbers, dentists, doctors, trainers, consultants), each with profile photo, specialty bio, assigned branches, assigned services, and individual weekly schedules + holiday/busy overrides.
- **FR-03.2:** Concurrent capacity: Multiple staff members at the same branch can accept bookings at the same timestamp without blocking one another, while each individual staff member is strictly protected against double-booking.
- **FR-03.3:** Customer booking flow allows choosing a specific staff member OR *"اولین فرد در دسترس"* ("First available specialist" / auto-assign).
- **FR-03.4:** **Staff & Business Reporting:** Filterable reports by date range (Jalali), branch, staff member, and service — showing total bookings, completed, pending, cancelled, no-shows, gross revenue, cash vs. online split, and 1% platform fee.

### FR-04: Services, Event Types & Gym/Club Memberships
- **FR-04.1:** Standard appointment services: duration (e.g., 15/30/45/60/90 min), buffer time before/after, min lead time, max advance window, price (Toman/Rial or free), online/in-person/phone location type.
- **FR-04.2:** **Booking Mode:** `INSTANT_CONFIRM` vs. `REQUIRES_APPROVAL` (pending business review before confirmation).
- **FR-04.3:** **Gym / Club Support:**
  - **Per-Session Booking (`SINGLE_SESSION`):** Book a specific class or time slot with capacity limit (e.g., max 15 athletes per Spinning class) and pay per session.
  - **Monthly / Recurring Membership (`SUBSCRIPTION_PASS`):** Create monthly/quarterly passes (e.g., "12 sessions/month" or "Unlimited 30-day access"), track remaining credits, auto-deduct credits on booking/check-in, and renew monthly.

### FR-05: Custom Booking Intake Forms
- **FR-05.1:** Per-service dynamic form builder allowing businesses to define required or optional questions shown during booking (e.g., for *Data Infrastructure Consulting*: "Current Tech Stack", "Current Problem / Bottleneck", "Brief Project Need").
- **FR-05.2:** Supported field types: Short Text, Long Text (Textarea), Number, Single Select, Multi-Select, Checkbox, Date (Jalali), and Optional File Upload (e.g., medical lab result, architecture diagram).
- **FR-05.3:** Submitted answers are stored structured (`JSONB` / typed rows) and displayed in the business/staff booking detail view and customer dossier.

### FR-06: Jalali Calendar Engine & Slot Generation
- **FR-06.1:** True interactive **Jalali Calendar Picker** (no raw browser Gregorian `<input type="date">`), supporting Month, Week, Day, and Agenda views (inspired by `t7`, `t8`, `t9`, `t10`), Saturday-first week layout, official Iranian holidays/Fridays highlighted, and optional secondary Gregorian/Hijri display.
- **FR-06.2:** Real-time slot computation engine combining: Branch hours ∩ Staff availability − Staff `BusyTime` − Confirmed/Pending-hold `Bookings` − Service buffer & `bookingMinLead`, executed in UTC/IANA `Asia/Tehran` and presented in Jalali.

### FR-07: Booking Lifecycle, Approval & Rescheduling
- **FR-07.1:** Booking states: `PENDING_PAYMENT` → `PENDING_APPROVAL` (if service requires approval) → `CONFIRMED` → `COMPLETED` | `NO_SHOW` | `CANCELLED` | `REJECTED`.
- **FR-07.2:** **Business Approval Queue:** Dedicated tab (`در انتظار تایید`, inspired by `t5_d163f508.png`) where business/staff can **Approve** or **Reject** (with optional rejection reason) and trigger multi-channel notifications + automatic refund if paid online.
- **FR-07.3:** **Customer Reschedule Request & Self-Service:** Customers can reschedule (within business-configured cutoff hours) or submit a *Reschedule Request* (`درخواست تغییر زمان`) selecting proposed new slot(s) for business confirmation.
- **FR-07.4:** **Double-Booking Prevention:** Atomic PostgreSQL transaction with row-level lock (`SELECT ... FOR UPDATE`) or exclusion constraint checking staff/capacity overlap at commit time.

### FR-08: Payments, Cash Option & 1% Platform Fee
- **FR-08.1:** **Payment Methods** (configurable per business/service):
  - **Online Payment:** Iranian Payment Gateways (ZarinPal primary, IDPay/NextPay/PayPing adapter pattern).
  - **Cash / Pay On-Site (`پرداخت نقدی / در محل`):** Booking confirmed (or pending approval) with `paymentMethod = CASH`, `paymentStatus = UNPAID_ON_SITE`; business marks as settled upon visit.
  - **Membership Credit:** Deducted from active Gym/Club pass.
- **FR-08.2:** **1% Platform Fee Engine:**
  - Every paid service booking or membership purchase calculates `platformFee = round(grossAmount * 0.01)` (1%).
  - For online payments: immutable double-entry ledger credits `99%` to Business Payout Balance and `1%` to Platform Revenue.
  - For cash payments: ledger tracks accrued `1%` platform fee owed by the business (deducted from online settlement balance or invoiced periodically, subject to configurable grace limit).
- **FR-08.3:** Wallet / Payout requests for Business Owners and reconciliation views for Super Admin.

### FR-09: Coupons, Discount Codes & Referral Program
- **FR-09.1:** **Business Discount Codes (`کد تخفیف`):** Businesses create promo codes (percentage or fixed Toman), valid date range (Jalali), max total uses, max uses per customer, minimum order amount, and specific services.
- **FR-09.2:** **Referral System (`معرفی دوستان`, inspired by `t1_a4ba8423.png`):**
  - Every customer and business owner has a unique shareable referral code & link (shareable via WhatsApp, Telegram, X, Copy).
  - **Dual-Sided Rewards:** Referrer & referee earn configurable perks (e.g., discounted platform fee days / bonus wallet credit / extra booking discount).
  - Dedicated Referrals screen showing code, share buttons, invited users, and earned rewards history.

### FR-10: Private Consultant / Business Notes & Client Dossiers
- **FR-10.1:** **Private Notes (`یادداشت‌های شخصی`, inspired by Mizito `t4_4bd63bb7.png` & `t2_2383e622.png`):**
  - Consultants, psychologists, doctors, and business owners can attach private notes (rich text, checklists, color-coded cards, tags, image/file attachments) to a **specific booking** or a **client dossier (`پرونده مشتری`)**.
  - **Strict Privacy:** Private notes are NEVER exposed to end customers or public APIs; visibility can be scoped to `AUTHOR_ONLY` (e.g., psychologist personal clinical notes) or `BUSINESS_STAFF` (e.g., salon color formula shared among branch stylists).

### FR-11: In-App Chat & Unified Inbox
- **FR-11.1:** Real-time / near-real-time 1:1 messaging thread between Customer and Business/Assigned Specialist (`گفتگو / صندوق پیام`), optionally linked to a booking ID.
- **FR-11.2:** Supports text, quick booking action cards (e.g., "Approve Reschedule"), image attachments, unread badges, and search.
- **FR-11.3:** Synchronized across Web Dashboard, React Native Mobile App, and optionally bridged to Telegram Bot notifications.

### FR-12: Multi-Channel Notification Engine (`نوتیف چنل`)
- **FR-12.1:** Unified event-driven notification dispatcher supporting channels:
  - **SMS:** Kavenegar, SMS.ir (existing adapters extended for templates & delivery callbacks).
  - **Mobile Push:** Firebase Cloud Messaging (FCM) for Android & APNs for iOS.
  - **Telegram Bot:** Direct message alerts with inline quick-action buttons (Confirm / Cancel / View).
  - **In-App Notification Center:** Bell icon feed with unread count and deep links.
  - **Email / Webhook / Instagram Hook:** Optional fallback & external integrations.
- **FR-12.2:** Users & businesses can configure channel preferences per event type (OTP, New Booking Request, Booking Confirmed, Rejected, Rescheduled, Cancelled, Reminders 24h/2h prior, New Chat Message, Payment Receipt).

### FR-13: Omnichannel Bots (Telegram & Instagram)
- **FR-13.1:** **Telegram Bot + Telegram Mini App (WebApp):**
  - Customers search businesses or open a business's deep link (`t.me/TimeTableBot?start=slug`), select branch/staff/service, pick Jalali date & slot, fill intake fields, and complete booking + payment.
  - Business owners receive instant booking approval alerts in Telegram with inline buttons (`✅ تایید` / `❌ رد`).
- **FR-13.2:** **Instagram Integration:**
  - Webhook-based Instagram DM conversational booking assistant (Meta Graph / Instagram Messaging API) + "Book Now" bio link landing seamlessly in mobile-optimized web/mini-flow, logging source channel (`channel = INSTAGRAM`).

### FR-14: Landing Page & Marketplace Search
- **FR-14.1:** Modern, clean, high-trust Persian RTL landing page benchmarked against Fresha, Booksy, SimplyBook.me, and Cal.com.
- **FR-14.2:** **Smart Search Bar:** Search by keyword, **Location** (Province, City, Neighborhood, "Near Me" geolocation), and **Business Category** (Barbershop, Beauty Salon, Dental/Medical Clinic, Psychology, Consulting, Gym/Club, Education).
- **FR-14.3:** **Discovery Sections:**
  - *«جدیدترین کسب‌وکارها»* (Newest public businesses carousel/grid with real Iranian business imagery).
  - Interactive Jalali date/time quick widget (inspired by `t9`/`t10`) and clear B2B CTA (*«کسب‌وکار خود را رایگان ثبت کنید»*).
- **FR-14.4:** Businesses marked `isPublic = false` are strictly excluded from all search results, sitemaps, and featured lists.

### FR-15: React Native Mobile Apps (Android & iOS)
- **FR-15.1:** Single React Native (TypeScript) codebase targeting Android & iOS with full RTL (`I18nManager.forceRTL(true)`), Vazirmatn font, and native-feeling Jalali date picker.
- **FR-15.2:** **Dual-Mode Experience (or Role-Aware Tabs):**
  - **Customer Mode:** Discover businesses, map/location filter, book & pay, view upcoming bookings, chat inbox, manage gym passes, referrals.
  - **Provider / Business Mode:** Today's schedule timeline, pending approval queue, calendar view, private client notes, staff switcher, chat inbox, push notifications.

---

## 6. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Performance** | Web LCP < 2.0s on 4G; Slot availability API p95 < 250ms; Search API p95 < 350ms. |
| **Concurrency & Integrity** | Zero double bookings under concurrent load (DB transaction + row locks / exclusion constraint). Idempotent payment verification webhooks. |
| **Security & Privacy** | Strict multi-tenant isolation (`businessId` & `userId` verified server-side); encrypted/private consultant notes; CSRF protection; Redis-backed distributed rate limiting; no secrets in client bundles. |
| **Localization & Timezones** | 100% externalized Persian strings (`fa.ts` / i18n keys — zero hardcoded or corrupted strings); internal storage strictly UTC ISO-8601; Jalali conversion purely at presentation/input layer with `Asia/Tehran` default and full IANA support. |
| **Availability & DR** | 99.9% uptime target; automated PostgreSQL backups + tested restore drills; asynchronous outbox queue so SMS/Telegram/Push outages never block booking commits. |
| **Testability** | Full E2E Playwright coverage without silent fallbacks, unit/integration concurrency tests, API contract tests (OpenAPI/Zod), and mobile E2E (Maestro/Detox). |
