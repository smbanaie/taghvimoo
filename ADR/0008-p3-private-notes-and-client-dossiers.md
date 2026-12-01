# ADR 0008: Private Consultant Notes, Client Dossiers & Author-Only Isolation

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Engineering / Product

## Context
Phase P3-1 requires consultants, dentists, trainers and other specialists to keep private working notes per client (tags, checklists, attachments, follow-ups) without ever exposing them to the customer or to unrelated staff. The existing `ClientNote`, `ChatThread` and `NotificationOutbox` Prisma models were already introduced in ADR-0005 but had no repository, API or UI.

Two hard constraints apply from `AGENTS.md`:
- Every client-scoped read/write must verify `session.userId` against the target `businessId` membership (`BusinessMember` or implicit owner).
- `ClientNote.visibility = AUTHOR_ONLY` must never leave the author's view — not even for the business owner.

Additionally, guest bookings carry only an `attendeePhone`; a durable `User` identity may not exist yet, so notes must still be attachable to those clients.

## Decision
1. **Single repository with dual persistence (`src/lib/notes/repository.ts`):**
   - Prisma branch enforces the same visibility filter as the in-memory branch (`globalThis` store used when PostgreSQL is unreachable), keeping E2E and offline development behaviour identical.
   - Every exported operation calls `requireBusinessRole()` first; there is no customer/public entry point to notes.
2. **Role-filtered serialization, not role-filtered queries:**
   - All notes for a business are loaded and then filtered in-process by `AUTHOR_ONLY ⇒ authorMemberId === viewerMemberId` and `BUSINESS_STAFF ⇒ all active members`. Filtering after load keeps the rule in one place and guarantees a single code path for both list and dossier responses.
3. **Edit/delete authority:**
   - Only the author may mutate their own note. `OWNER`/`ADMIN` may additionally manage `BUSINESS_STAFF` notes but never someone else's `AUTHOR_ONLY` note. Deletes are soft (`deletedAt` + `isArchived`) so the audit trail survives.
4. **Client identity resolution:**
   - Client routes use a stable key: `u-<userId>` when the booking is linked to a `User`, otherwise `p-<nationalPhone>`. Lookups accept either shape and bridge between them, so a note created for a guest booking keeps working after that guest is materialised into a `User`.
   - When a note is created for a phone-only client, the server upserts a minimal `User` (`phoneNumber` in canonical `+98...` form) so the note has a durable foreign key. A shared `normalizeIranianPhone()` helper (`src/lib/phone.ts`) now canonicalises phones in staff creation too, fixing a pre-existing mismatch between `0912...` and `+98912...` records.
5. **Dashboard-only APIs:**
   - `GET /api/v1/clients`, `GET /api/v1/clients/[key]`, `GET|POST /api/v1/notes`, `PATCH|DELETE /api/v1/notes/[id]`. All are cookie/Bearer authenticated and CSRF-protected by the existing middleware for mutations.

## Consequences
- **Positive:** Note privacy is enforced server-side and covered by an E2E test proving the owner cannot read a staff member's `AUTHOR_ONLY` note and cannot edit or delete it. Guest clients become first-class dossiers without requiring prior registration. Phone handling is now consistent across OTP login, staff invitations and notes.
- **Negative / Mitigations:** Aggregating clients requires scanning bookings + notes per business; acceptable for current volumes, and indexed by `(businessId, startTime)` and `(businessId, authorMemberId, deletedAt)`. If a business grows beyond tens of thousands of bookings, this moves to a materialised `ClientProfile` projection.
- **Affected Modules:** `src/lib/notes/*`, `src/lib/phone.ts`, `src/lib/tenants/repository.ts`, `src/app/api/v1/{clients,notes}/**`, `src/app/dashboard/{clients,notes}/**`, `src/app/dashboard/layout.tsx`, `src/lib/translations/fa.ts`, `tests/e2e/p3-notes.spec.ts`.
