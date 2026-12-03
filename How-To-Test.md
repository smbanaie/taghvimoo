# How to Test — time-table.ir

Step-by-step guide to bring up the Persian scheduling SaaS locally, test it manually with predefined dev credentials, and run the Playwright E2E suite that covers all 10 user journeys.

---

## 1. Prerequisites

- Node.js 18+
- npm (comes with Node.js)
- Git (to clone)

No SMS provider account or database is required for local testing:
- In **development** the OTP is fixed to `123456` (no real SMS is sent).
- The OTP store is in-memory (no `DATABASE_URL` needed).
- Rate limiting is relaxed in dev so E2E tests run fast.

---

## 2. Bring Up the Project

```bash
# 1. Clone the repo
git clone git@github.com:data-eng-agents/time-table.git
cd time-table.ir

# 2. Install dependencies
npm install

# 3. Install Playwright browsers (Chromium only is needed)
npx playwright install --with-deps chromium

# 4. Start the local PostgreSQL cluster (Docker Compose, port 55433)
npm run db:up
npx prisma migrate deploy
npm run db:seed        # optional demo data for marketplace / booking flows

# 5. Start the dev server
npm run dev
```

The app runs at **http://localhost:3000**.

Open a browser and visit:

| Page | URL | Purpose |
|------|-----|---------|
| Landing | `/` | Persian RTL home page with demo button |
| Login / OTP | `/auth` | Phone-number OTP auth |
| Dashboard | `/dashboard` | Booking stats + recent bookings |
| Availability | `/dashboard/availability` | Weekly availability grid |
| Event types | `/dashboard/event-types` | Manage bookable services |
| Bookings | `/dashboard/bookings` | View / cancel / reschedule bookings |
| Profile | `/dashboard/profile` | Edit name, phone, timezone, language |
| Client dossiers | `/dashboard/clients` | Aggregated client history + private notes (P3-1) |
| Staff inbox | `/dashboard/inbox` | Unified chat with customers, linked to bookings (P3-2) |
| Customer inbox | `/account/inbox` | Customer side of the same conversations (P3-2) |
| Notification centre | `/settings/notifications` | In-app inbox + per-event channel toggles (P3-3) |

> The app is RTL (right-to-left) with the Vazirmatn font and Jalali calendar for all date display/input.

---

## 3. Predefined Dev & Test Credentials (OTP Bypassed in Test Mode)

On **`/auth`** and **`/login`**, test mode (`NODE_ENV !== 'production'` or `ENABLE_TEST_LOGIN=true`) enables a **scrollable quick-login directory** (`لیست کاربران تست`) plus username/password login without SMS OTP:

| Category | Name | Username | Phone | Password | Panel |
|----------|------|----------|-------|----------|-------|
| Super Admin | مدیر ارشد سامانه | `admin` | `۰۹۱۲۰۰۰۰۰۰۰` | `Admin@1405` | `/admin` |
| Business Owner | آرش رضایی (آرایشگاه فرشته) | `salon` | `۰۹۱۲۱۱۱۲۲۳۳` | `Salon@1405` | `/dashboard` |
| Staff | کیان مرادی (آرایشگاه فرشته) | `kian` | `۰۹۱۲۱۱۱۲۲۳۴` | `Staff@1405` | `/dashboard/bookings` |
| Business Owner | دکتر مریم راد (دندانپزشکی راد) | `dental` | `۰۹۱۲۳۳۳۴۴۵۵` | `Dental@1405` | `/dashboard` |
| Staff | دکتر سهراب شریفی (کلینیک راد) | `sharifi` | `۰۹۱۲۳۳۳۴۴۵۶` | `Staff@1405` | `/dashboard/bookings` |
| Business Owner | مهندس مجتبی بنائی (سپهرام) | `sepahram` | `۰۹۱۲۷۷۷۸۸۹۹` | `Data@1405` | `/dashboard` |
| Business Owner | مربی سارا نوری (باشگاه اکسیژن) | `oxygen` | `۰۹۱۳۱۱۱۵۵۰۰` | `Gym@1405` | `/dashboard` |
| Business Owner | دکتر کاوه پارسا (مشاوره خصوصی) | `private` | `۰۹۱۷۱۰۰۲۰۳۰` | `Exec@1405` | `/dashboard` |
| Customer | سارا محمدی | `sara` | `۰۹۱۲۳۴۵۶۷۸۸` | `User@1405` | `/account` |
| Customer | علی حسینی | `ali` | `۰۹۱۲۴۴۴۵۵۶۶` | `User@1405` | `/account` |
| Customer | نگار کریمی | `negar` | `۰۹۱۲۵۵۵۶۶۷۷` | `User@1405` | `/account` |

