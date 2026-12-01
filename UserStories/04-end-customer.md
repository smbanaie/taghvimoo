# User Stories: End Customer (`کاربر نهایی / مشتری`)

---

## US-EC-01: Discover Public Businesses on Marketplace Landing Page
- **Priority:** P1
- **Actor:** End Customer (Guest or Signed-in)
- **Preconditions:** Multiple public and private businesses exist in the database.
- **Journey Steps:**
  1. Visit `/` (modern RTL marketplace landing page with slogan and Jalali date/today widget).
  2. Browse the *«جدیدترین کسب‌وکارها»* (Newest Businesses) section featuring real Iranian business photos and categories.
  3. Use the search bar: select **City / Neighborhood** (e.g., *تهران - سعادت‌آباد* or "Near Me"), select **Category** (e.g., *آرایشگاه*, *دندانپزشکی*, *باشگاه*, *مشاوره*), or type a keyword.
  4. Click a business card to navigate to `time-table.ir/[slug]`.
- **Acceptance Criteria:**
  - **Given** Business A has `isPublic = true` in Tehran and Business B has `isPublic = false`, **When** customer searches Tehran, **Then** Business A appears and Business B is strictly absent.
- **Test Hooks:** `tests/e2e/marketplace-search.spec.ts`

---

## US-EC-02: Book a Multi-Staff Business via Unique URL & True Jalali Calendar
- **Priority:** P1
- **Actor:** End Customer
- **Preconditions:** Public business page `/[slug]` has custom/preset header, 2 branches, 3 specialists, active services, and availability.
- **Journey Steps:**
  1. Visit `time-table.ir/[slug]` directly (from Instagram bio or search).
  2. View business custom/preset header, bio, address, and services.
  3. Select Branch (if multi-branch) and Service (e.g., *«اصلاح و استایل مو»*, 45 min).
  4. Select a specific Barber/Doctor OR choose *«اولین متخصص در دسترس»*.
  5. Pick a date on the interactive **Jalali Calendar** (Saturday–Friday grid, Fridays/holidays clearly marked).
  6. Pick an available time slot (e.g., `۱۴:۳۰`).
- **Acceptance Criteria:**
  - **Given** a customer selects Jalali date `۱۴۰۵/۰۹/۱۵` and slot `۱۴:۳۰`, **Then** only actually open slots for that specialist/branch are selectable, and booked slots disappear immediately.
- **Test Hooks:** `tests/e2e/public-booking-slots.spec.ts`

---

## US-EC-03: Fill Custom Intake Form (e.g., Data Infrastructure Consulting) & Pending Approval
- **Priority:** P1
- **Actor:** End Customer (e.g., CTO / Engineering Lead)
- **Preconditions:** Consultant configured service *«مشاوره زیرساخت داده»* with `requiresApproval = true` and custom intake fields.
- **Journey Steps:**
  1. Select service, Jalali date, and slot on `/[slug]`.
  2. On the Attendee & Intake step, fill Name, Phone (verified via OTP if not logged in), plus custom fields:
     - *«استک فعلی»*: `"Kafka, Spark, ClickHouse, Airflow"`
     - *«مشکل یا نیاز فعلی»*: `"تاخیر در پایپلاین‌های لحظه‌ای و نیاز به بازطراحی دریاچه داده"`
  3. Submit booking.
- **Acceptance Criteria:**
  - **Given** `requiresApproval = true`, **Then** confirmation screen clearly states *«درخواست نوبت ثبت شد و در انتظار تایید کسب‌وکار است»* (`PENDING_APPROVAL`) and sends a notification to the consultant.
- **Test Hooks:** `tests/e2e/booking-intake-approval.spec.ts`

---

