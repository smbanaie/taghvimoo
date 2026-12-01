# User Stories: Super Admin (`ادمین اصلی پلتفرم`)

---

## US-SA-01: Manage Business Categories & Preset Header Templates
- **Priority:** P1
- **Actor:** Super Admin
- **Preconditions:** Authenticated as `SUPER_ADMIN` at `/admin/catalog`.
- **Journey Steps:**
  1. Navigate to `/admin/categories`.
  2. Create or edit a Persian business category (e.g., *«آرایشگاه و زیبایی»*, *«کلینیک دندانپزشکی»*, *«روانشناسی و مشاوره»*, *«باشگاه ورزشی»*, *«مشاوره فنی و دیتا»*) with icon and sort order.
  3. Navigate to `/admin/preset-headers`.
  4. Upload curated Iranian business banner images and assign them to categories as preset header templates.
- **Acceptance Criteria:**
  - **Given** a new preset header is published under a category, **When** a Business Owner opens onboarding or branding settings, **Then** the preset header appears in their selectable gallery immediately.
- **Test Hooks:** `tests/e2e/admin-catalog.spec.ts`

---

## US-SA-02: Moderate Public Businesses & Enforce Private Visibility
- **Priority:** P1
- **Actor:** Super Admin
- **Preconditions:** Businesses registered on the platform (mix of `isPublic: true` and `isPublic: false`).
- **Journey Steps:**
  1. Open `/admin/businesses`.
  2. Filter by status (`ACTIVE`, `SUSPENDED`), category, city, or visibility (`Public` vs. `Private`).
  3. Inspect a newly registered public business (name, slug, branch address, phone, custom header).
  4. Suspend a policy-violating business or verify/feature a trusted business.
- **Acceptance Criteria:**
  - **Given** a business is suspended by Super Admin, **When** an anonymous customer searches the marketplace or visits `/[slug]`, **Then** the business is excluded from search and `/[slug]` shows an unavailable notice.
  - **Given** a business has `isPublic = false`, **Then** Super Admin sees its visibility flag as `Private` and the marketplace search API never returns it.
- **Test Hooks:** `tests/e2e/admin-moderation.spec.ts`, `tests/integration/marketplace-visibility.test.ts`

---

## US-SA-03: Audit 1% Platform Commission Ledger & Approve Payouts
- **Priority:** P2
- **Actor:** Super Admin
- **Preconditions:** Online bookings (with 1% platform fee) and cash bookings (with 1% accrued cash fee) exist; a Business Owner submitted a `PayoutRequest`.
- **Journey Steps:**
  1. Navigate to `/admin/finance`.
  2. Review KPI cards: Gross GMV, Total 1% Platform Revenue (Online + Cash Owed), Pending Payouts, Overdue Cash Fee Balances.
  3. Inspect `LedgerEntry` breakdown for a selected business showing `MERCHANT_CREDIT (99%)`, `PLATFORM_FEE_1PCT (1%)`, and `CASH_FEE_OWED`.
  4. Open a pending `PayoutRequest`, verify the business's Sheba/IBAN, execute bank settlement, and mark `PAID` with reference ID.
- **Acceptance Criteria:**
  - **Given** a 1,000,000 Toman online booking completes, **Then** `LedgerEntry` records `+990,000` for the business and `+10,000` (1%) for platform revenue.
  - **Given** Super Admin marks a payout `PAID`, **Then** a `PAYOUT_DEBIT` ledger entry is appended and the business owner receives a notification.
- **Test Hooks:** `tests/integration/ledger-1pct.test.ts`, `tests/e2e/admin-payouts.spec.ts`

---

## US-SA-04: Configure & Monitor SMS, Payment & Bot Gateways
- **Priority:** P1
- **Actor:** Super Admin
- **Preconditions:** Authenticated as `SUPER_ADMIN` at `/admin/system-health`.
- **Journey Steps:**
  1. View delivery success rates for SMS providers (Kavenegar / SMS.ir), Payment gateways (ZarinPal / IDPay), FCM/APNs push, and Telegram/Instagram webhooks.
  2. Inspect failed `NotificationOutbox` jobs and trigger manual retry or switch active SMS provider failover.
- **Acceptance Criteria:**
  - **Given** primary SMS provider errors spike, **When** Super Admin switches default provider in config, **Then** subsequent outbox dispatches route through the secondary provider without dropping queued messages.
- **Test Hooks:** `tests/e2e/admin-health.spec.ts`
