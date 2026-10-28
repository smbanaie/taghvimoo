# time-table.ir — Persian Scheduling Platform

A Cal.com-like scheduling and appointment-booking platform built for Persian users, with a Jalali calendar, right-to-left (RTL) interface, Iranian SMS phone verification, and shareable public booking pages.

> **Reference:** The scheduling-engine concept was inspired by [calcom/cal.diy](https://github.com/calcom/cal.diy). This project does **not** depend on or fork cal.diy; it is an independent codebase. The original is noted here only as a point of reference.


---

## The Problem

Iranian freelancers, consultants, doctors, and small businesses need a simple, professional way to let clients book appointments online. Existing options are either:

- **Cal.com / Calendly** — excellent engines, but English-first, no Jalali calendar, no Iranian SMS providers, no `+.98` phone-number handling, and data residency concerns for Iranian users.
- **Local tools** — fragmented, often lack calendar sync, availability rules, or modern booking flows.

There is no simple, professional, Persian-native scheduling platform that combines Jalali dates, RTL design, Iranian SMS gateways, and a Cal.com-style booking experience.

---

## The Gaps This Resolves

| Gap | Limitation in generic tools | How time-table.ir resolves it |
|-----|----------------------------|-------------------------------|
| Calendar | Gregorian-only date pickers | Jalali calendar for display & input; Gregorian/ISO stored internally |
| Language/layout | Left-to-right, English UI | Persian-first RTL interface, Persian labels, Iranian defaults |
| Phone auth | Email-centric, no `+.98` OTP | Mobile-number + Iranian SMS OTP registration & verification |
| Notifications | Twilio/email only | Iranian SMS adapter (Kavenegar, SMS.ir, FarazSMS, Ghasedak) |
| Time zones | Limited IANA support | Explicit `Asia/Tehran` and IANA zone support |
| Booking pages | English, multi-step clutter | Mobile-first Persian booking pages, minimal steps |

---

## Features

### Core (MVP)
- Persian, RTL interface with Jalali calendar display and input
- User registration via mobile number + SMS OTP (`+.98`)
- Personal availability rules and event types
- Public booking pages with shareable links
- Booking confirmation, cancellation, and rescheduling
- Iranian SMS notifications (confirmation, reminders, cancellation)
- PostgreSQL database, backups, and basic admin dashboard

### Planned (post-MVP)
- Google / Microsoft calendar synchronization
- Multiple hosts and round-robin scheduling
- Team and organization management
- Paid bookings with local payment gateways (ZarinPal, IDPay, etc.)
- Advanced automation, analytics, and public API

---

## Tech Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Core engine | Independent Next.js scheduling engine | No upstream dependency; availability and booking logic built in-house for the Persian market |
| Frontend | Next.js, React | In-house RTL-friendly UI |
| API layer | tRPC | Type-safe endpoints |
| ORM / DB | Prisma + PostgreSQL | In-house data model |
| Styling | Tailwind CSS | Rapid RTL-friendly UI development |
| i18n | next-i18next / react-intl | Persian translations, not hardcoded strings |
| Jalali dates | `jalaali-js` / `persian-date` | Presentation/input layer only; engine stays Gregorian |
| SMS | iran-sms adapter (Kavenegar, SMS.ir, FarazSms, Ghasedak) | Provider-independent interface for Iranian gateways |
| Testing | Playwright Test (E2E) | Landing page, auth, booking, Jalali date picker |
| Auth | NextAuth + SMS OTP | Phone-first authentication |
| Deployment | Docker Compose | Controlled, repeatable deployments and rollbacks |

---

## Implementation Plan (summary)

| Phase | Duration | Deliverable |
|-------|----------|-------------|
| **Phase 0 — Technical validation** | 1 week | Working baseline, architecture audit, go/no-go decision — four-flow prototype (phone OTP sign-up, Jalali availability, public booking, concurrent-booking safety) |
| **Phase 1 — Localization** | 1–2 weeks | Persian UI, RTL layout, Jalali date adapter (presentation layer only) |
| **Phase 2 — Authentication** | 1–2 weeks | Phone-number + SMS OTP, sessions, rate limiting and abuse controls |
| **Phase 3 — Booking notifications** | 1 week | Provider-independent SMS adapter, confirmations, reminders, cancellations |
| **Phase 4 — SaaS experience** | 1–2 weeks | Registration, profiles, public booking pages, onboarding |
| **Phase 5 — Production hardening** | 2–3 weeks | Security review, concurrency/double-booking tests, backups, monitoring, CI/CD |

**Total estimated MVP:** 8–12 weeks for a small, experienced team (planning estimate, not a delivery guarantee).

### Key architectural decisions (assumed for v1 — can be adjusted)
1. **Usage:** Public SaaS — anyone registers and creates booking pages.
2. **Calendar:** Jalali dates throughout the Persian interface.
3. **Sign-in:** Mobile number + SMS OTP.
4. **Booking-page creators:** Individuals and freelancers (businesses/teams later).
5. **Architecture:** Modular monolith — Next.js + in-house scheduling engine + PostgreSQL; no upstream dependency and no Redis or separate notification microservice initially (PostgreSQL-backed job queue / outbox is sufficient).
6. **Database:** PostgreSQL system of record; additive migrations; booking revalidates availability at commit time.
7. **SMS:** Start with one Iranian provider behind a provider-independent interface; add failover only after the abstraction is tested.


See `architecture.md` for the full technical architecture, database schema, API endpoints, security, and deployment.

---

## Getting Started

> Placeholder — to be filled after Phase 1 scaffolding.
>
> 1. Clone this repo: `git clone git@github.com:data-eng-agents/time-table.git`
> 2. Copy `.env.example` → `.env`, fill PostgreSQL + SMS provider credentials.
> 3. `docker compose up -d` to start Postgres + app.
> 4. Run Prisma migrations: `npx prisma migrate dev`.

---

## Project Structure

```
time-table.ir/
├── README.md                    # This file — idea blueprint & plan summary
├── architecture.md              # Full technical architecture
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── package.json
├── prisma/
│   └── schema.prisma
├── src/
│   ├── app/                     # Next.js App Router (RTL pages)
│   ├── components/              # Shared UI (Persian translations, not hardcoded)
│   ├── lib/
│   │   ├── sms/                 # Provider-independent SMS adapter
│   │   ├── jalali/              # Jalali presentation layer
│   │   └── auth.ts
│   └── trpc/                    # Booking & availability procedures
├── tests/
└── temp/                        # scratch files only (never committed)
```

---

## Persian Frontend References (CSS / Fonts / Styles)

These repositories were reviewed for Phase 1 RTL, font, and calendar styling:

| Repository | Stack | Use for |
|------------|-------|---------|
| [MiladJoodi/FarsiUI](https://github.com/MiladJoodi/FarsiUI) | React + Tailwind | Persian-first UI component library, RTL, Farsi text handling, numbers/dates/forms |
| [MiladJoodi/Tripix-RTL](https://github.com/MiladJoodi/Tripix-RTL) | Next.js 16, React 19, Tailwind v4, Jalali | Persian booking platform reference, RTL layout |
| [SepehrQorbani/react-persian-calendar](https://github.com/SepehrQorbani/react-persian-calendar) | React + Tailwind, Intl API | Persian calendar without third-party date libs |
| [MehhdiMarzban/shadcn-persian-calendar](https://github.com/MehhdiMarzban/shadcn-persian-calendar) | React + shadcn + Tailwind | Persian (Jalali) date picker component |
| [TabassomArgi/change-to-vazirmatn-and-rtl](https://github.com/TabassomArgi/change-to-vazirmatn-and-rtl) | Vazirmatn + RTL | Vazirmatn font + RTL text direction |
| [farsi-ui/ui](https://github.com/farsi-ui/ui) | React + Tailwind | Farsi component library design system |

**Font:** Vazirmatn (formerly Vazir) — Persian/Arabic typeface, used with Latin fallback.

---

## Upstream dependency

This project has **no upstream dependency**. It is an independent codebase inspired by the scheduling-engine concept of [calcom/cal.diy](https://github.com/calcom/cal.diy), noted here only as a reference. There is no `upstream` remote to merge from, and no fork to maintain.

