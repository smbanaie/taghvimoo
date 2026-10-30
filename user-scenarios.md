# User Scenarios — time-table.ir

Ten real-world user journeys covering the complete Persian scheduling SaaS experience, from first-time registration to profile management and booking lifecycle.

---

## Scenario 1: New User Registration via Phone OTP

**Goal:** A new Iranian user creates an account using only their mobile number and SMS OTP (no email/password).

**Preconditions:** None — fresh browser, no existing session.

**Steps:**
1. Navigate to `https://timetable.ir/auth`
2. Observe Persian page title: "ورstieg با شماره همراه"
3. Enter a valid Iranian mobile number: `۰۹۱۲۳۴۵۶۷۸۹`
4. Click "ارسال کد تایید"
5. Observe success message: "کد تایید ارسال شد."
6. Form switches to OTP input step with label "کد تایید ۶ رقمی"
7. Enter a valid 6-digit OTP: `۱۲۳۴۵۶`
8. Click "تایید و ورود"
9. Observe success message: "ورstieg با موفقیت انجام شد."
10. Redirected to `/dashboard`

**Acceptance criteria:**
- Persian labels and placeholders displayed correctly
- Invalid phone format shows error without advancing
- Correct OTP creates session and redirects to dashboard
- Wrong OTP shows error message

**Related test:** `tests/e2e/auth.spec.ts`

---

## Scenario 2: Create First Event Type

**Goal:** A registered user defines a bookable service (event type) on their dashboard.

**Preconditions:** User is authenticated and on `/dashboard/event-types`.

**Steps:**
1. Navigate to `/dashboard/event-types`
2. Observe heading: "انواع رویداد"
3. Click "افزودن نوع رویداد"
4. Fill form:
   - Title: "مشاوره careers"
   - Title (Persian): "مشاوره ک infinite"
   - Description: "جلسه مشاوره ۳۰ دقیقه‌ای برای نقشه‌راه شغلی"
   - Duration: `30` minutes
   - Minimum lead time: `60` minutes
5. Click "ذخیره"
6. Observe new event type row in the table with title, duration, and "فعال" status
7. Verify event type appears in the list with correct Persian title

**Acceptance criteria:**
- New event type is created and persisted in the list
- Persian title displays correctly
- Duration and lead time are stored
- Event type is active by default

**Related test:** `tests/e2e/event-types.spec.ts`

---

## Scenario 3: Set Weekly Availability

**Goal:** A user configures recurring weekly availability so customers know when they can book.

**Preconditions:** User is authenticated. Event types exist.

**Steps:**
1. Navigate to `/dashboard/availability`
2. Observe weekly availability grid (days: شنبه through جمعه)
3. Select "شنبه" (Saturday)
4. Set start time: `09:00`, end time: `17:00`
5. Click "افزودن availability"
6. Observe Saturday availability row: 09:00–17:00, effective
7. Repeat for "دوشنبه" (Monday) 10:00–16:00
8. Observe both rows in the availability table
9. Toggle Saturday availability to "غیرفعال"
10. Observe status change to inactive

**Acceptance criteria:**
- Availability rules persist per weekday
- Time range is validated (end > start)
- Active/inactive toggle works
- Availability is used for public booking slot generation

**Related test:** `tests/e2e/availability.spec.ts`

---

## Scenario 4: Customer Books Appointment via Public Page

**Goal:** A visitor books an appointment through a host's public booking page using Jalali dates.

**Preconditions:** Host exists at `/[username]` with at least one active event type and availability.

