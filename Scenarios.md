# E2E Test Scenarios — time-table.ir

Real-world scenarios covered by Playwright tests in `tests/e2e/`.

---

## 1. Landing Page — Persian RTL

**File:** `tests/e2e/landing-page.spec.ts`

| # | Scenario | Steps | Expected Result |
|---|----------|-------|-----------------|
| 1 | Page loads with Persian title and RTL direction | Go to `/` | `<title>` contains `time-table.ir`; `<html dir="rtl" lang="fa">` |
| 2 | Persian feature list is visible | Go to `/` | Features card shows 5 Persian feature items: RTL, Jalali, SMS OTP, booking page, SMS notifications |
| 3 | Vazirmatn font is configured | Go to `/` | `--font-vazirmatn` CSS variable is defined on `:root` |
| 4 | Demo button navigates to booking page | Click "رزرو نمایشی" | URL changes to `/book/demo` |

---

## 2. SMS OTP Authentication — Iranian Phone Flow

**File:** `tests/e2e/auth.spec.ts`

| # | Scenario | Steps | Expected Result |
|---|----------|-------|-----------------|
| 1 | Phone login page displays Persian labels | Go to `/auth` | Title: "ورstieg با شماره همراه"; label: "شماره همراه"; placeholder: "۰۹۱۲۳۴۵۶۷۸۹"; button: "ارسال کد تایید" |
| 2 | Invalid phone number shows error | Enter `invalid`, click send | Error message: "شماره همراه معتبر نیست."; stays on phone step |
| 3 | Valid Iranian mobile advances to OTP | Enter `۰۹۱۲۳۴۵۶۷۸۹`, click send | Success message: "کد تایید ارسال شد."; OTP input and "تایید و ورود" button appear |
| 4 | OTP verification completes login | Send OTP, enter `۱۲۳۴۵۶`, click verify | Success message: "ورstieg با موفقیت انجام شد." |

---

## 3. Public Booking Flow — Persian

**File:** `tests/e2e/booking.spec.ts`

| # | Scenario | Steps | Expected Result |
|---|----------|-------|-----------------|
| 1 | Booking page shows Persian title | Go to `/book/demo` | Heading: "رزرو نوبت"; section: "انتخاب خدمت" |
| 2 | Event types listed in Persian | Go to `/book/demo` | Shows "مشاوره" (30 min) and "پیگیری" (15 min) |
| 3 | Select event advances to date step | Click "مشاوره" | Shows "انتخاب تاریخ و زمان" with Jalali date picker |
| 4 | Jalali date displays correctly | Click "مشاوره", enter `2026-10-28` | Display shows `1405/08/06` and month "آبان" |
| 5 | Full booking flow completes | Select event → date → fill attendee → confirm | Confirmation page shows attendee name "احمد احمدی" and phone "۰۹۱۲۳۴۵۶۷۸۹" |
| 6 | RTL layout on booking page | Go to `/book/demo` | `<html dir="rtl">`; buttons are right-aligned |

---

## 4. Jalali Date Picker

**File:** `tests/e2e/jalali-date-picker.spec.ts`

| # | Scenario | Steps | Expected Result |
|---|----------|-------|-----------------|
| 1 | Jalali date in correct format | Select event, enter `2026-10-28` | Display: `1405/08/06`, month: "آبان" |
| 2 | Date input proceeds to attendee | Select event, enter date, click continue | Shows "اطلاعات مشترک" (attendee info step) |
| 3 | Persian month names displayed | Select event, enter `2026-03-21` | Display: `1405/01/01`, month: "فروردین" |

---

## Running the Tests

```bash
# Install dependencies (first time only)
npm install

# Install Playwright browsers (first time only)
npx playwright install chromium

# Run all E2E tests
npm run test:e2e

# Run with UI mode
npm run test:e2e:ui

# View last HTML report
npm run test:e2e:report
```

## Test Configuration

- **Framework:** Playwright Test (`@playwright/test`)
- **Browser:** Chromium (Desktop Chrome)
- **Base URL:** `http://localhost:3000` (served by `next dev` via `webServer`)
- **Test directory:** `tests/e2e/`
- **Test IDs:** All interactive elements use `data-testid` attributes for stable selection

## Persian-Specific Test Coverage

- ✅ RTL layout (`dir="rtl"`, `lang="fa"`)
- ✅ Persian text rendering (Farsi labels, descriptions, buttons)
- ✅ Jalali calendar conversion (Gregorian → Jalali, Persian month names)
- ✅ Persian digit input (`۰۹۱۲۳۴۵۶۷۸۹` format)
- ✅ Vazirmatn Persian font configuration
