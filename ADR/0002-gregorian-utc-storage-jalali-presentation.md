# ADR 0002: Gregorian UTC Storage with Jalali Presentation Layer (`Asia/Tehran`)

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Scheduling Engine & Frontend Teams

## Context
Persian users expect Jalali (Solar Hijri) calendars, Saturday-first weeks, Iranian weekend highlighting (Fridays), and Persian numerals. However, calculating slot overlaps, `bookingMinLead`, DST/timezone offsets, recurring memberships, and reminder schedules directly on Jalali strings is error-prone and breaks PostgreSQL range indexing.

## Decision
- Store **all** timestamps (`startTime`, `endTime`, `expiresAt`, `createdAt`) in PostgreSQL as Gregorian UTC (`TIMESTAMPTZ` / ISO-8601).
- Store weekly recurring availability weekdays as `0 = شنبه (Saturday)` through `6 = جمعه (Friday)` with explicit IANA timezone (`Asia/Tehran` default).
- Isolate all Jalali conversion and formatting inside `src/lib/jalali/adapter.ts` (`jalaali-js`), used strictly at UI input and display boundaries (plus display-only `jalaliDateFa` snapshots).
- Replace native browser `<input type="date">` wrappers with a true RTL interactive Jalali calendar grid component.

## Consequences
- **Positive:** Reliable SQL range queries, DST-safe `Asia/Tehran` conversions, and clean compatibility with React Native and external calendar integrations.
- **Negative:** Requires disciplined boundary conversion when parsing user-selected Jalali dates into `Asia/Tehran` wall-clock dates before converting to UTC.