## US-EC-04: Book Gym Monthly Pass vs. Per-Session Class
- **Priority:** P2
- **Actor:** End Customer (Gym Athlete)
- **Preconditions:** Gym business offers monthly membership plans and per-session classes.
- **Journey Steps:**
  1. Visit gym's page `/[gym-slug]`.
  2. Option A (Monthly): Select *«پکیج ماهانه ۱۲ جلسه»*, apply promo code, pay online (or cash at reception), receive active `CustomerMembership` with `12` credits.
  3. Option B (Per-Session): Select *«کلاس کراس‌فیت»* on Jalali date/time, choose **Pay with Membership Credit** (deducts 1 credit) OR **Pay Per-Session** (Online or Cash).
- **Acceptance Criteria:**
  - **Given** customer has `12` credits, **When** they book a class using membership credit, **Then** remaining credits become `11` and no additional gateway payment is charged.
- **Test Hooks:** `tests/e2e/customer-gym-booking.spec.ts`

---

## US-EC-05: Apply Discount Code & Choose Online vs. Cash Payment
- **Priority:** P2
- **Actor:** End Customer
- **Preconditions:** Service price is `500,000` Toman; coupon `WELCOME20` (`20%`) exists; both Online and Cash are allowed.
- **Journey Steps:**
  1. At checkout step, enter coupon code `WELCOME20` and click *«اعمال کد تخفیف»*.
  2. Verify price updates live: `500,000` -> `-100,000` -> `400,000` Toman.
  3. Choose either:
     - **Online Payment (`پرداخت آنلاین`)**: Redirect to Iranian gateway sandbox/callback -> `PAID` -> booking confirmed.
     - **Pay in Cash (`پرداخت نقدی در محل`)**: Booking confirmed immediately with `paymentMethod = CASH`.
- **Acceptance Criteria:**
  - **Given** an expired or maxed-out coupon code, **Then** API rejects it with clear Persian error without modifying order total.
  - **Given** payment gateway callback succeeds, **Then** 1% platform fee (`4,000` Toman) is recorded in ledger and booking becomes `CONFIRMED` (or `PENDING_APPROVAL`).
- **Test Hooks:** `tests/e2e/checkout-payment-coupon.spec.ts`

---

## US-EC-06: View, Request Reschedule, Cancel & Chat on Existing Bookings
- **Priority:** P0 / P1 / P3
- **Actor:** End Customer
- **Preconditions:** Customer authenticated via Phone OTP with at least one `CONFIRMED` booking.
- **Journey Steps:**
  1. Navigate to `/account/bookings`.
  2. Click *«درخواست تغییر زمان»* on a booking, select a new Jalali date/time slot, enter optional reason, and submit.
  3. Click *«گفتگو با کسب‌وکار»* to send a pre-visit question in the in-app chat inbox.
  4. Alternatively, click *«لغو نوبت»* and confirm cancellation.
- **Acceptance Criteria:**
  - **Given** customer cancels a booking, **Then** status updates to `CANCELLED`, freed slot becomes immediately bookable by others, and SMS/Push cancellation notice is sent.
  - **Given** customer requests a reschedule, **Then** business receives alert and can approve/decline without losing the existing slot until approved.
- **Test Hooks:** `tests/e2e/customer-reschedule-cancel.spec.ts`

---

## US-EC-07: Share Referral Code & Earn Rewards (`معرفی دوستان`)
- **Priority:** P2
- **Actor:** End Customer
- **Preconditions:** Authenticated customer.
- **Journey Steps:**
  1. Navigate to `/account/referrals` (inspired by `t1_a4ba8423.png`).
  2. Copy personal referral code (e.g., `SARA84K`) or click Telegram / WhatsApp / X share button.
  3. Friend signs up via referral link/code and completes their first paid booking.
  4. Both customer and friend see reward credited in *«پاداش‌های شما»* (wallet discount credit usable on next booking).
- **Acceptance Criteria:**
  - **Given** a friend registers with `SARA84K` and completes a qualifying booking, **Then** `ReferralReward` transitions from `PENDING` to `GRANTED` exactly once (idempotent).
- **Test Hooks:** `tests/e2e/customer-referrals.spec.ts`
