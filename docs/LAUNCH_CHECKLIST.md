# Production Launch Readiness Checklist — time-table.ir

## Objective

Ensure the Persian scheduling SaaS is secure, reliable, and operationally ready for public launch.

---

## Security (P0 — Must pass before launch)

### Authentication & sessions

- [ ] `NEXTAUTH_SECRET` is set to a strong, unique value (not the dev default)
- [ ] Session cookies are `HttpOnly`, `Secure` (in production), `SameSite=Lax`
- [ ] JWT tokens have a finite expiry (7 days)
- [ ] OTP codes are stored hashed (SHA-256), never plaintext
- [ ] OTP challenges expire after 5 minutes
- [ ] OTP challenges are invalidated after successful verification
- [ ] OTP challenges enforce one-time-use (atomic verify-and-consume)
- [ ] Failed OTP attempts delete the challenge (prevents brute force)
- [ ] Authentication responses do not reveal whether a phone number exists (generic error messages)

### Rate limiting & abuse protection

- [ ] OTP requests rate-limited: max 10 per IP per 10 minutes
- [ ] OTP resend cooldown: 60 seconds per phone number
- [ ] API requests rate-limited: max 100 per IP per minute
- [ ] Per-phone and per-IP throttling for OTP and booking endpoints
- [ ] SMS pumping protection (rate limits prevent provider cost abuse)

### Input validation

- [ ] Iranian mobile numbers normalized to canonical `+98 9XXXXXXXXX` format
- [ ] Phone number format validated before OTP generation
- [ ] All user inputs validated on server-side (not just client-side)
- [ ] Booking start/end times validated (end > start)
- [ ] Event type duration validated (positive integer)

### Headers & transport

- [ ] HTTPS enforced in production (HSTS header)
- [ ] `X-Content-Type-Options: nosniff`
- [ ] `X-Frame-Options: DENY`
- [ ] `Content-Security-Policy` configured
- [ ] CSRF tokens required for state-changing API endpoints

### Secrets management

- [ ] `DATABASE_URL`, `NEXTAUTH_SECRET`, SMS API keys stored in server-side secrets only
- [ ] No secrets committed to git (`.env` is gitignored)
- [ ] `.env.example` contains placeholder values, not real credentials
- [ ] Production secrets injected via CI/CD secrets or platform environment variables

---

## Reliability (P0 — Must pass before launch)

### Double-booking prevention

- [ ] Booking availability revalidated at commit time (not just on page display)
- [ ] Database index on `(event_type_id, start_time, end_time)` for conflict detection
- [ ] Concurrency test passes: two simultaneous booking attempts for same slot → one success, one conflict error
- [ ] Rapid duplicate booking attempts handled gracefully (idempotent)

### Database

- [ ] PostgreSQL is the system of record (no second database)
- [ ] Prisma migrations are additive-compatible
- [ ] Automated PostgreSQL backups scheduled (hourly)
- [ ] Backup restoration drill completed successfully
- [ ] RPO and RTO defined and documented (see `docs/DB_MIGRATION_RUNBOOK.md`)
- [ ] Backup encryption and access restrictions configured

### SMS reliability

- [ ] SMS sending is asynchronous (provider outage never blocks booking)
- [ ] SMS delivery failures logged but don't fail the booking
- [ ] SMS provider API keys stored server-side only
- [ ] Failover to secondary provider documented (if applicable)

### Monitoring & observability

- [ ] Application health check endpoint available
- [ ] Error tracking configured (e.g., Sentry)
- [ ] Key metrics tracked:
  - OTP requests, verification success rate, provider rejection rate
  - Booking attempts, successful bookings, conflicts, cancellations
  - SMS delivery success/failure rate
  - API error rate and latency
  - Database connection saturation
- [ ] Failed jobs and SMS errors alert on-call

---

## Operations (P0 — Must pass before launch)

### Deployment

- [ ] Docker image builds successfully (`docker build`)
- [ ] `docker-compose.yml` works for local parity
- [ ] CI/CD pipeline runs lint, type check, E2E tests, build, and deploy
- [ ] Staging environment with production-like configuration
- [ ] Rollback path documented and tested (previous image + database backup)
- [ ] Deployment is reproducible (pinned dependencies, immutable image tags)

### Migrations

- [ ] `prisma migrate deploy` runs successfully against production database
- [ ] Migration rollback/recovery plan documented (`docs/DB_MIGRATION_RUNBOOK.md`)
- [ ] Destructive migrations avoided; forward-compatible changes preferred

### Legal & privacy (Iranian audience)

- [ ] Persian terms of service published
- [ ] Persian privacy policy published (data collection, retention, deletion, export)
- [ ] Phone number handling documented (collection purpose, retention, sharing)
- [ ] Jurisdiction and hosting location assessed
- [ ] SMS provider contractual requirements reviewed

---

## P1 — Desirable before launch (not blocking)

- [ ] PostgreSQL Point-in-Time Recovery (PITR) with WAL archiving
- [ ] Connection pooling (PgBouncer) for serverless deployments
- [ ] Second SMS provider for failover
- [ ] Automated database monitoring (slow queries, replication lag, bloat)
- [ ] Load testing for concurrent booking scenarios
- [ ] Penetration test of authentication and booking endpoints

---

## Sign-off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Engineering lead | | | |
| Security reviewer | | | |
| Product owner | | | |
| Operations | | | |

**Launch decision**: ☐ Approved ☐ Blocked (list blockers above)
