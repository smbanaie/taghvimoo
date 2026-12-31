# ADR 0014: Centralized RBAC Capability Matrix, `OPERATOR` Role & Verified Invitations

- **Status:** Accepted
- **Date:** 2026-12-31
- **Owners:** Engineering / Product

## Context
Baseline multi-tenant authorization relied on scattered role arrays across repositories and routes. Three gaps emerged as teams scaled:
1. Branch managers could mutate higher-privilege roles (`ADMIN`, `OWNER`) and nothing locked the last active owner against demotion or deactivation.
2. Receptionists and front-desk operators had no dedicated role distinct from bookable specialists (`STAFF`) or branch leaders (`BRANCH_MANAGER`), leading to over-permissioning (e.g., branch managers accessing wallet ledgers/coupons, staff reading governance audit logs).
3. Adding team members created unverified user records (or synthetic placeholder phones) immediately with active status instead of a verified invitation/acceptance flow.

## Decision
1. **Single Capability Engine (`src/lib/auth/capabilities.ts`):** Define one declarative matrix mapping `OWNER | ADMIN | BRANCH_MANAGER | OPERATOR | STAFF` to named capabilities, role ranks, grant ceilings, branch-scope predicates, dashboard route guards, and audit-log visibility filters.
2. **First-Class `OPERATOR` Role:** Extend `BusinessMemberRole` with `OPERATOR` for front-desk scheduling, approvals, inbox replies, and shared team notes — strictly excluding financial ledgers, payouts, fee waivers, service pricing, `AUTHOR_ONLY` consultant notes, role changes, and governance audit logs.
3. **Hardened Multi-Admin Governance:** Enforce rank ceilings, peer-admin protection (`ADMIN` cannot edit/demote another `ADMIN` or `OWNER`), and transactional last-owner protection. Add a dedicated atomic ownership-transfer endpoint (`OWNER` → active `ADMIN`) keeping `Business.ownerId` synchronized with `BusinessMember` rows.
4. **Verified `BusinessInvitation` Lifecycle:** Replace silent unverified user provisioning on invite with a hashed-token invitation table (`PENDING | ACCEPTED | DECLINED | REVOKED | EXPIRED`), phone-match verification on acceptance, resend rotation, and revocation.
5. **Strict Server-Side Branch Scoping & SSE Revocation:** Automatically scope bookings, approvals, chat threads, reports, and SSE streams to `member.branchId` for branch-assigned non-admin roles. Emit `revoked` and close SSE streams when membership is deactivated or downgraded.

## Consequences
- Positive: Zero privilege-escalation paths, clear separation of front-desk operators vs. admins vs. specialists, auditable role/ownership transitions via `CentralEventDispatcher`, and full dual-DB parity.
- Negative / Mitigation: Existing deployments must apply the migration backfilling explicit `OWNER` rows in `BusinessMember`. `AUTHOR_ONLY` notes remain strictly isolated to `authorMemberId` even from owners and admins.
- Affected modules & invariants: `prisma/schema.prisma`, `prisma/schema.test.prisma`, `src/lib/auth/capabilities.ts`, `src/lib/tenants/*`, `src/lib/finance/repository.ts`, `src/lib/audit/repository.ts`, `src/lib/notes/repository.ts`, `src/lib/chat/repository.ts`, `src/lib/reports/monthly.ts`, booking APIs, SSE event stream, and dashboard workspace UI.
