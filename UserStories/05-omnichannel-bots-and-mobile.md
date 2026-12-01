# User Stories: Omnichannel Bots, React Native Mobile & Notification Channels

---

## US-OM-01: Customer Books Appointment via React Native App (Android & iOS)
- **Priority:** P3
- **Actor:** End Customer (Mobile)
- **Preconditions:** React Native app installed on Android or iOS; backend API `/api/v1/*` active.
- **Journey Steps:**
  1. Launch app (RTL layout enforced, Vazirmatn font).
  2. Sign in via Iranian Phone OTP; app stores JWT access + refresh tokens securely (`Keychain` / `EncryptedSharedPreferences`) and registers FCM/APNs push token.
  3. Search nearby businesses on Home / Map tab, open business page, pick staff, Jalali date, slot, fill intake form, apply coupon, and pay via deep-linked Iranian gateway or Cash.
  4. Receive native Push Notification when booking is confirmed or 2 hours before appointment.
- **Acceptance Criteria:**
  - **Given** access token expires after 15 minutes, **When** customer opens "My Bookings", **Then** app transparently refreshes token via `/api/v1/auth/refresh` without forcing re-login.
- **Test Hooks:** `apps/mobile/e2e/customer-booking.yaml` (Maestro)

---

## US-OM-02: Provider / Business Owner Manages Schedule, Approvals & Notes in React Native App
- **Priority:** P3
- **Actor:** Business Owner / Specialist (Mobile)
- **Preconditions:** Authenticated mobile user with `OWNER` or `STAFF` membership.
- **Journey Steps:**
  1. Switch to **Provider Mode** in mobile app.
  2. Receive real-time Push Notification for a new `PENDING_APPROVAL` booking.
  3. Tap notification -> deep links directly to booking detail + intake form answers -> tap **Approve (`تایید`)**.
  4. Open **Client Notes** tab and dictate/type a private note after a consultation.
  5. Reply to customer messages in the mobile Inbox tab.
- **Acceptance Criteria:**
  - **Given** provider taps Approve on mobile, **Then** backend updates booking atomically and pushes real-time confirmation to customer across their active notification channels.
- **Test Hooks:** `apps/mobile/e2e/provider-approval-notes.yaml` (Maestro)

---

## US-OM-03: Customer Books via Telegram Bot & Telegram Mini App
- **Priority:** P4
- **Actor:** End Customer on Telegram
- **Preconditions:** Telegram Bot webhook active (`@TimeTableIrBot`); business has public or direct slug.
- **Journey Steps:**
  1. Open `t.me/TimeTableIrBot?start=labkhand-clinic` (or search business inside bot).
  2. Bot greets in Persian with inline menu or launches **Telegram Mini App** with pre-authenticated `initData`.
  3. Select service, specialist, Jalali date, and open slot; verify phone via Telegram `request_contact` or OTP.
  4. Complete booking (`sourceChannel = TELEGRAM`).
  5. Host (if Telegram linked) receives instant Telegram message with inline buttons: `✅ تایید` / `❌ رد`.
- **Acceptance Criteria:**
  - **Given** host taps `✅ تایید` inline button in Telegram, **Then** webhook verifies host identity, confirms booking in DB, updates inline message to *"تایید شد"*, and notifies customer on Telegram + SMS.
- **Test Hooks:** `tests/integration/telegram-webhook.test.ts`

---

## US-OM-04: Customer Books via Instagram DM Automation
- **Priority:** P4
- **Actor:** End Customer on Instagram
- **Preconditions:** Business connected Instagram Business account via Meta webhook.
- **Journey Steps:**
  1. Customer sends DM *"نوبت"* or clicks *"رزرو نوبت"* quick reply on business's Instagram page.
  2. Instagram Bot replies in Persian with service options (quick replies) and either guides slot selection in DM or sends a personalized mobile-ready booking link (`?channel=instagram&ig_ref=...`).
  3. Booking is recorded with `sourceChannel = INSTAGRAM` and confirmation is sent back via Instagram DM + SMS.
- **Acceptance Criteria:**
  - **Given** a booking originates from Instagram DM/bio flow, **Then** business analytics attributes conversion to `INSTAGRAM` channel and sends confirmation DM within Meta's messaging window.
- **Test Hooks:** `tests/integration/instagram-webhook.test.ts`

---

## US-OM-05: Multi-Channel Notification Delivery & Failover (`نوتیف چنل`)
- **Priority:** P3
- **Actor:** System (`NotificationOutbox` Worker)
- **Preconditions:** Booking confirmed/rescheduled/cancelled or reminder window (`T-24h`, `T-2h`) reached.
- **Journey Steps:**
  1. Domain transaction writes event(s) to `NotificationOutbox` with unique `idempotencyKey`.
  2. Worker resolves recipient's `NotificationPreference` (`SMS`, `PUSH`, `TELEGRAM`, `IN_APP`, `EMAIL`).
  3. Dispatches messages in parallel per enabled channel using Persian templates with Jalali dates.
  4. On transient failure, retries with exponential backoff up to `maxAttempts`; never duplicates sent notifications.
- **Acceptance Criteria:**
  - **Given** SMS provider times out during booking creation, **Then** booking commit still succeeds in `<300ms` and worker retries SMS asynchronously.
- **Test Hooks:** `tests/integration/notification-outbox.test.ts`
