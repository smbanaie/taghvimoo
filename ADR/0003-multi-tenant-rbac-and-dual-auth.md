# ADR 0003: Multi-Tenant RBAC & Dual Authentication (Web HttpOnly Cookie + Mobile Bearer JWT)

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Security & Platform Engineering

## Context
In the baseline prototype, `session.ts` set `httpOnly: true` in production while `dashboard/layout.tsx` checked auth by reading `document.cookie` on the client—locking out all production web users. Additionally, upcoming React Native mobile apps cannot rely on browser cookies, and multi-tenant businesses/branches/staff require strict server-side authorization.

## Decision
- **Web Authentication:** Use `HttpOnly` JWT session cookies (`tt_session`) verified exclusively on the server (`getSession()` and `GET /api/v1/auth/me`). Never read session secrets or parse auth cookies in client components.
- **Mobile Authentication:** Issue short-lived Access JWTs (`Authorization: Bearer <token>`) + rotating `RefreshToken` records stored hashed in PostgreSQL.
- **CSRF Strategy:** Enforce Origin/Host matching (or `X-CSRF-Token`) on cookie-authenticated mutations (`POST/PUT/PATCH/DELETE`), while exempting `Authorization: Bearer` mobile requests and public unauthenticated endpoints.
- **Multi-Tenant RBAC:** Scope every tenant query/mutation by `businessId` + verified `BusinessMember` role (`OWNER`, `ADMIN`, `BRANCH_MANAGER`, `STAFF`), plus `SUPER_ADMIN` platform role and strict `AUTHOR_ONLY` isolation on `ClientNote`.

## Consequences
- **Positive:** Eliminates production lockout bug, protects web sessions from XSS token theft, supports stateless React Native clients, and enforces tenant isolation.
- **Negative:** Client layouts must asynchronously hydrate user/workspace context via `/api/v1/auth/me` or Server Components.
