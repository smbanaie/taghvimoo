# ADR 0004: Integer Toman Currency, Immutable 1% Fee Ledger & Transactional Outbox

- **Status:** Accepted
- **Date:** 2026-12-01
- **Owners:** Payments, Notifications & Core Engineering

## Context
The platform charges a **1% service fee** on both online payments (ZarinPal/IDPay) and cash-on-site bookings, supports discounts and gym memberships, and delivers notifications across multiple channels (SMS, Push, Telegram, In-App). Floating-point math causes rounding drift, mutating balances breaks auditability, and synchronous SMS/Push calls inside DB transactions risk failing bookings when external providers time out.

## Decision
- **Integer Currency:** Represent all prices, discounts, platform fees, and wallet balances as **integer Tomans** (`Int`). Compute the 1% platform fee via a single domain helper (`Math.round(netAmountToman * 0.01)`).
- **Immutable Double-Entry Ledger:** Never update or delete `LedgerEntry` rows; record `MERCHANT_CREDIT`, `PLATFORM_FEE_1PCT`, `CASH_FEE_OWED`, `PAYOUT_DEBIT`, `REFUND_DEBIT`, and `REFERRAL_BONUS` as append-only entries with idempotent gateway `authority`/`refId` keys.
- **Transactional Outbox (`NotificationOutbox`):** Insert notification jobs inside the same PostgreSQL transaction as booking/payment/chat mutations, then dispatch asynchronously to SMS, FCM/APNs, Telegram, and In-App feeds.

## Consequences
- **Positive:** Zero floating-point discrepancies, full financial audit trail for Super Admin & Business Owners, and sub-300ms booking commits resilient to SMS/Telegram outages.
- **Negative:** Requires a background outbox worker with exponential backoff and idempotency keys.
