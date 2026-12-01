# ADR 0009: In-App Chat, Unified Inbox & Server-Sent Event Delivery

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Engineering / Product

## Context
Phase P3-2 requires real-time conversation between customers and businesses/staff, anchored to a booking where one exists, with unread counters and a quick booking card. The `ChatThread` / `ChatMessage` models and the `ChatSenderType` enum already existed from ADR-0005 but had no repository, API or UI.

Constraints from `AGENTS.md`:
- Every business-scoped read/write must verify `session.userId` against the target `businessId` membership.
- A customer must only ever see their own threads.
- No external provider (SMS/Push/Telegram) may be awaited inside a database transaction — notifications go through `NotificationOutbox` (§2.6).
- Persian copy lives in `src/lib/translations/fa.ts`, RTL and logical CSS properties (§2.5).

Additional product constraint: a single user is frequently both a business owner and a customer of other businesses, so the same account must be able to act in both roles.

## Decision
1. **One repository, dual persistence (`src/lib/chat/repository.ts`):**
   - A Prisma branch and an in-memory branch (`globalThis` store, used when PostgreSQL is unreachable) expose identical semantics, so E2E, offline development and production share one behaviour contract.
   - Every exported operation resolves the viewer first, then authorizes: staff access requires `requireBusinessRole(businessId, userId)`; customer access requires `thread.customerId === userId`.
2. **Explicit viewer role, safe default:**
   - Endpoints accept `as=staff|customer`. When omitted, the repository prefers `STAFF` if the caller is an active member, otherwise `CUSTOMER`.
   - A caller who is neither a member nor the owning customer gets `403` — verified by E2E for detail, list and post.
3. **Thread identity:**
   - `ChatThread` carries a `@@unique([businessId, customerId, bookingId])` index and `bookingId` is nullable so a customer can open a general conversation without a booking. Because PostgreSQL treats `NULL` as distinct in unique indexes, general threads are deduplicated by lookup and a create-retry on conflict, so a double-submit reuses the thread instead of forking the conversation.
   - When starting a thread with a `bookingId`, the server re-validates that the booking belongs to the same `businessId` (guest bookings have no `customerId`, so the check is on `businessId` only).
4. **Read state:**
   - Unread is derived, not stored on the thread: `ChatMessage.readAt IS NULL` counted per thread and filtered by the *opposite* sender type (`CUSTOMER` messages are unread for staff, `STAFF` messages are unread for the customer).
   - Opening a thread marks the opposite side's messages read inside a single `updateMany`, so counters cannot drift from the message list.
5. **Real-time transport: SSE first, polling fallback:**
   - `GET /api/v1/chat/threads/[id]/stream` returns `text/event-stream` and emits `ready`, incremental `messages` frames (cursor = last seen `createdAt`), periodic `state` frames for unread counts, plus a 15s comment heartbeat.
   - The React panel (`src/components/chat/thread-panel.tsx`) uses `EventSource` and silently degrades to a 5s `setInterval` refetch if the stream errors. No WebSocket server is introduced, keeping the Next.js app deployable as a single process.
6. **Notification fan-out stays transactional:**
   - `sendChatMessage` writes the message, bumps `thread.lastMessageAt`, and inserts an `IN_APP` `NotificationOutbox` row with `idempotencyKey = chat:<messageId>` in one transaction. Delivery is P3-3's responsibility.
7. **Privacy in serialization:**
   - Customer phone numbers are masked (`0912***456`) in thread summaries so staff lists and customer lists never leak full numbers, and `attachmentsJson` is validated as a string array before serialization.

## Consequences
- **Positive:** Chat is authorized by the same membership helper as every other tenant resource, so there is one authorization story. Unread counters are derived from messages, so they are always consistent with what the UI shows. SSE keeps deployment simple (no extra socket server, no sticky sessions) while still feeling live, and the polling fallback keeps the inbox usable behind proxies that buffer streams.
- **Negative / Mitigations:** The SSE route polls the database every 3s per open thread, which is acceptable at current volumes but will need `LISTEN/NOTIFY` or a broker fan-out at higher concurrency. Threads are capped at the newest 500 messages per fetch; pagination beyond that is deferred to the mobile phase. Only the business owner receives the in-app notification row for staff replies today; per-member routing is part of P3-3's preference matrix.
- **Affected Modules:** `src/lib/chat/*`, `src/app/api/v1/chat/threads/**`, `src/app/dashboard/inbox/page.tsx`, `src/app/account/inbox/page.tsx`, `src/components/chat/thread-panel.tsx`, `src/app/dashboard/layout.tsx`, `src/lib/translations/fa.ts`, `tests/e2e/p3-chat.spec.ts`.
