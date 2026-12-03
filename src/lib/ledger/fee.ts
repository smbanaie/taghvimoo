// src/lib/ledger/fee.ts
// Single authoritative domain helper for integer-Toman 1% platform fee math (ADR-0004 & ADR-0013).
// Supports per-business fee overrides (e.g. 0% free for 1–5 years or reduced basis points)
// while tracking basePlatformFeeToman, platformFeeDiscountToman, and actual deducted platformFeeToman.

export const DEFAULT_PLATFORM_FEE_BPS = 100 // 100 basis points = 1.00%
export const MAX_PLATFORM_FEE_BPS = 1000 // cap at 10.00% for safety
export const PLATFORM_FEE_RATE = 0.01

export interface PlatformFeePolicyInput {
  platformFeeRateBps?: number | null
  platformFeeExpiresAt?: Date | string | null
  asOf?: Date
}

export interface PlatformFeeBreakdown {
  effectiveFeeBps: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFeeToman: number
}

export interface PricingBreakdown {
  grossAmountToman: number
  discountAmountToman: number
  netAmountToman: number
  effectiveFeeBps: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFeeToman: number
  merchantNetToman: number
}

function assertNonNegativeInteger(value: number, fieldName: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer in Tomans.`)
  }
  return value
}

/**
 * Resolves a business's currently active platform fee rate in basis points (100 bps = 1%).
 * Reverts automatically to DEFAULT_PLATFORM_FEE_BPS (100) if `platformFeeExpiresAt` has elapsed.
 */
export function resolveEffectivePlatformFeeBps(policy?: PlatformFeePolicyInput | null): number {
  if (!policy || policy.platformFeeRateBps === undefined || policy.platformFeeRateBps === null) {
    return DEFAULT_PLATFORM_FEE_BPS
  }

  if (policy.platformFeeExpiresAt) {
    const exp =
      policy.platformFeeExpiresAt instanceof Date
        ? policy.platformFeeExpiresAt
        : new Date(policy.platformFeeExpiresAt)
    const nowMs = (policy.asOf ?? new Date()).getTime()
    if (!Number.isNaN(exp.getTime()) && nowMs > exp.getTime()) {
      return DEFAULT_PLATFORM_FEE_BPS
    }
  }

  const bps = Math.round(policy.platformFeeRateBps)
  if (!Number.isFinite(bps) || bps < 0) return 0
  return Math.min(MAX_PLATFORM_FEE_BPS, bps)
}

export function isPlatformFeeDiscountActive(policy?: PlatformFeePolicyInput | null): boolean {
  return resolveEffectivePlatformFeeBps(policy) < DEFAULT_PLATFORM_FEE_BPS
}

/**
 * Computes:
 * - `basePlatformFeeToman`: standard 1% nominal fee on net Toman amount
 * - `platformFeeToman`: actual fee charged to the business under its active policy
 * - `platformFeeDiscountToman`: discount waived (`max(0, basePlatformFeeToman - platformFeeToman)`)
 */
export function calculatePlatformFeeBreakdown(
  netAmountToman: number,
  policy?: PlatformFeePolicyInput | null,
): PlatformFeeBreakdown {
  const cleanNet = assertNonNegativeInteger(netAmountToman, 'netAmountToman')
  const effectiveFeeBps = resolveEffectivePlatformFeeBps(policy)
  if (cleanNet === 0) {
    return {
      effectiveFeeBps,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFeeToman: 0,
    }
  }

  const basePlatformFeeToman = Math.round(cleanNet * PLATFORM_FEE_RATE)
  const platformFeeToman =
    effectiveFeeBps === DEFAULT_PLATFORM_FEE_BPS
      ? basePlatformFeeToman
      : Math.round((cleanNet * effectiveFeeBps) / 10000)
  const platformFeeDiscountToman = Math.max(0, basePlatformFeeToman - platformFeeToman)

  return {
    effectiveFeeBps,
    basePlatformFeeToman,
    platformFeeDiscountToman,
    platformFeeToman,
  }
}

/**
 * Computes the net platform fee on an integer Toman amount.
 * Single-argument callers use the standard 1% rate (`100` bps).
 */
export function calculatePlatformFeeToman(
  netAmountToman: number,
  policy?: PlatformFeePolicyInput | null,
): number {
  return calculatePlatformFeeBreakdown(netAmountToman, policy).platformFeeToman
}

/**
 * Computes integer-Toman gross, coupon discount, net, standard 1% fee,
 * per-business platform fee discount, net deducted platform fee, and merchant net amounts.
 */
export function calculatePricingBreakdown(params: {
  grossAmountToman: number
  discountAmountToman?: number
  feePolicy?: PlatformFeePolicyInput | null
}): PricingBreakdown {
  const gross = assertNonNegativeInteger(params.grossAmountToman, 'grossAmountToman')
  const rawDiscount = assertNonNegativeInteger(
    params.discountAmountToman ?? 0,
    'discountAmountToman',
  )
  const discount = Math.min(gross, rawDiscount)
  const net = gross - discount
  const feeInfo = calculatePlatformFeeBreakdown(net, params.feePolicy)
  const merchantNet = net - feeInfo.platformFeeToman

  return {
    grossAmountToman: gross,
    discountAmountToman: discount,
    netAmountToman: net,
    effectiveFeeBps: feeInfo.effectiveFeeBps,
    basePlatformFeeToman: feeInfo.basePlatformFeeToman,
    platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
    platformFeeToman: feeInfo.platformFeeToman,
    merchantNetToman: merchantNet,
  }
}