**Steps:**
1. Navigate to `https://timetable.ir/ahmad`
2. Observe host name: "دکتر احمد احمدی" and title "متخصص مشاوره"
3. Observe event types listed: "مشاوره 초기" (30 min, free)
4. Click event type "مشاوره 초기"
5. Jalali date picker displays current Jalali date (e.g., ۱۴۰۵/۰۸/۰۶)
6. Select a future Jalali date (e.g., ۱۴۰۵/۰۸/۱۵)
7. Available time slots appear (generated from host's availability)
8. Select a time slot (e.g., 10:00)
9. Fill attendee info:
   - Name: "سارا محمدی"
   - Phone: "۰۹۱۲۳۴۵۶۷۸۸"
10. Click "تأیید رزرو"
11. Observe confirmation page: "رزرو با موفقیت انجام شد ✅"
12. Observe booking summary: event, Jalali date, time, attendee name, phone
13. Verify SMS confirmation was sent (SMS provider log or dev code display)

**Acceptance criteria:**
- Public page loads with RTL layout and Persian text
- Jalali date picker converts Gregorian ↔ Jalali correctly
- Only available slots (from host's availability) are bookable
- Booking creates confirmed record and sends confirmation SMS
- Confirmation page shows complete booking summary

**Related test:** `tests/e2e/booking.spec.ts`

---

## Scenario 5: Receive SMS Confirmation After Booking

**Goal:** Verify that booking confirmation SMS is sent to the attendee's Iranian mobile number.

**Preconditions:** A booking was just created in Scenario 4.

**Steps:**
1. After booking confirmation, check SMS provider log (dev mode shows code)
2. Or check `/dashboard/sms-logs` (admin view)
3. Verify SMS record exists:
   - Phone: `+98 9123456788`
   - Type: `confirmation`
   - Status: `sent`
   - Contains host name and booking date/time
4. Verify message body is in Persian with Jalali date format

**Acceptance criteria:**
- Confirmation SMS is sent asynchronously after booking
- SMS log contains provider message ID and status
- Message contains Persian text with booking details
- No sensitive OTP codes stored in SMS logs

**Related test:** `tests/e2e/booking.spec.ts` + `tests/e2e/sms-notifications.spec.ts`

---

## Scenario 6: Reschedule an Existing Booking

**Goal:** A user changes the time of an existing confirmed booking.

**Preconditions:** User has a confirmed booking in `/dashboard/bookings`.

**Steps:**
1. Navigate to `/dashboard/bookings`
2. Observe list of upcoming bookings with status "تأیید شده"
3. Click "تغییر زمان" on a booking
4. Jalali date picker opens with current booking date selected
5. Select a new future Jalali date (e.g., ۱۴۰۵/۰۸/۲۰)
6. Select a new available time slot
7. Click "تأیید تغییر زمان"
8. Observe confirmation: "زمان رزرو تغییر کرد"
9. Booking row updates with new Jalali date and time
10. SMS reschedule notification sent to attendee

**Acceptance criteria:**
- Only available slots can be selected (no double booking)
- Booking status remains "تأیید شده" after reschedule
- SMS reschedule notification sent
- Old time slot becomes available again

**Related test:** `tests/e2e/booking-reschedule.spec.ts`

---

## Scenario 7: Cancel a Booking

**Goal:** A user cancels an upcoming booking and frees the time slot.

**Preconditions:** User has a confirmed booking.

**Steps:**
1. Navigate to `/dashboard/bookings`
2. Find booking with status "تأیید شده"
3. Click "لغو" button on the booking row
4. Confirm cancellation in dialog: "آیا از لغو این نوبت مطمئن هستید؟"
5. Click "بله، لغو شود"
6. Observe booking status changes to "لغو شده"
7. SMS cancellation notification sent to attendee
8. Time slot becomes available for others to book

**Acceptance criteria:**
- Cancellation requires explicit confirmation
- Booking status updates to cancelled immediately
- SMS cancellation notification sent
- Freed slot is bookable by other customers

**Related test:** `tests/e2e/booking-cancel.spec.ts`

---

## Scenario 8: View Dashboard with Upcoming Bookings

**Goal:** A user views their dashboard showing booking statistics and recent activity.

**Preconditions:** User is authenticated with existing bookings.

**Steps:**
1. Navigate to `/dashboard`
2. Observe welcome message: "خوش آمدید، [Name]"
3. Observe statistic cards:
   - "نوبت‌های آینده": count of confirmed bookings
   - "نوبت‌های لغو شده": count of cancelled bookings
   - "انواع رویداد فعال": count of active event types
4. Observe "نوبت‌های اخیر" table with columns: رویداد, تاریخ, زمان, وضعیت
5. Each booking row shows Jalali date and Persian status badge
6. Click a booking row to view details
7. Observe booking detail modal/page with attendee info and SMS history

**Acceptance criteria:**
- Dashboard loads with RTL layout and Persian text
- Statistics reflect actual booking data
- Booking table shows Jalali dates
- Status badges use Persian text (تأیید شده / لغو شده)

**Related test:** `tests/e2e/dashboard.spec.ts`

---

## Scenario 9: Edit Profile (Phone, Timezone, Name)

**Goal:** A user updates their personal information and preferences.

**Preconditions:** User is authenticated.

**Steps:**
1. Navigate to `/dashboard/profile`
2. Observe form fields:
   - نام و نام خانوادگی (pre-filled)
   - شماره همراه (pre-filled, E.164 format)
   - منطقه زمانی (dropdown, default Asia/Tehran)
   - زبان (dropdown, default فارسی)
3. Change name to "سارا محمدی už"
4. Change timezone to "آسیا/تهران" (already selected)
5. Change language to "English" then back to "فارسی"
6. Click "ذخیره تغییرات"
7. Observe success message: "پروفایل با موفقیت ذخیره شد."
8. Form reflects updated values
9. Session updates (welcome message shows new name)

**Acceptance criteria:**
- Profile fields are editable and persist
- Timezone dropdown includes Asia/Tehran and other IANA zones
- Language preference stored (fa/en)
- Success message shown after save
- Updated name reflected in dashboard welcome

**Related test:** `tests/e2e/profile.spec.ts`

---

## Scenario 10: Login on New Device with Existing Phone

**Goal:** A returning user authenticates on a new device using their registered phone number.

**Preconditions:** User account exists from Scenario 1 (phone: +98 9123456789).

**Steps:**
1. Clear all cookies/session (new device simulation)
2. Navigate to `https://timetable.ir/auth`
3. Enter existing mobile number: `۰۹۱۲۳۴۵۶۷۸۹`
4. Click "ارسال کد تایید"
5. Observe message: "کد تایید ارسال شد."
6. Enter OTP: `۱۲۳۴۵۶`
7. Click "تایید و ورود"
8. Observe success: "ورstieg با موفقیت انجام شد."
9. Redirected to `/dashboard`
10. Observe existing event types and bookings are intact

**Acceptance criteria:**
- Existing phone number is recognized (no duplicate account created)
- OTP verification works for returning users
- Session restored with existing data
- No data loss across devices

**Related test:** `tests/e2e/auth.spec.ts` (returning user variant)

---

## Scenario Acceptance Summary

| # | Scenario | Key Assertion |
|---|----------|---------------|
| 1 | Phone OTP registration | Session created, dashboard redirected |
| 2 | Create event type | Event type row appears with Persian title |
| 3 | Weekly availability | Weekday rows with time ranges persist |
| 4 | Public booking | Confirmed booking + SMS sent |
| 5 | SMS confirmation | SMS log has type=confirmation, status=sent |
| 6 | Reschedule | New Jalali date/time, SMS reschedule sent |
| 7 | Cancel booking | Status=لغو شده, slot freed |
| 8 | Dashboard | Stats match bookings, Jalali dates shown |
| 9 | Edit profile | Changes persist, success message |
| 10 | Returning login | Same account, data intact |

---

## Running the Scenarios

```bash
# Install dependencies
npm install

# Install Playwright browsers
npx playwright install --with-deps chromium

# Run all scenario tests
npm run test:e2e

# Run specific scenario
npx playwright test --project chromium tests/e2e/auth.spec.ts

# View HTML report
npx playwright show-report
```

**Test-to-scenario mapping:**

| Scenario | Test file |
|----------|-----------|
| 1, 10 | `tests/e2e/auth.spec.ts` |
| 2 | `tests/e2e/event-types.spec.ts` |
| 3 | `tests/e2e/availability.spec.ts` |
| 4, 5 | `tests/e2e/booking.spec.ts` |
| 6 | `tests/e2e/booking-reschedule.spec.ts` |
| 7 | `tests/e2e/booking-cancel.spec.ts` |
| 8 | `tests/e2e/dashboard.spec.ts` |
| 9 | `tests/e2e/profile.spec.ts` |
