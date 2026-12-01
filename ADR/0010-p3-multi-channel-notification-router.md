# ADR 0010: Multi-Channel Notification Router & Transactional Outbox

- **Status:** Accepted
- **Date:** 2026-12-02
- **Owners:** Engineering

## Context

Phase P3-3 introduces the notification infrastructure required to route booking lifecycle events, chat messages, payment outcomes, and membership reminders through multiple channels (SMS, In-App, Telegram, Push, Email) based on per-user preferences. The design must satisfy:

1. **No external I/O inside transactions or user-facing requests** (AGENTS.md §2.6). Provider HTTP calls (Kavenegar, Telegram Bot API, FCM/APNs) must happen asynchronously.
2. **Idempotency and exactly-once delivery semantics** at the outbox row level so retries and webhook replays never fan out duplicates.
3. **Preference resolution** that respects stored channel × event toggles, platform defaults (`DEFAULT_ENABLED_CHANNELS`), and recipient availability (e.g. no `TELEGRAM` row if the user lacks a `telegramChatId`).
4. **Observability** via a diagnostics endpoint (`/api/v1/notifications/outbox`) for SUPER_ADMIN and a cron worker that drains the outbox with exponential backoff and a cap on attempts.

## Decision

### Data Model (Prisma)

Add three models to `prisma/schema.prisma`:

- `NotificationOutbox` — durable delivery record per recipient + channel. Indexed by `(status, nextRetryAt)` for the worker.
- `InAppNotification` — materialised bell/inbox row per recipient. Separate from `NotificationOutbox` because the outbox tracks *delivery attempts* while the bell tracks *read state*.
- `NotificationPreference` — per-user `(eventType, channel) -> isEnabled` matrix. Missing rows fall back to `DEFAULT_ENABLED_CHANNELS`.

### Enqueue Path (`src/lib/notifications/outbox.ts`)

`enqueueNotification(input)` is the single entry point. It:
- Resolves channels for each recipient via `resolveChannels(userId, eventType, context)` (respects stored prefs, defaults, and recipient capabilities).
- Creates `NotificationOutbox` rows keyed by `idempotencyKey` (`${event}:${key}:${channel}`) so concurrent callers or retries are no-ops.
- When `channel === 'IN_APP'` and the recipient has a `userId`, upserts an `InAppNotification` row in the same transaction so the bell badge is consistent with the chat thread counters.

### Dispatcher (`src/lib/notifications/dispatcher.ts`)

`dispatchOutbox({ limit, now })`:
- Finds `PENDING` rows whose `nextRetryAt` is due (or null for first attempt).
- Calls per-channel adapters (`SMS` → Kavenegar, `TELEGRAM` → Bot API, `PUSH`/`EMAIL` → stubbed).
- On success: `status = SENT`, `nextRetryAt = null`.
- On failure: increments `attempts`; if `attempts >= MAX_ATTEMPTS (5)` → `FAILED`; else schedules `nextRetryAt = now + backoff(attempts)` with `[60s, 5m, 30m, 2h, 2h…]`.

### API Surface

| Route | Method | Auth | Purpose |
|-------|--------|------|---------|
| `/api/v1/notifications` | GET | session | Paginated in-app inbox + unread count. |
| `/api/v1/notifications/read` | POST | session | Mark all / specific IDs as read. |
| `/api/v1/notifications/preferences` | GET/PUT | session | Full event × channel matrix for the signed-in user. |
| `/api/v1/notifications/dispatch` | POST | `OUTBOX_WORKER_TOKEN` or `SUPER_ADMIN` | Drain the outbox (called by cron). |
| `/api/v1/notifications/outbox` | GET | `SUPER_ADMIN` | Diagnostics: recent outbox rows with status/attempts. |

### Settings UI

New page `/settings/notifications` renders:
- **Inbox**: paginated list with unread badge, read-at timestamps, deep links.
- **Preferences table**: rows = `EVENT_TYPES`, columns = `CHANNELS`, checkboxes bound to the matrix. Save calls `PUT /api/v1/notifications/preferences`.

### Booking Integration (`src/lib/notifications/booking-events.ts`)

Helpers `notifyBookingConfirmed`, `notifyBookingCancelled`, `notifyBookingRescheduled`, `notifyOwnerNewBooking` replaced the synchronous `sendBooking*` calls in:
- `POST /api/bookings`
- `PATCH /api/bookings/[id]` (approve/reject/cancel/reschedule via Prisma or memory store)
- `POST /api/v1/reschedule-requests/[id]`

Each helper only enqueues outbox rows; it never throws.

### Chat Integration

`src/lib/chat/repository.ts` already wrote a `NotificationOutbox` row for `CHAT_MESSAGE`. Extended it to also upsert `InAppNotification` in the same transaction so the bell/inbox is consistent with the chat thread unread counters.

### In-Memory Fallback

All stores (`store.ts`, `preferences.ts`, `outbox.ts`, `dispatcher.ts`) implement the same dual-persistence pattern used by `tenants/store.ts` and `notes/store.ts`: when `DATABASE_URL` is absent they operate on `globalThis` maps so dev and E2E work without Postgres.

## Consequences

- **Positive:** Complete decoupling of user requests from provider latency/uptime; exactly-once semantics via idempotency keys; preferences are first-class and auditable; observability endpoints enable ops to monitor queue health.
- **Negative:** Slightly more complex code path (enqueue → dispatch) vs. fire-and-forget; requires a cron/worker (`scripts/outbox-worker.mjs`) to actually deliver messages.
- **Mitigations:** Worker is a one-liner (`await dispatchOutbox()`), can run on any scheduler (Vercel Cron, pg_cron, systemd timer). The dispatcher is idempotent and safe to run concurrently.
- **Affected modules:** `prisma/schema.prisma`, `src/lib/notifications/*`, `src/app/api/v1/notifications/*`, `src/app/settings/notifications/page.tsx`, `src/app/dashboard/layout.tsx` (nav), `src/app/api/bookings/*`, `src/app/api/v1/reschedule-requests/*`, `src/lib/chat/repository.ts`.