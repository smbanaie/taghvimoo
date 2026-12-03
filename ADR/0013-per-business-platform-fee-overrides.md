# ADR 0013: Per-Business Platform Fee Overrides & Discount Accounting

- **Status:** Accepted
- **Date:** 2026-12-03
- **Owners:** Platform Engineering / Super Admin

## Context
Platform monetization charges a baseline 1% commission (`100` basis points) on settled bookings and membership sales (`ADR-0004`). However, platform growth campaigns require Super Admins to waive (`0%`) or reduce (`0`–`100` bps) the platform fee for selected businesses or early cohorts (for example, granting the first 50 businesses 1 year or 5 years of 0% platform fee) while keeping financial reporting transparent: showing the standard 1% platform fee, the platform fee discount/waiver applied, and the resulting net fee deducted (`0` or reduced Toman amount) from the business's ledger.

## Decision
1. **Business Fee Policy Fields (`Business`):**
   - `platformFeeRateBps` (`Int`, default `100` = `1.00%`). Set to `0` for 100% free, `50` for 0.50%, etc.
   - `platformFeeExpiresAt` (`DateTime?`, UTC). `null` means no expiration; once expired, new transactions automatically revert to `100` bps (`1%`).
   - `platformFeeNote` (`String?`) stores campaign or administrative context (e.g., `طرح تشویقی ۵۰ کسب‌وکار اول — ۵ سال کارمزد رایگان`).
2. **Immutable Transaction Snapshots (`Booking`, `PaymentTransaction`, `CustomerMembership`):**
   - Each financial record snapshots integer values at transaction time:
     - `basePlatformFeeToman`: nominal 1% fee (`Math.round(net * 0.01)`).
     - `platformFeeDiscountToman`: discount waived (`Math.max(0, basePlatformFeeToman - platformFeeToman)`).
     - `platformFeeToman`: actual net fee debited from the merchant's ledger (`Math.max(0, basePlatformFeeToman - platformFeeDiscountToman)` or custom bps rate).
3. **Zero Ledger Debit When Waived:**
   - Online verification (`MERCHANT_CREDIT` / `PLATFORM_FEE_1PCT`) and cash bookings (`CASH_FEE_OWED`) debit only `platformFeeToman`; when `0`, zero fee is deducted from the business balance.
4. **Super Admin Single & Bulk Management + Reporting:**
   - Only `SUPER_ADMIN` sessions may configure individual or first-`N` early-adopter business fee policies (`PATCH /api/v1/admin/businesses` and `POST /api/v1/admin/businesses/fee-policy`), logging changes in `BusinessAuditLog`.
   - Finance summaries, analytics reports, monthly management reports (business & super admin), and CSV exports expose `basePlatformFeeToman`, `platformFeeDiscountToman`, and net `platformFee1PctToman` / `platformFeeToman`.

## Consequences
- Historical transactions and ledgers remain immutable even if a business's promotional period later expires or changes.
- Zero floating-point arithmetic is introduced; all math uses integer Tomans and basis points in `src/lib/ledger/fee.ts`.
- All reports cleanly reconcile: `merchantNetToman = netRevenueToman - platformFeeToman`, with `platformFeeToman = basePlatformFeeToman - platformFeeDiscountToman` (when discounted <= 1%).
