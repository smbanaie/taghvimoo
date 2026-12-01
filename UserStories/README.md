# User Stories & End-to-End Journeys — time-table.ir

This folder contains complete, test-ready user journeys across **all 4 primary roles** plus **omnichannel clients (React Native Mobile, Telegram, Instagram)**. Each story includes preconditions, step-by-step flows, Given/When/Then acceptance criteria, and automated test hooks for Playwright, API integration, and mobile E2E testing.

---

## Persona & File Index

| File | Actor / Channel | Journey Coverage |
|---|---|---|
| [`01-super-admin.md`](./01-super-admin.md) | **Super Admin** (`ادمین اصلی پلتفرم`) | Category & preset header management, business moderation, 1% platform fee ledger, cash fee monitoring, payouts, gateway/SMS health |
| [`02-business-admin.md`](./02-business-admin.md) | **Business / Multi-Branch Admin** (`ادمین کسب‌وکار`) | Onboarding + unique slug, custom/preset header, public vs. private visibility, multi-business & multi-branch management, staff onboarding & reporting, custom intake form builder, gym plans, booking approval queue, coupons, financial ledger |
| [`03-staff-specialist.md`](./03-staff-specialist.md) | **Staff / Specialist / Consultant** (`مشاور / پزشک / آرایشگر / مربی`) | Personal calendar & timeline, managing personal availability & busy overrides, approving/rescheduling bookings, **private session/client notes**, client dossiers, in-app chat inbox, notification channel preferences |
| [`04-end-customer.md`](./04-end-customer.md) | **End Customer** (`کاربر نهایی / مشتری`) | Landing marketplace search (location + category + newest), multi-staff salon/clinic booking, custom intake form (e.g., data infra consulting), gym monthly vs. per-session pass, online vs. cash payment + coupon code, pending approval, reschedule request, cancellation, chat, referrals |
| [`05-omnichannel-bots-and-mobile.md`](./05-omnichannel-bots-and-mobile.md) | **Mobile & Bot Channels** (`اپ موبایل، تلگرام، اینستاگرام، نوتیف چنل`) | React Native (Android & iOS) Customer & Provider journeys, Telegram Bot & Mini App booking + inline host approval, Instagram DM booking, FCM/APNs push & multi-channel routing |

---

## Test Automation Mapping Convention

Every story is tagged with:
- **Story ID:** e.g., `US-BA-01` (Business Admin), `US-EC-04` (End Customer)
- **Priority:** `P0` | `P1` | `P2` | `P3` | `P4`
- **Target Test Suites:**
  - `tests/e2e/` — Playwright Web E2E
  - `tests/integration/` — API & PostgreSQL concurrency/ledger tests
  - `apps/mobile/e2e/` — Maestro / Detox mobile flows
