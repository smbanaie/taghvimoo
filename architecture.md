# Architecture — time-table.ir (Persian Scheduling Platform)

Full technical architecture for a Cal.com-like scheduling platform for Persian users, built as an **independent codebase** (no upstream fork dependency).

> **Reference:** The scheduling-engine concept was inspired by [calcom/cal.diy](https://github.com/calcom/cal.diy). This project does **not** depend on or fork cal.diy; it is an independent codebase. The original is noted here only as a point of reference.

---

## 1. Overview & System Diagram

```mermaid
flowchart TD
    User[Persian User / Booker] <-->|HTTPS, RTL UI| PublicPage[Public Booking Page]
    PublicPage --> API[tRPC API (Next.js)]
    API --> Auth[Auth: Mobile + SMS OTP]
    API --> Cal[Scheduling Engine: availability, event types, bookings]
    Cal --> DB[(PostgreSQL)]
    API --> SMS[SMS Adapter: Kavenegar / SMS.ir / FarazSms / Ghasedak]
    SMS --> Provider[(Iranian SMS Gateway)]
    API --> Job[Background Jobs: reminders, OTP expiry]
    Job --> SMS
    Upstream[Reference only: calcom/cal.diy] -. inspiration .-> Fork[Independent codebase: time-table.ir]
    Fork --> Deploy[Docker Compose Deploy]
```

**Core principle:** Keep scheduling calculations and database storage Gregorian/ISO; expose Jalali dates and RTL only at the presentation/input layer. This protects availability calculations, recurring bookings, and time-zone conversions.

---

## 2. Core Services / Components

| Component | Responsibility | Notes |
|-----------|---------------|-------|
| **Next.js App Router** | Public booking pages, auth pages, admin dashboard | RTL layout, Persian copy, mobile-first |
| **tRPC** | Type-safe API: booking, availability, auth, SMS | Reuses Cal.diy procedures where possible |
| **Auth service** | Mobile-number registration, OTP verify, session | Phone-first; `+.98` normalization |
| **Scheduling engine** | Availability rules, event types, booking creation, conflict detection | From Cal.diy; minimally modified |
| **SMS adapter** | Provider-independent interface to Iranian gateways | Kavenegar, SMS.ir, FarazSms, Ghasedak |
| **Job queue** | OTP expiry, booking reminders, duplicate prevention | Async; provider outage must not block booking |
| **PostgreSQL** | Users, event types, availability, bookings, OTPs, SMS logs | Prisma ORM; in-house data model |
| **Admin dashboard** | Manage users, event types, booking logs, SMS config | Basic admin for MVP |

---

## 3. Data Flow / Pipeline

### Booking flow
1. Booker opens a public booking page (Persian, RTL).
2. Selects event type → Jalali date picker → available slot (converted to Gregorian/ISO internally).
3. Enters mobile number → SMS OTP sent via adapter → verified.
4. Booking created in PostgreSQL with `status = confirmed`.
5. Confirmation SMS sent asynchronously.

### OTP flow
1. User requests OTP → rate-limit check (per phone/IP).
2. OTP generated, expiry set (e.g. 5 min), stored hashed in DB.
3. SMS sent via adapter; delivery logged (OTP itself not logged).
4. User submits OTP → verify against hash → session issued.

### Release flow
1. Build and test on a feature branch.
2. Open a pull request; run the full regression suite.
3. Deploy to staging and exercise real booking scenarios.
4. Merge into `main`, tag a release, deploy to production.
5. Keep the previous known-good image and a tested database recovery plan.

---

## 4. Technology Stack & Rationale

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Core engine | Independent Next.js scheduling engine | No upstream dependency; availability and booking logic built in-house for the Persian market |
| Frontend | Next.js (App Router) | In-house RTL-friendly UI |
| API | tRPC | Type-safe endpoints |
| ORM / DB | Prisma + PostgreSQL | In-house data model |
| Styling | Tailwind CSS | Fast RTL-friendly UI |
| i18n | next-i18next / react-intl | Persian translations in localization files, not hardcoded |
| Jalali dates | `jalaali-js` / `persian-date` | Presentation/input only; engine stays Gregorian |
| SMS | `iran-sms`-style adapter | Unified API for Kavenegar, SMS.ir, FarazSms, Ghasedak |
| Auth | Cal.diy auth + SMS OTP | Phone-first authentication |
| Deployment | Docker Compose | Repeatable deployments, rollbacks, local parity |

---

## 5. Database Schema (SQL)

Retain the Cal.diy/Prisma data model wherever possible. Below is the conceptual SQL with Persian-specific additions and indexes.

```sql
-- Users (phone-first auth)
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_number  VARCHAR(20) NOT NULL UNIQUE,       -- normalized +98...
    name          VARCHAR(100),
    timezone      VARCHAR(64) NOT NULL DEFAULT 'Asia/Tehran',
    locale        VARCHAR(10) NOT NULL DEFAULT 'fa',
    email         VARCHAR(255),
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    image_url     TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_phone ON users(phone_number);

-- OTP codes (phone verification)
CREATE TABLE verification_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    identifier  VARCHAR(255) NOT NULL,               -- phone number
    token       VARCHAR(255) NOT NULL,               -- hashed OTP
    expires     TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_verification_tokens_identifier ON verification_tokens(identifier);
CREATE INDEX idx_verification_tokens_expires ON verification_tokens(expires);

-- Event types (what a user offers)
CREATE TABLE event_types (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(200) NOT NULL,
    title_fa        VARCHAR(200),                    -- Persian title
    description     TEXT,
    description_fa  TEXT,
    duration        INTEGER NOT NULL,                -- minutes
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    booking_min_lead INTEGER NOT NULL DEFAULT 60,   -- minutes
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_event_types_user ON event_types(user_id);
CREATE INDEX idx_event_types_active ON event_types(is_active);

-- Availability rules per user
CREATE TABLE availability (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weekday     INTEGER NOT NULL,                    -- 0=Saturday (Iranian week start), 6=Friday
    start_time  TIME NOT NULL,
    end_time    TIME NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_availability_user_weekday ON availability(user_id, weekday);

-- Blocked / busy times
CREATE TABLE busy_times (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_at  TIMESTAMPTZ NOT NULL,
    end_at    TIMESTAMPTZ NOT NULL,
    reason    TEXT
);

CREATE INDEX idx_busy_times_user_range ON busy_times(user_id, start_at, end_at);

-- Bookings
CREATE TABLE bookings (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type_id     UUID NOT NULL REFERENCES event_types(id),
    user_id           UUID REFERENCES users(id),     -- host
    attendee_name     VARCHAR(200) NOT NULL,
    attendee_phone    VARCHAR(20) NOT NULL,
    attendee_email    VARCHAR(255),
    start_time        TIMESTAMPTZ NOT NULL,          -- stored Gregorian/ISO
    end_time          TIMESTAMPTZ NOT NULL,
    status            VARCHAR(32) NOT NULL DEFAULT 'pending', -- pending, confirmed, cancelled, rescheduled
    jalali_date_fa    VARCHAR(20),                   -- display-only Jalali string
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_bookings_event_start ON bookings(event_type_id, start_time);
CREATE INDEX idx_bookings_user_status ON bookings(user_id, status);
CREATE INDEX idx_bookings_start_end ON bookings(start_time, end_time);  -- conflict detection
CREATE INDEX idx_bookings_attendee_phone ON bookings(attendee_phone);

-- SMS delivery log (do NOT store OTP or sensitive message content)
CREATE TABLE sms_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone       VARCHAR(20) NOT NULL,
    provider    VARCHAR(50) NOT NULL,                -- kavenegar, sms_ir, farazsms, ghasedak
    message_type VARCHAR(50) NOT NULL,              -- otp, confirmation, reminder, cancellation
    status      VARCHAR(32) NOT NULL,                -- sent, failed, delivered
    provider_id VARCHAR(100),                        -- provider message id
    error       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sms_logs_phone_created ON sms_logs(phone, created_at);
```

> **Storage rule:** All `TIMESTAMPTZ` fields are Gregorian/ISO. Jalali strings are display-only (`jalali_date_fa`) and never used in scheduling logic.

---

## 6. API Endpoints (tRPC)

| Endpoint | Method | Purpose | Auth |
|----------|--------|---------|------|
| `auth.sendOtp` | mutation | Request SMS OTP to phone | Public (rate-limited) |
| `auth.verifyOtp` | mutation | Verify OTP, create/return session | Public (rate-limited) |
| `auth.me` | query | Current user profile | Session |
| `eventTypes.list` | query | List public event types for a user | Public |
| `eventTypes.create` | mutation | Create a personal event type | Session |
| `availability.get` | query | Available slots for a date range | Public |
| `bookings.create` | mutation | Create a booking + send confirmation SMS | Public (rate-limited) |
| `bookings.cancel` | mutation | Cancel a booking + send SMS | Session or booking owner |
| `bookings.reschedule` | mutation | Reschedule + send SMS | Session or booking owner |
| `admin.smsConfig` | query/mutation | Configure Iranian SMS provider credentials | Admin |
| `admin.bookings` | query | List all bookings (admin) | Admin |

---

## 7. Frontend Structure

```
src/app/
├── (fa)/                          # Persian locale group
│   ├── layout.tsx                 # RTL dir, Vazirmatn font, Persian meta
│   ├── [username]/                # Public booking page
│   │   ├── page.tsx               # Event type selection
│   │   ├── [eventTypeId]/         # Jalali date + slot picker
│   │   └── book/                  # Attendee info + OTP
│   ├── auth/                      # Phone + OTP pages
│   └── dashboard/                 # Host dashboard (event types, bookings)
src/components/
├── ui/                            # Shadcn-style primitives (RTL-aware)
├── booking/                       # Calendar, slot grid, time picker
├── jalali/                        # Jalali date picker & formatter (presentation)
├── sms/                           # OTP input, resend cooldown UI
└── i18n/                          # Persian translation keys (no hardcoded strings)
```

**Localization rules:**
- Interface: Persian text, `dir="rtl"`, Vazirmatn font.
- Calendar display: Jalali for Persian users.
- Internal storage: Gregorian `TIMESTAMPTZ`.
- Time zones: explicit `Asia/Tehran` + IANA support.
- Weekdays: Persian labels; first day = Saturday (Iranian convention).
- Numbers: Persian or Latin digits by user preference.
- Public booking pages: mobile-first, minimal steps, no unnecessary English UI.

---

## 8. Key Code Snippets

### SMS provider-independent adapter (`src/lib/sms/adapter.ts`)

```typescript
export interface SmsProvider {
  send(params: { to: string; message: string }): Promise<{ ok: boolean; messageId?: string; error?: string }>;
}

export interface SmsConfig {
  provider: 'kavenegar' | 'sms_ir' | 'farazsms' | 'ghasedak';
  apiKey: string;
  lineNumber?: string;
  from?: string;
}

export class SmsAdapter {
  constructor(private config: SmsConfig) {}

  async send({ to, message }: { to: string; message: string }) {
    const provider = this.createProvider(this.config);
    try {
      const result = await provider.send({ to, message });
      await logSms(this.config.phone, this.config.provider, messageType, result);
      return result;
    } catch (err) {
      await logSms(..., 'failed', String(err));
      throw err;
    }
  }
}
```

> Send SMS **asynchronously** where practical so a provider outage never blocks a booking.

### Jalali presentation layer (`src/lib/jalali/format.ts`)

```typescript
import { toJalali } from 'jalaali-js';

export function toJalaliDisplay(iso: Date): string {
  const g = { gy: iso.getFullYear(), gm: iso.getMonth() + 1, gd: iso.getDate() };
  const j = toJalali(g.gy, g.gm, g.gd);
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`;
}

