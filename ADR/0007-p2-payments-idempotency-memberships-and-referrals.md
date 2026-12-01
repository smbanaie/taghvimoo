# ADR 0007: Phase P2 Payments Idempotency, 1% Fee Ledger, Gym Memberships, Coupons & Referrals

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Engineering / Product

## Context
Phase P2 introduces real monetization to **time-table.ir**: ZarinPal/IDPay online payments (with a local sandbox gateway when external merchant credentials are omitted), cash-on-site bookings, a mandatory 1% platform commission (`Math.round(netAmountToman * 0.01)`), gym monthly/quarterly/session-pack memberships, promotional coupons, referral rewards (`معرفی دوستان`), Sheba payout settlement, and business/staff reporting.

## Decision
1. **Single Integer-Toman Commission Domain Helper (`src/lib/ledger/fee.ts`):**
   - `calculatePricingBreakdown()` clamps discounts against `grossAmountToman`, computes integer `netAmountToman`, and derives `platformFeeToman = Math.round(netAmountToman * 0.01)` and `merchantNetToman = netAmountToman - platformFeeToman`.
2. **Idempotent Gateway Verification & Double-Entry Ledger (`src/lib/payments/gateway.ts`, `src/lib/finance/repository.ts`):**
   - `POST` and `GET` `/api/v1/payments/verify` look up `PaymentTransaction.authority` inside a transaction and return `{ verified: true, idempotentReplay: true }` without appending duplicate `LedgerEntry` rows if `status === 'VERIFIED'`.
   - Online verified transactions append `MERCHANT_CREDIT` (`+amountToman`) followed by `PLATFORM_FEE_1PCT` (`-platformFeeToman`).
   - Cash bookings record a `CASH_FEE_OWED` (`-platformFeeToman`) entry when `netAmountToman > 0`.
   - Sheba (`^IR\d{24}$`) payout requests immediately append `PAYOUT_DEBIT` (`-amountToman`); Super Admin rejection appends a compensating `MERCHANT_CREDIT` (`+amountToman`) without mutating or deleting historical rows.
3. **Gym Memberships & Cancellation Credit Restoration:**
   - Booking with `paymentMethod = 'MEMBERSHIP'` consumes 1 session credit (`consumeMembershipCredit`) if `remainingCredits !== null`.
   - Cancelling or rejecting a membership-backed booking in `PATCH /api/bookings/[id]` calls `refundMembershipCredit()` to restore the session credit.
4. **Coupon Evaluation Before Fee Split:**
   - `validateCouponCode()` verifies `isActive`, date bounds (`validFrom` / `validUntil`), `maxUses`, `minAmountToman`, and `perUserLimit` before computing the 1% platform fee on the discounted `netAmountToman`.
5. **Attribution & Referral Rewards:**
   - Every user is assigned a deterministic/unique `TT...` referral code; claiming via `?ref=` or `POST /api/v1/referrals` creates a `PENDING` `ReferralReward` that transitions to `GRANTED` (appending `REFERRAL_BONUS` to the referrer's wallet) upon the referred user's first verified payment.

## Consequences
- **Positive:** Financial invariants (zero float drift, idempotent callbacks, immutable ledger, automatic gym credit restoration) are enforced on the server across both Prisma/PostgreSQL and `globalThis` fallback stores.
- **Negative / Mitigations:** Built-in sandbox (`/pay/[authority]`) allows full local E2E testing when `ZARINPAL_MERCHANT_ID` / `IDPAY_API_KEY` are empty; production environments validate real gateway API responses and should restrict `POST /api/v1/payments/verify` via gateway verify API confirmation before setting `VERIFIED`.
- **Affected Modules:** `src/lib/ledger/*`, `src/lib/payments/*`, `src/lib/finance/*`, `src/app/api/bookings/**`, `src/app/api/v1/**`, `src/app/pay/[authority]/page.tsx`, `src/app/dashboard/{memberships,coupons,finance,reports,referrals}/page.tsx`, `src/app/admin/page.tsx`.
