# Architecture Decision Records (ADRs) — وقت من (Vaght.Me)

This directory documents significant architectural, security, data-modeling, and platform decisions made for **وقت من (`Vaght.Me`)**.

## Index

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](./0001-modular-monolith-and-shared-api.md) | Modular Monolith Core with Versioned REST API for Web, Mobile & Bots | Accepted | 2026-12-01 |
| [0002](./0002-gregorian-utc-storage-jalali-presentation.md) | Gregorian UTC Storage with Jalali Presentation Layer (`Asia/Tehran`) | Accepted | 2026-12-01 |
| [0003](./0003-multi-tenant-rbac-and-dual-auth.md) | Multi-Tenant RBAC & Dual Authentication (HttpOnly Web Cookie + Mobile Bearer JWT) | Accepted | 2026-12-01 |
| [0004](./0004-integer-toman-1pct-ledger-and-outbox.md) | Integer Toman Currency, Immutable 1% Fee Ledger & Transactional Outbox | Accepted | 2026-12-01 |
| [0005](./0005-additive-multi-tenant-prisma-schema.md) | Additive Multi-Tenant Evolution of Prisma Schema | Accepted | 2026-12-01 |
| [0006](./0006-multi-tenant-scheduling-approvals-and-uploads.md) | Multi-Tenant Scheduling, Custom Intake Validation, Approval Queues & Header Uploads | Accepted | 2026-12-01 |
| [0007](./0007-p2-payments-idempotency-memberships-and-referrals.md) | Phase P2 Payments Idempotency, 1% Fee Ledger, Gym Memberships, Coupons & Referrals | Accepted | 2026-12-01 |
| [0008](./0008-p3-private-notes-and-client-dossiers.md) | Private Consultant Notes, Client Dossiers & Author-Only Isolation | Accepted | 2026-12-01 |
| [0009](./0009-p3-in-app-chat-and-unified-inbox.md) | In-App Chat, Unified Inbox & Server-Sent Event Delivery | Accepted | 2026-12-01 |
| [0010](./0010-p3-multi-channel-notification-router.md) | Multi-Channel Notification Router & Transactional Outbox | Accepted | 2026-12-02 |
| [0011](./0011-mobile-refresh-tokens-and-api-sdk.md) | Rotating JWT Refresh Tokens & Shared Typed API Client SDK | Accepted | 2026-12-02 |
| [0012](./0012-sqlite-test-db-pg18-prod-audit-logs-and-monthly-reports.md) | Dual Database (SQLite Test / PostgreSQL 18 Prod), Business Audit Log & Monthly Reports | Accepted | 2026-12-02 |
| [0013](./0013-per-business-platform-fee-overrides.md) | Per-Business Platform Fee Overrides & Discount Accounting | Accepted | 2026-12-03 |
| [0014](./0014-centralized-rbac-operator-role-and-invitations.md) | Centralized RBAC Capability Matrix, `OPERATOR` Role & Verified Invitations | Accepted | 2026-12-31 |
| [0015](./0015-branch-audit-resource-locks-and-bot-state.md) | Branch-Scoped Audit Logs, Resource-Level Booking Locks & Persistent Bot State | Accepted | 2026-12-31 |
| [0016](./0016-vertical-workflows-and-demo-seed.md) | Vertical Workflows, Holiday Overrides & Preview Demo Seed | Accepted | 2027-01-01 |
| [0017](./0017-vaght-me-rebrand-3pct-5pct-fees-lists-and-tracking.md) | Vaght.Me Rebrand, 3% / 5% Tiered Fees, Customer Business Lists & Activity Tracking | Accepted | 2027-01-01 |

---

## ADR Template (`NNNN-kebab-case-title.md`)

```markdown
# ADR NNNN: Short Title

- **Status:** Proposed | Accepted | Superseded by ADR-XXXX
- **Date:** YYYY-MM-DD
- **Owners:** Engineering / Product

## Context
What problem, constraint, or requirement forced this decision?

## Decision
What did we choose to do?

## Consequences
- Positive trade-offs
- Negative trade-offs / mitigations
- Affected modules & invariants
```
