# User Stories: Business Owner & Multi-Branch Admin (`ادمین کسب‌وکار`)

---

## US-BA-01: Fast Business Onboarding with Unique URL Slug & Public/Private Visibility
- **Priority:** P1
- **Actor:** Business Owner (e.g., Salon owner, Dental clinic director, Data consultant, Gym manager)
- **Preconditions:** User logged in via Iranian Phone OTP (`/auth`).
- **Journey Steps:**
  1. Redirected to `/onboarding` (2-step wizard inspired by SimplyBook.me reference `t11`).
  2. Step 1: Enter Business Name (*«کلینیک دندانپزشکی لبخند»*), pick unique URL slug (`labkhand-clinic` -> live availability check for `time-table.ir/labkhand-clinic`), enter Work Phone (`+98`), select Category, and enter primary Branch City/Neighborhood/Address.
  3. Toggle **Marketplace Visibility**: *"نمایش در جستجوی عمومی سایت"* (`isPublic = true`) OR *"کسب‌وکار خصوصی — فقط با لینک مستقیم"* (`isPublic = false`).
  4. Step 2: Choose a **Preset Header** from the category gallery OR upload a **Custom Header Banner & Logo**.
  5. Submit to create Business + default Branch + Owner membership.
- **Acceptance Criteria:**
  - **Given** slug `labkhand-clinic` is taken, **Then** real-time validation displays a Persian error and disables submission.
  - **Given** `isPublic = false` is chosen, **Then** `/labkhand-clinic` works via direct link, while marketplace search excludes it.
- **Test Hooks:** `tests/e2e/business-onboarding.spec.ts`

---

## US-BA-02: Manage Multiple Businesses & Multiple Branches
- **Priority:** P1
- **Actor:** Multi-Business / Franchise Admin
- **Preconditions:** Owner has an existing business.
- **Journey Steps:**
  1. Open workspace switcher in dashboard sidebar (inspired by `t1` bottom switcher).
  2. Click *«ایجاد کسب‌وکار جدید»* to create a second independent business (e.g., a gym alongside a consulting brand), OR open *«شعبه‌ها»* inside an existing business to add Branch #2 (e.g., *«شعبه زعفرانیه»* and *«شعبه سعادت‌آباد»*).
  3. Configure branch-specific address, map coordinates, phone, and operating hours.
- **Acceptance Criteria:**
  - **Given** an owner has 2 businesses and 3 branches, **When** they switch context in the sidebar, **Then** all bookings, staff, services, and financial ledgers filter strictly to the active business/branch.
- **Test Hooks:** `tests/e2e/multi-business-branches.spec.ts`

---

## US-BA-03: Add & Manage Multiple Staff / Specialists & View Per-Staff Reports
- **Priority:** P1
- **Actor:** Business Admin (e.g., Barbershop with 5 barbers, Dental clinic with 4 dentists)
- **Preconditions:** Active business and branch exist.
- **Journey Steps:**
  1. Navigate to `/dashboard/staff`.
  2. Click *«افزودن همکار / متخصص»*, enter name, phone (`+98`), role (`STAFF`), specialty title (*«متخصص ترمیمی»* or *«آرایشگر ارشد»*), avatar, assigned branch(es), and assigned services.
  3. Configure individual weekly availability (Saturday–Friday) for each staff member.
  4. Open `/dashboard/reports`, select Jalali date range (`۱۴۰۵/۰۹/۰۱` to `۱۴۰۵/۰۹/۳۰`), and filter by Staff / Branch.
- **Acceptance Criteria:**
  - **Given** Barber A and Barber B are both available Saturday `10:00–11:00`, **When** Customer 1 books Barber A at `10:00`, **Then** Barber B remains bookable at `10:00`.
  - **Given** `/dashboard/reports` loads, **Then** per-staff bookings count, completion rate, cancellations, gross revenue, cash vs. online split, and 1% platform fees match persisted records.
- **Test Hooks:** `tests/e2e/multi-staff.spec.ts`, `tests/integration/multi-staff-concurrency.test.ts`

---

