# User Stories: Staff / Specialist / Consultant (`مشاور / پزشک / آرایشگر / مربی`)

---

## US-ST-01: View Jalali Schedule Calendar & Daily Timeline
- **Priority:** P1
- **Actor:** Staff / Specialist (e.g., Psychologist, Dentist, Barber, Consultant)
- **Preconditions:** Logged in with `STAFF` role in a business.
- **Journey Steps:**
  1. Open `/dashboard/calendar` (inspired by `t7`, `t8`, and `t2`/`t3`).
  2. Switch between Month (`ماه`), Week (`هفته`, Saturday–Friday), Day (`روز`), and Agenda (`برنامه`) views.
  3. Toggle filters (`نوبت‌ها`, `کارهای شخصی`, `زمان‌های مسدود`).
  4. Click any booking card to view customer name, phone, service, payment status, and submitted intake form answers.
- **Acceptance Criteria:**
  - **Given** a specialist has 4 bookings in Azar 1405, **Then** all bookings render on the accurate Jalali dates in `Asia/Tehran` timezone without off-by-one day shifts.
- **Test Hooks:** `tests/e2e/staff-calendar.spec.ts`

---

## US-ST-02: Manage Personal Weekly Hours & Ad-Hoc Busy Overrides
- **Priority:** P1
- **Actor:** Staff / Specialist
- **Preconditions:** Authenticated as `STAFF`.
- **Journey Steps:**
  1. Navigate to `/dashboard/availability`.
  2. Set recurring weekly hours (e.g., Saturday & Monday `09:00–13:00`, `15:00–19:00`).
  3. Add a date-specific `BusyOverride` (e.g., Jalali `1405/09/18` all day off, or `14:00–16:00` personal leave).
- **Acceptance Criteria:**
  - **Given** a specialist marks `1405/09/18` as busy, **When** a customer opens the public booking page for that specialist on `1405/09/18`, **Then** zero slots are shown for the blocked window while other staff remain bookable.
- **Test Hooks:** `tests/e2e/staff-availability.spec.ts`

---

## US-ST-03: Create & Manage Private Consultant Notes & Client Dossiers
- **Priority:** P3
- **Actor:** Psychologist / Consultant / Doctor / Stylist
- **Preconditions:** Specialist has completed or upcoming bookings with a customer.
- **Journey Steps:**
  1. Open a booking detail drawer OR navigate to `/dashboard/clients/[customerId]` (*«پرونده مشتری»*, inspired by Mizito `t2` & `t4`).
  2. Create a **Private Note (`یادداشت شخصی`)** with title, rich text summary, interactive checklist items (e.g., follow-up exercises), color tag, and optional file attachment.
  3. Select visibility: **Only Me (`فقط خودم`)** (for clinical/personal confidentiality) OR **Branch Staff (`همکاران شعبه`)** (e.g., hair dye formula for salon team).
  4. Save, search, tag, or archive notes.
- **Acceptance Criteria:**
  - **Given** a psychologist creates an `AUTHOR_ONLY` note, **When** the customer logs into their account or calls any customer/booking API, **Then** the note is NEVER returned or exposed.
  - **Given** another staff member queries `AUTHOR_ONLY` notes created by a colleague, **Then** the server returns `403 Forbidden` / excludes them from results.
- **Test Hooks:** `tests/e2e/private-notes.spec.ts`, `tests/integration/private-notes-isolation.test.ts`

---

## US-ST-04: Communicate with Customers via In-App Chat Inbox
- **Priority:** P3
- **Actor:** Staff / Consultant
- **Preconditions:** A customer initiated a chat thread from a booking or business profile.
- **Journey Steps:**
  1. Open `/dashboard/inbox` (`گفتگو`) showing unread badge count.
  2. Open the thread linked to Booking #1234.
  3. Reply with text or attach a preparation PDF, or click a quick-action button to send a reschedule link.
- **Acceptance Criteria:**
  - **Given** staff sends a reply in the inbox, **Then** the message persists, updates `lastMessageAt`, appears live in the customer's web/mobile inbox, and triggers a notification on the customer's enabled channels (Push/SMS/Telegram).
- **Test Hooks:** `tests/e2e/in-app-chat.spec.ts`

---

## US-ST-05: Configure Notification Channel Preferences (`نوتیف چنل`)
- **Priority:** P3
- **Actor:** Staff / Specialist
- **Preconditions:** Authenticated user with verified phone and optionally linked mobile device + Telegram account.
- **Journey Steps:**
  1. Open `/dashboard/settings/notifications`.
  2. Link Telegram account via one-click bot deep link.
  3. Toggle per-event preferences across channels (`SMS`, `Mobile Push`, `Telegram`, `In-App`) — e.g., receive New Booking Alerts on Telegram + Push, and 30-min reminders via Push only.
- **Acceptance Criteria:**
  - **Given** Telegram and Push are enabled for `NEW_BOOKING` and SMS is disabled, **When** a customer books with this specialist, **Then** `NotificationOutbox` dispatches Telegram + Push jobs and skips SMS for the specialist.
- **Test Hooks:** `tests/e2e/notification-preferences.spec.ts`
