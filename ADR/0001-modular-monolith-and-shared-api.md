# ADR 0001: Modular Monolith Core with Versioned REST API for Web, Mobile & Bots

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Architecture & Backend Engineering

## Context
**time-table.ir** must serve four client surfaces simultaneously:
1. Next.js Web App (SSR Marketplace, Booking pages, Admin/Business/Staff dashboards)
2. React Native Mobile Apps (Android & iOS)
3. Telegram Bot & Telegram Mini App
4. Instagram DM Webhook Bot

Splitting into multiple microservices early would introduce operational overhead, distributed transaction headaches for double-booking prevention, and slower iteration for a small team.

## Decision
- Keep a **Modular Monolith** inside Next.js + Node.js (`src/lib/*` domain modules backed by a single PostgreSQL database via Prisma) paired with an asynchronous worker for outbox jobs.
- Expose all shared capabilities under versioned REST JSON endpoints (`/api/v1/*`) validated with `Zod`, enabling Web, React Native, and Bots to share one authoritative business-logic and concurrency layer.
- Keep in-memory store fallbacks behind repository interfaces only for zero-config local preview when `DATABASE_URL` is absent.

## Consequences
- **Positive:** Single ACID transaction boundary for slot locking, coupon validation, 1% ledger entries, and notification outbox writes; fast feature delivery; zero network hops between domain modules.
- **Negative:** API route handlers and background workers must remain stateless so horizontal scaling behind a load balancer works once Redis replaces in-memory rate limiting.