| Item | Value | Notes |
|------|-------|-------|
| Base URL | `http://localhost:3000` | Dev server |
| Test OTP (fallback) | `123456` | Still works if using the SMS OTP card |
| Telegram Mini App | `/tg` | Mobile-first Jalali booking UI (`sourceChannel: TELEGRAM`) |
| Telegram Webhook | `POST /api/v1/bots/telegram/webhook` | `/start`, `/book`, `/link`, inline `approve:<id>` / `reject:<id>` |
| Instagram Webhook | `GET`/`POST /api/v1/bots/instagram/webhook` | Meta handshake + HMAC + DM `رزرو` (`sourceChannel: INSTAGRAM`) |

### Manual quick-login flow (no OTP)

1. Open `http://localhost:3000/login` or `http://localhost:3000/auth`.
2. Filter by **همه / ادمین کل / کسب‌وکارها / کاربران** and scroll the account list.
3. Click any account row (or type username + password) to sign in immediately without OTP and open `/admin`, `/dashboard`, or `/account`.

### Manual OTP login flow (fallback)

1. Open `http://localhost:3000/auth`.
2. Enter a test phone number in the **شماره همراه** field, e.g. `۰۹۱۲۳۴۵۶۷۸۹`.
3. Click **ارسال کد تایید**.
4. Enter `123456` in the **کد تایید ۶ رقمی** field and click **تایید و ورود**.

---

## 4. Manual User Journeys

Follow these flows end-to-end in the browser. All UI text is Persian.

### Journey A — Register & log in (Scenarios 1 & 10)

1. Go to `/auth`.
2. Enter `۰۹۱۲۳۴۵۶۷۸۹`, click **ارسال کد تایید**.
3. Enter `123456`, click **تایید و ورود**.
4. Confirm redirect to `/dashboard` with the welcome message.
5. (Optional) Clear cookies, repeat with the same phone to simulate login on a new device — the existing account is recognized, no duplicate is created.

### Journey B — Create an event type (Scenario 2)

1. Log in, go to `/dashboard/event-types`.
2. Click **افزودن نوع رویداد**.
3. Fill:
   - Title: `مشاوره careers`
   - Persian title: `مشاوره شغلی`
   - Description: `جلسه مشاوره ۳۰ دقیقه‌ای برای نقشه‌راه شغلی`
   - Duration: `30` minutes
   - Minimum lead time: `60` minutes
4. Click **ذخیره**.
5. Confirm the new row appears with the Persian title, `30 دقیقه` duration, and `فعال` status.

### Journey C — Set weekly availability (Scenario 3)

1. Go to `/dashboard/availability`.
2. Select **شنبه** (Saturday) in the weekly grid, set `09:00` → `17:00`, click **افزودن بازه زمانی**.
3. Confirm the row `شنبه 09:00–17:00` appears.
4. Repeat for **دوشنبه** (Monday) `10:00` → `16:00`.
5. Click **غیرفعال کردن** on the Saturday row and confirm the status changes to **غیرفعال**.

### Journey D — Public booking flow (Scenarios 4 & 5)

1. Create at least one active event type (Journey B) and availability (Journey C).
2. Open the public booking page, e.g. `http://localhost:3000/[username]` (replace `[username]` with your host username).
3. Select an event type → Jalali date picker opens (e.g. `۱۴۰۵/۰۸/۰۶`).
4. Pick a future Jalali date, then an available time slot.
5. Fill attendee name `سارا محمدی` and phone `۰۹۱۲۳۴۵۶۷۸۸`.
6. Click **تأیید رزرو**.
7. Confirm the success page shows the booking summary (event, Jalali date, time, attendee).
8. Check the server console for the dev SMS confirmation log.

### Journey E — Reschedule & cancel (Scenarios 6 & 7)

1. Go to `/dashboard/bookings`.
2. Find a booking with status **تأیید شده**.
3. **Reschedule:** click **تغییر زمان**, pick a new Jalali date/time, confirm. Status stays **تأیید شده**, row updates.
4. **Cancel:** click **لغو**, confirm in the dialog. Status changes to **لغو شده**.

### Journey F — Dashboard & profile (Scenarios 8 & 9)

1. Go to `/dashboard` — confirm statistic cards (upcoming bookings, cancelled bookings, active event types) and the recent bookings table with Jalali dates.
2. Go to `/dashboard/profile`.
3. Edit name to `سارا محمدی`, switch language to English then back to فارسی, click **ذخیره تغییرات**.
4. Confirm the green success message `پروفایل با موفقیت ذخیره شد.` and that the form reflects the new values.

---

## 5. Run the E2E Test Suite

All 10 user scenarios are covered by Playwright tests in `tests/e2e/`. Run them serially against Chromium:

```bash
# Clean build cache, then run the full suite (1 worker, Chromium)
Remove-Item -Recurse -Force .next 2>$null; npx playwright test --project chromium --workers=1
```