## US-BA-04: Configure Services, Approval Requirement & Custom Intake Form Builder
- **Priority:** P1
- **Actor:** Business Admin / Technical Consultant (e.g., Data Infrastructure Consultant)
- **Preconditions:** Authenticated as Business Admin.
- **Journey Steps:**
  1. Navigate to `/dashboard/services` -> *«افزودن خدمت»*.
  2. Set title (*«مشاوره زیرساخت داده»*), duration (`60` min), price (`2,500,000` Toman), toggle **Requires Business Approval (`نیاز به تایید قبل از قطعی شدن`)**, and enable Online + Cash payment options.
  3. Open *«فرم اطلاعات پیش از رزرو»* (Intake Form Builder) and add fields:
     - Short Text (Required): *«استک فعلی شما چیست؟»*
     - Textarea (Required): *«مشکل فعلی یا نیاز خود را به صورت خلاصه بنویسید»*
     - Select (Optional): *«حجم تقریبی داده»*
  4. Save service.
- **Acceptance Criteria:**
  - **Given** a service has required intake fields, **When** a customer attempts to submit a booking without filling them, **Then** the API returns `400` with field-level Persian validation errors.
  - **Given** `requiresApproval = true`, **When** the booking is submitted, **Then** its status becomes `PENDING_APPROVAL` instead of `CONFIRMED`.
- **Test Hooks:** `tests/e2e/intake-form-builder.spec.ts`

---

## US-BA-05: Configure Gym / Club Monthly & Per-Session Plans
- **Priority:** P2
- **Actor:** Gym / Studio Owner
- **Preconditions:** Business category is Gym / Sports Club.
- **Journey Steps:**
  1. Navigate to `/dashboard/memberships`.
  2. Create a **Monthly Membership Plan**: *«شهریه ماهانه بدنسازی (۱۲ جلسه)»*, `30` days validity, `12` session credits, price `1,800,000` Toman (or Unlimited 30-day pass).
  3. Create a **Per-Session Group Class Service**: *«کلاس اسپینینگ»*, capacity `15` people, price `200,000` Toman, allowing payment via Online, Cash, or active Membership Credit.
- **Acceptance Criteria:**
  - **Given** a class has capacity `15`, **When** 15 customers book that slot, **Then** the 16th customer sees *"ظرفیت تکمیل"* and cannot book.
- **Test Hooks:** `tests/e2e/gym-memberships.spec.ts`

---

## US-BA-06: Review Pending Approvals, Reschedule Requests & Cash Settlements
- **Priority:** P1 / P2
- **Actor:** Business Admin / Branch Manager
- **Preconditions:** Bookings exist in `PENDING_APPROVAL` and `RESCHEDULE_REQUESTED`, plus `CASH` bookings.
- **Journey Steps:**
  1. Open `/dashboard/bookings` and click the *«در انتظار تایید»* tab (inspired by `t5_d163f508.png`).
  2. Review customer's submitted intake answers (e.g., current data stack & problem description).
  3. Click **Approve (`تایید نوبت`)** or **Reject (`رد درخواست`)** with reason.
  4. For a `RESCHEDULE_REQUESTED` booking, approve the proposed new Jalali slot.
  5. For a `CASH` booking after visit, click *«ثبت پرداخت نقدی»* (`SETTLED_CASH`).
- **Acceptance Criteria:**
  - **Given** Business Admin approves a `PENDING_APPROVAL` booking, **Then** status transitions to `CONFIRMED` and notifications dispatch across configured channels.
  - **Given** Business Admin rejects a prepaid online booking, **Then** automatic refund ledger entry & gateway refund trigger.
  - **Given** a cash booking of `500,000` Toman is settled, **Then** `5,000` Toman (`1%`) is logged as `CASH_FEE_OWED` in the business ledger.
- **Test Hooks:** `tests/e2e/booking-approval.spec.ts`, `tests/integration/cash-fee-ledger.test.ts`

---

## US-BA-07: Create Discount / Promo Codes & Manage Business Referrals
- **Priority:** P2
- **Actor:** Business Admin
- **Preconditions:** Active business with paid services.
- **Journey Steps:**
  1. Navigate to `/dashboard/coupons` -> *«کد تخفیف جدید»*.
  2. Create code `NOROOZ20` (`20%` off, max `50` uses, valid `1405/01/01`–`1405/01/15`, applicable to selected services).
  3. Navigate to `/dashboard/referrals` (inspired by `t1_a4ba8423.png`) to copy/share their business referral code to invite fellow business owners and earn 1% fee waiver days or wallet credit.
- **Acceptance Criteria:**
  - **Given** `NOROOZ20` is active and valid, **When** a customer applies it to a `1,000,000` Toman service, **Then** price drops to `800,000` Toman and the 1% platform fee is calculated on the net `800,000` Toman (`8,000` Toman).
- **Test Hooks:** `tests/e2e/coupons-referrals.spec.ts`
