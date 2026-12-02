# ADR 0011: Rotating JWT Refresh Tokens & Shared Typed API Client SDK

- **Status:** Accepted
- **Date:** 2026-12-02
- **Owners:** Engineering / Platform Security

## Context
Web sessions in `time-table.ir` rely on `HttpOnly` `SameSite=Lax` cookies (`tt_session`), whereas React Native mobile clients (scheduled for Phase P5), omnichannel bots, and external TypeScript integrations require stateless `Authorization: Bearer` authentication without storing long-lived credentials in insecure browser storage or repeating manual `fetch` wrappers across clients.

## Decision
1. **Short-Lived Access JWT + Opaque Rotating Refresh Tokens:**
   - `POST /api/auth/verify-otp` continues issuing the `HttpOnly` `tt_session` cookie for Web clients and, when requested by mobile/SDK clients (`clientType: 'MOBILE'`, `issueTokens: true`, or `x-client-type: mobile`), returns a 15-minute `accessToken` JWT plus a 30-day opaque refresh token (`tt_rt_<base64url>`).
   - Refresh tokens are persisted in `RefreshToken` (PostgreSQL via Prisma or `globalThis.__ttRefreshTokensByHash` fallback) strictly as keyed HMAC-SHA256 digests (`getAuthSecret()`), never in plaintext.
2. **Atomic Single-Use Rotation & Reuse Detection (`/api/v1/auth/refresh`):**
   - `POST /api/v1/auth/refresh` validates the payload with Zod, executes an atomic single-use revocation (`updateMany` where `revokedAt IS NULL`) inside `prisma.$transaction`, and issues a fresh access + refresh token pair.
   - Presenting any already-rotated or revoked refresh token triggers **reuse detection**: all active refresh tokens belonging to that `userId` are immediately revoked and the endpoint returns `401` (`REFRESH_TOKEN_REUSE_DETECTED`).
   - `DELETE /api/v1/auth/refresh` and `POST /api/v1/auth/logout` revoke individual refresh tokens or all active sessions (`revokeAll: true`).
3. **Shared Typed SDK (`packages/api-client`):**
   - Created `@time-table/api-client` exposing `TimeTableApiClient`, strict TypeScript DTOs matching all REST endpoints, `TimeTableApiError`, and `SingleFlightTokenManager`.
   - `SingleFlightTokenManager` deduplicates concurrent `401` refresh triggers under a shared Promise lock so parallel mobile requests never race and trigger server-side reuse detection.
4. **Roadmap Adjustment:**
   - Moved the React Native Android & iOS mobile app (`apps/mobile`) to **Phase P5 (`P5-1`)**, completing `P3-4` (Backend Refresh Auth + Shared Typed SDK) as the final Phase P3 deliverable.

## Consequences
- **Positive:** Mobile and API consumers get strong cryptographic token rotation, instant compromise containment on token replay, and a single source of truth for request/response types.
- **Negative / Mitigations:** Parallel `401` responses from an expired 15-minute access token could fail under single-use rotation if clients do not serialize refreshes; `SingleFlightTokenManager` mitigates this at the SDK layer.
- **Affected Modules:** `src/lib/auth/session.ts`, `src/lib/auth/refresh-tokens.ts`, `src/app/api/auth/verify-otp/route.ts`, `src/app/api/v1/auth/refresh/route.ts`, `src/app/api/v1/auth/logout/route.ts`, `src/middleware.ts`, `packages/api-client/*`, `Task-List.md`.