// Scheduling logic stays Gregorian; this is used ONLY for display/input.
```

### OTP rate limiting (concept)

```typescript
// Per phone + IP: max 3 OTPs per 10 min, resend cooldown 60s, OTP expiry 5 min
const RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 3 };
const RESEND_COOLDOWN = 60 * 1000;
const OTP_EXPIRY = 5 * 60 * 1000;
```

---

## 9. Security Considerations

- **Authentication/authorization:** Review authN/authZ on public booking endpoints; ensure attendees can only cancel/reschedule their own bookings.
- **Secrets:** SMS provider API keys and database credentials in server-side secrets (`.env`), never client-side.
- **Rate limiting:** OTP requests, login attempts, booking creation, notification sending.
- **Double-booking prevention:** Database unique constraint + index on `(event_type_id, start_time)`; transactional booking creation with conflict checks; tests for concurrent booking attempts.
- **OTP handling:** Hashed storage, short expiry, no OTPs in logs, resend cooldowns, abuse protection.
- **SMS logs:** Log provider responses/failures only; do not store OTPs or sensitive message content.
- **License:** Review MIT license, included dependencies, and third-party integration terms before public launch.

---

## 10. Deployment (Docker Compose)

```yaml
# docker-compose.yml
services:
  db:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: timetable
      POSTGRES_USER: timetable
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    volumes:
      - db_data:/var/lib/postgresql/data
    secrets:
      - db_password

  app:
    build: .
    depends_on:
      - db
    environment:
      DATABASE_URL: postgresql://timetable:${DB_PASSWORD}@db:5432/timetable
      NEXTAUTH_SECRET_FILE: /run/secrets/nextauth_secret
      SMS_PROVIDER: kavenegar
      SMS_API_KEY_FILE: /run/secrets/sms_api_key
    secrets:
      - db_password
      - nextauth_secret
      - sms_api_key
    ports:
      - "3000:3000"