PowerShell-friendly one-liner (use this on Windows):

```powershell
Remove-Item -Recurse -Force .next 2>$null; npx playwright test --project chromium --workers=1
```

### Useful variants

```bash
# Run all projects (default config)
npx playwright test

# Run a single scenario file
npx playwright test --project chromium tests/e2e/auth.spec.ts

# Run with UI mode (interactive debugger)
npx playwright test --ui

# View the last HTML report
npx playwright show-report

# Offline machine with a system Chrome/Edge instead of the bundled build
PLAYWRIGHT_CHANNEL=chrome npx playwright test --workers=2
```

> `npx playwright install` downloads browsers from a CDN. If that host is blocked,
> point `PLAYWRIGHT_CHANNEL` at an installed browser (`chrome` or `msedge`) as shown above.

### Test → scenario mapping

| # | Scenario | Test file |
|---|----------|-----------|
| 1 | Phone OTP registration | `tests/e2e/auth.spec.ts` |
| 2 | Create event type | `tests/e2e/event-types.spec.ts` |
| 3 | Weekly availability | `tests/e2e/availability.spec.ts` |
| 4 | Public booking flow | `tests/e2e/booking.spec.ts` |
| 5 | SMS confirmation | `tests/e2e/booking.spec.ts` |
| 6 | Reschedule booking | `tests/e2e/booking-reschedule.spec.ts` |
| 7 | Cancel booking | `tests/e2e/booking-cancel.spec.ts` |
| 8 | Dashboard stats | `tests/e2e/dashboard.spec.ts` |
| 9 | Edit profile | `tests/e2e/profile.spec.ts` |
| 10 | Returning-user login | `tests/e2e/auth.spec.ts` |

Expected result: **24 passed, 0 failed**.

---

## 6. Troubleshooting

| Problem | Cause / Fix |
|---------|-------------|
| `SMS provider not configured` in console | Expected in dev. OTP `123456` is still stored and accepted. No action needed. |
| Profile page redirects to `/auth` | Session cookie missing. Log in at `/auth` first, or set `tt_session` cookie manually. |
| `browserContext.addCookies: Cookie should have either url or path` | Use `domain: 'localhost', path: '/'` (not `url` + `path` together). |
| Strict mode violation on `locator('select')` | Profile page has two `<select>` elements; use `.first()` or scope by label. |
| `tsc --noEmit` errors on `csstype` | `node_modules/csstype` may be truncated; reinstall with `npm install csstype@3.1.3`. |
| Tests time out / report server keeps process alive | This is normal on Windows; the suite still reports the correct pass/fail count. |

---

## 8. Notification Outbox & Worker (P3-3)

The outbox is transactional: booking mutations, chat sends, and payment verifications only *enqueue* rows in `NotificationOutbox`. A separate worker drains the queue and delivers via provider APIs.

### Run the worker locally (one-off)

```bash
# Requires OUTBOX_WORKER_TOKEN in .env and at least one provider key
export OUTBOX_WORKER_TOKEN=your-secret-token
node -e "import('./scripts/outbox-worker.mjs').then(m => m.run())"
```

### Inspect the queue (SUPER_ADMIN)

```bash
curl -H "Cookie: tt_session=..." http://localhost:3000/api/v1/notifications/outbox?limit=20
```

### Test notification flow manually

1. Log in as a customer, create a booking → check `/settings/notifications` for the `BOOKING_CONFIRMED` in-app row.
2. Log in as the business owner, open `/dashboard/inbox` → reply in the chat → the customer's bell badge increments.
3. In `/settings/notifications` toggle **SMS** off for `BOOKING_REMINDER` → save → future reminders will only be `IN_APP`.

### Preferences API (for mobile / bots)

```bash
# GET matrix
curl -H "Cookie: tt_session=..." http://localhost:3000/api/v1/notifications/preferences

# PUT a subset of cells
curl -X PUT -H "Cookie: tt_session=..." -H "Content-Type: application/json" \
  -d '{"preferences":[{"eventType":"CHAT_MESSAGE","channel":"SMS","isEnabled":false}]}' \
  http://localhost:3000/api/v1/notifications/preferences
```

---

## 9. Troubleshooting

The repo also includes production-ready files you can review:

- `src/middleware.ts` — rate limiting, secure headers, CSP, CSRF
- `src/lib/security/rate-limit.ts` / `csrf.ts`
- `scripts/backup-db.sh` — database backup script
- `.github/workflows/` — CI/CD pipeline
- `docs/LAUNCH_CHECKLIST.md` / `docs/DB_MIGRATION_RUNBOOK.md` — ops runbooks

See `user-scenarios.md` for the full 10-scenario acceptance criteria and test-to-scenario mapping.
