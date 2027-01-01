# ADR 0017: Vaght.Me Rebrand, 3% / 5% Tiered Fees, Customer Business Lists & Activity Tracking

- **Status:** Accepted
- **Date:** 2027-01-01
- **Owners:** Product / Engineering

## Context
The platform is evolving from the baseline `time-table.ir` identity into **وقت من (`Vaght.Me`)**, with a stronger consumer-facing discovery and repeat-booking experience:
1. Home discovery cards should highlight the **6 newest** active public businesses without overwhelming the initial viewport.
2. Customers need to save businesses into a **default list** and **custom lists** (with automatic insertion into the default list whenever a booking is completed), and regular customers must land directly on a professional dashboard built to handle **10+ saved businesses** for fast repeat reservations.
3. User **clicks, searches, and business views** must be tracked to surface recent searches, recently viewed centers, and personalized recommendations.
4. Pricing updates from the legacy `1%` rate to **3% (`300 bps`)** for standard reservations, with a **5% (`500 bps`)** tier reserved for upcoming professional features (not yet charged on standard bookings).

## Decision
1. **Rebrand:** All user-facing titles, metadata, emails/SMS/bot copy, and translations use **وقت من** with canonical domain **`Vaght.Me`**.
2. **Tiered Platform Fee Policy:**
   - `DEFAULT_PLATFORM_FEE_BPS = 300` (`3.00%`) for normal reservations (`FeeTier.STANDARD_3PCT`).
   - `PRO_PLATFORM_FEE_BPS = 500` (`5.00%`) defined in `src/lib/ledger/fee.ts` for future pro features (`FeeTier.PRO_5PCT`).
   - `Business.feeTier` defaults to `STANDARD_3PCT`; `resolveTierBaseFeeBps(tier)` returns `300` for standard and `500` for pro. Per-business override/waiver logic (`platformFeeRateBps`, `platformFeeExpiresAt`) continues to work on top of the tier base fee.
   - The legacy `LedgerEntryType.PLATFORM_FEE_1PCT` enum value is preserved in PostgreSQL for historical ledger compatibility (no destructive enum rename).
3. **Marketplace Newest Cap:** `HomePage` fetches `limit: 6` newest active public businesses, and `MarketplaceSearch` caps the unfiltered newest display at `6` cards while allowing full filtered search when users enter query/city/category criteria.
4. **Customer Business Lists (`UserBusinessList`, `UserBusinessListItem`):**
   - Every user automatically gets one immutable default list (`isDefault: true`, `"علاقه‌مندی‌های من"`).
   - Users can create, rename, and delete custom lists, add/remove businesses across multiple lists, and save short notes.
   - Completing a booking (via web `/api/bookings` or bot `channel-booking.ts`) automatically upserts that business into the customer's default list (`source: 'AUTO_BOOKING'`, incrementing `bookingCount` and recording `lastBookedAt` & `lastBookedServiceTitle`).
   - Regular customer accounts land on `/account`, redesigned as a multi-view hub with compact table/grid switching, live search/category/city filters, sorting, and one-click re-booking designed to scale smoothly beyond 10+ saved businesses.
5. **User Activity Tracking (`UserActivityEvent`):**
   - Tracks `SEARCH`, `BUSINESS_CLICK`, `BUSINESS_VIEW`, `LIST_ADD`, `LIST_REMOVE`, and `BOOKING_INITIATED` via `POST /api/v1/analytics/events` (rate-limited, Zod-validated, supporting signed-in `userId` or anonymous `visitorId` cookie).
   - Exposes `GET /api/v1/account/insights` returning recent searches, recently viewed businesses, and personalized suggestions based on tracked categories/cities and bookings.

## Consequences
- **Positive:** Seamless repeat booking loop, clear future-proof 3%/5% monetization, clean migration preserving historical ledger entries, full dual DB + in-memory parity.
- **Mitigations:** Anonymous tracking uses a lightweight non-sensitive visitor cookie and never stores PII or raw form inputs.
- **Affected modules:** `src/lib/ledger/fee.ts`, `src/lib/customer/lists.ts`, `src/lib/analytics/tracking.ts`, `src/app/api/bookings/route.ts`, `src/lib/bots/channel-booking.ts`, `src/app/account/page.tsx`, `src/components/marketplace/MarketplaceSearch.tsx`, `src/app/[username]/page.tsx`, `prisma/schema.prisma`, `DATABASE-DESIGN.md`.