secrets:
  db_password:
    file: ./secrets/db_password.txt
  nextauth_secret:
    file: ./secrets/nextauth_secret.txt
  sms_api_key:
    file: ./secrets/sms_api_key.txt

volumes:
  db_data:
```

- Pin production deployments to tested commits/releases (not auto-deploy every upstream change).
- Maintain a verified PostgreSQL backup/restore procedure.
- Monitor failed jobs, SMS errors, and calendar sync.

---

## 11. Phased Delivery Roadmap

| Phase | Scope | Exit criteria |
|-------|-------|---------------|
| **Phase 1 — MVP** | Fork Cal.diy; Persian RTL UI; Jalali calendar; phone + SMS OTP auth; personal event types; public booking pages; confirmation SMS | A freelancer can create a booking page and receive bookings via Iranian SMS |
| **Phase 2 — Production** | Reminder & cancellation SMS; admin dashboard; backups & monitoring; rate limiting; security review | Public SaaS launch ready; SLA for SMS delivery |
| **Phase 3 — Teams** | Calendar sync (Google/Microsoft); multi-host round-robin; team/org management | Business customers |
| **Phase 4 — Monetization** | Paid bookings; local payment gateways (ZarinPal, IDPay); public API | Revenue |

---

## 12. Maintainability Policy (in-house codebase)

1. Keep SMS integrations behind a small provider interface.
2. Avoid changing core availability/booking algorithms unless necessary.
3. Keep Persian translations in the localization system (no hardcoded strings).
4. Minimize modifications to shared UI components and database models.
5. Pin production to tested commits/releases.
6. Run booking/auth/date-time/SMS/migration tests before every release.
7. Review security advisories and dependency updates each release.

---

## 13. Repository Strategy & Customization Boundaries

This is an independent codebase with **no upstream dependency**. There is no `upstream` remote and no fork to maintain. All code is owned and maintained in-house.

The [calcom/cal.diy](https://github.com/calcom/cal.diy) scheduling-engine concept is noted only as a reference; none of its code is used.

### Customization boundaries

All of the following are built in-house as part of the independent codebase:

| Customization | Boundary | Priority |
|---------------|----------|----------|
| Persian translations | `src/lib/translations/fa.ts` | P0 |
| RTL and layout fixes | Shared UI and styling (`src/app/globals.css`, `src/components/ui`) | P0 |
| Jalali date adapter | `src/lib/jalali/adapter.ts` | P0 |
| SMS OTP authentication | Authentication and server-side OTP module | P0 |
| SMS provider adapters | Isolated notification integration | P0 |
| Booking notifications | Booking lifecycle hooks | P0 |
| Landing page and branding | Website and shared UI | P1 |
| Subscription and payment support | Separate product feature | Later |
| Team scheduling | Evaluate only after MVP | Later |

P0 = required for the initial release; P1 = desirable shortly afterward.

### Directory layout (in-house)

```
time-table.ir/
├── src/
│   ├── app/                     # Next.js App Router (RTL pages)
│   ├── components/ui/           # Shared UI (button, jalali-date-picker, ...)
│   ├── lib/
│   │   ├── jalali/              # Jalali presentation layer
│   │   ├── translations/fa.ts   # Persian translations
│   │   ├── sms/                 # Provider-independent SMS adapter
│   │   └── auth.ts
│   └── trpc/                    # Booking & availability procedures
├── prisma/schema.prisma
├── docker-compose.yml
├── Dockerfile
└── package.json
```

---

## 14. Git Branch Policy

| Branch | Role |
|--------|------|
| `main` | Reviewed, deployable product baseline |
| `feature/*` | Isolated product changes |
| `release/*` | Optional stabilization branches for larger releases |

There is no `upstream` remote and no upstream merge workflow. Use small commits on feature branches, then merge into `main` after review and testing.

Pin production deployments to tested commits/releases.

---

## 15. SMS OTP Authentication & Iranian Providers

Treat authentication and notifications as two related but distinct capabilities. An OTP is a security credential; a booking reminder is a business notification. They must not share the same retry policy, retention rules, or rate limits.

### SMS provider interface (TypeScript)

```typescript
export interface SmsProvider {
  sendOtp(input: {
    phoneNumber: string;
    code: string;
  }): Promise<{ providerMessageId?: string }>;

  sendMessage(input: {
    phoneNumber: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerMessageId?: string }>;
}
```

Adapt signatures to Cal.diy's existing conventions. Provider-specific code handles API authentication, request serialization, provider response formats, delivery errors, and template requirements. The application must not depend directly on a particular provider's SDK.

Potential integrations: Kavenegar, SMS.ir, and other Iranian gateways selected after reviewing their current API, contractual requirements, and delivery behavior. Start with **one** provider; add a second only after the abstraction is tested and there is a real operational reason for failover or provider choice.

### OTP flow

1. User enters mobile number → normalize and enforce request limits.
2. Generate OTP and store a short-lived challenge.
3. Send OTP through the SMS adapter.
4. Verify code → consume challenge → create secure session.

### Security requirements

- Normalize Iranian mobile numbers into one canonical representation (E.164 where appropriate for the provider).
- Store a keyed hash of the OTP rather than plaintext.
- Short expiry window, limited attempts, resend cooldowns, per-number and per-IP throttling.
- Invalidate challenges after successful verification.
- Prevent replay and concurrent verification of the same code (atomic verify-and-consume at the database/transaction level).
- Return generic responses that do not reveal whether an account exists.
- Protect against SMS pumping, automated abuse, and excessive provider costs.
- Keep API credentials in server-side secret management.
- Redact OTP values, authorization headers, and sensitive message content from logs.

**Do not** implement SMS failover as an automatic retry of every failed OTP through multiple providers — some failures are ambiguous (a provider may have accepted a message even when your request timed out). Blind retries cause duplicate messages and unexpected costs. Use idempotency where supported, track provider message IDs, and distinguish definite rejection from an uncertain delivery outcome.

### Challenge record (illustrative)

| Field | Purpose |
|-------|---------|
| `id` | Unique challenge identifier |
| `phone_hash` | Rate-limit and lookup support without exposing the number in challenge records |
| `code_hash` | Verifiable representation of the OTP |
| `expires_at` | Challenge expiry |
| `attempt_count` | Failed-verification tracking |
| `consumed_at` | One-time-use enforcement |
| `created_at` | Auditing and retention |

`phone_hash` serves rate-limiting/lookup only; it is not a replacement for the user's canonical phone number.

---

## 16. PostgreSQL, Migrations & Data Integrity

PostgreSQL remains the system of record. Avoid introducing a second database for user profiles or bookings.

### Data-model principles

1. Preserve upstream schema compatibility. Extend existing user and booking entities where practical instead of creating competing tables.
2. Use additive migrations: new nullable columns, tables, and indexes first; deploy application changes before removing obsolete fields.
3. Keep phone numbers normalized. For a public scheduling SaaS, one verified account per phone number is a reasonable default (subject to account recovery and shared-number requirements).
4. Protect booking consistency: a booking operation must revalidate availability at commit time; do not rely solely on what the public page displayed.
5. Index actual query paths; start with existing upstream indexes and use query plans/production metrics before adding more.
6. Define distinct retention rules for OTP challenges, delivery logs, canceled bookings, and user account data.

### Preventing double bookings

The most dangerous scheduling bug is allowing two people to reserve the same slot. Use Cal.diy's existing concurrency protections and validate them with integration tests. Depending on the booking model, this may involve database transactions, locks, or PostgreSQL exclusion constraints for overlapping time ranges.

Do not add a custom exclusion constraint blindly: the existing schema may support group bookings, event-specific capacity, or other valid overlaps. First document the precise business invariant for each event type.

### Backup & recovery (production)

- Automate PostgreSQL backups; enable point-in-time recovery if recovery objectives require it.
- Encrypt backups and restrict access.
- Test restores to a separate environment; back up configuration and encryption secrets securely.
- Define explicit RPO and RTO. A successful backup job is not proof the service can be recovered — a scheduled restore test is essential.

---

## 17. CI/CD

Use GitHub Actions (or equivalent) to run checks for every proposed change.

### CI pipeline

1. **Pull request** — review custom changes.
2. **Static checks** — lint, type checks, formatting, dependency checks.
3. **Automated tests** — unit, OTP security, booking and calendar integration.
4. **Build** — compile and produce an immutable container image.
5. **Staging deployment** — run migrations and end-to-end smoke tests.
6. **Production release** — approve, deploy, verify health, retain rollback path.

### Required automated test groups

| Test group | What it protects |
|------------|------------------|
| Unit tests | Date conversions, phone normalization, OTP expiry |
| Integration tests | PostgreSQL transactions, SMS adapters, booking lifecycle |
| End-to-end tests | Sign-up, verify phone, publish availability, complete booking |
| Regression tests | Existing booking engine and calendar behavior after changes |
| Security checks | Dependency vulnerabilities, leaked secrets, authorization failures |
| Migration tests | Upgrade from previous production schema; verify rollback strategy |

For database migrations, do not assume reversing a migration is safe after new data has been written. Prefer forward-compatible changes and restore-based recovery where a destructive change cannot be reversed reliably.

### Upstream update workflow (run on a schedule; never auto-deploy)

1. Review changed files, release notes, security advisories, and dependency updates.
2. Merge the update into an integration branch.
3. Resolve conflicts in the smallest possible set of custom modules.
4. Run the full regression suite.
5. Deploy to staging and exercise real booking scenarios.
6. Promote the tested artifact to production.
7. Keep the previous known-good image and a tested database recovery plan.

Pin dependencies and container images to immutable versions/digests. Avoid `latest` in production.

---

## 18. Production Readiness & Operations

### Launch-readiness checklist (0/16)

**Security**
- [ ] Non-default secrets; secure cookie/session configuration
- [ ] HTTPS, request validation, CSRF protections, secure headers
- [ ] Rate-limit OTP, authentication, and public booking endpoints
- [ ] Restrict administrative access; review authorization boundaries

**Reliability**
- [ ] Automated PostgreSQL backups with a successful restore drill
- [ ] Booking concurrency and duplicate-request tests
- [ ] Durable reminder jobs, bounded retries, duplicate prevention
- [ ] Health checks, error tracking, database connection monitoring

**Privacy & operations**
- [ ] Document personal-data collection, retention, deletion, export
- [ ] Protect phone numbers, booking details, SMS provider credentials
- [ ] Publish Persian terms of service and privacy information
- [ ] Incident response, provider outage procedures, support ownership

**Release management**
- [ ] Reproducible build and versioned container image
- [ ] Staging environment with production-like configuration
- [ ] Migration and rollback/recovery runbook
- [ ] Reviewed change and vulnerability response process

For an Iranian audience, also verify SMS gateway reachability, domain and TLS renewal, outbound connectivity to calendar providers, and payment/email providers if added later. Assess jurisdiction, hosting location, personal-data obligations, and contractual requirements before launch — do not assume the open-source license covers them.

### Observability metrics (track from the beginning)

- OTP requests, verification success rate, provider rejection rate.
- Booking attempts, successful bookings, conflicts, cancellations.
- Reminder queue depth, retry count, delivery latency.
- Application error rate, API latency, PostgreSQL connection saturation, query latency.
- Backup completion and restore-test results.

Avoid logging OTP codes or full booking payloads. Use correlation IDs and sanitized structured logs.

---

## 19. Implementation Roadmap (8–12 Weeks)

Planning estimate for a small, experienced team, building the scheduling engine in-house (no upstream fork to adapt). Not a delivery guarantee; calendar localization and authentication can materially change scope.

| Phase | Duration | Deliverable |
|-------|----------|-------------|
| 0. Technical validation | 1 week | Working baseline, architecture audit, go/no-go decision |
| 1. Localization | 1–2 weeks | Persian UI, RTL, Jalali date adapter |
| 2. Authentication | 1–2 weeks | Phone OTP, sessions, abuse controls |
| 3. Booking notifications | 1 week | SMS adapter, confirmations, reminders |
| 4. SaaS experience | 1–2 weeks | Registration, profiles, public booking pages, onboarding |
| 5. Production hardening | 2–3 weeks | Security, concurrency, backups, monitoring, CI/CD |

### Phase 0 — the most important deliverable

Before committing to the full roadmap, build a thin **vertical prototype** demonstrating four flows:

1. A new user authenticates using an Iranian mobile number and SMS OTP.
2. The user configures availability using Jalali dates.
3. Another user books an available slot through a public page.
4. Both parties receive the correct notification, and concurrent booking attempts cannot create invalid reservations.

If those four flows work without invasive changes, the independent codebase is a promising foundation.

### Key risks & mitigations

| Risk | Mitigation |
|------|------------|
| Custom scheduling logic has bugs | Regression tests, concurrency tests, booking conflict tests |
| Existing authentication assumes email/password | Audit the user/session model before selecting the OTP implementation |
| Jalali dates cause incorrect bookings | Centralized conversion layer and time-zone regression tests |
| SMS provider outage | Durable queue, bounded retries, operational alerting |
| Double booking | Transactional booking validation and concurrency tests |
| No production-supported upstream | Own security review, release process, backups, and maintenance budget |
| SaaS features exceed the available codebase | Validate account isolation, billing needs, quotas, team features before expanding scope |

### Final technical decisions (proposed baseline)

- **Application:** Independent Next.js scheduling engine (no upstream fork; in-house monorepo).
- **Architecture:** Modular monolith.
- **Frontend:** Persian-first RTL, Jalali date presentation, responsive design.
- **Authentication:** SMS OTP, in-house session infrastructure.
- **Messaging:** Provider-independent adapter, initially one Iranian gateway.
- **Database:** PostgreSQL, additive migrations, tested booking consistency.
- **Jobs:** Durable asynchronous notifications with retry and deduplication (PostgreSQL-backed initially).
- **Deployment:** Docker images, CI/CD, staging, monitored production releases.
- **Maintenance:** Dependency/security review, automated regression tests (no upstream merges).

**Before implementation begins:** decide explicitly whether you are prepared to own the full maintenance burden of an independent scheduling service (security, release process, backups). If yes, proceed with Phase 0 and assign clear ownership. If not, evaluate a commercially supported option before building custom features.

**First engineering task:** a focused audit of the in-house authentication flow, localization framework, booking transaction logic, and database schema.
