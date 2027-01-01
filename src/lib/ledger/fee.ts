// src/lib/ledger/fee.ts
// Single authoritative domain helper for integer-Toman tiered platform fee math (ADR-0004, ADR-0013, ADR-0017).
// Normal reservations default to 3% (300 bps).
// Professional features tier (5% / 500 bps) is defined and ready for future rollout.
// Supports per-business fee overrides (e.g. 0% free for 1–5 years or reduced basis points)
// while tracking basePlatformFeeToman, platformFeeDiscountToman, and actual deducted platformFeeToman.

export type FeeTierValue = 'STANDARD_3PCT' | 'PRO_5PCT'

export const DEFAULT_PLATFORM_FEE_BPS = 300 // 300 basis points = 3.00% (standard reservation)
export const PRO_PLATFORM_FEE_BPS = 500 // 500 basis points = 5.00% (upcoming professional features)
export const MAX_PLATFORM_FEE_BPS = 1000 // cap at 10.00% for safety
export const PLATFORM_FEE_RATE = 0.03
export const PRO_PLATFORM_FEE_RATE = 0.05

export interface PlatformFeePolicyInput {
  feeTier?: FeeTierValue | null
  platformFeeRateBps?: number | null
  platformFeeExpiresAt?: Date | string | null
  asOf?: Date
}

export interface PlatformFeeBreakdown {
  feeTier: FeeTierValue
  baseFeeBps: number
  effectiveFeeBps: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFeeToman: number
}

export interface PricingBreakdown {
  grossAmountToman: number
  discountAmountToman: number
  netAmountToman: number
  feeTier: FeeTierValue
  baseFeeBps: number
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

export function resolveTierBaseFeeBps(tier?: FeeTierValue | null): number {
  return tier === 'PRO_5PCT' ? PRO_PLATFORM_FEE_BPS : DEFAULT_PLATFORM_FEE_BPS
}

/**
 * Resolves a business's currently active platform fee rate in basis points (300 bps = 3%, 500 bps = 5%).
 * Reverts automatically to the tier base rate (300 bps standard, 500 bps pro) if `platformFeeExpiresAt` has elapsed.
 */
export function resolveEffectivePlatformFeeBps(policy?: PlatformFeePolicyInput | null): number {
  const tierBaseBps = resolveTierBaseFeeBps(policy?.feeTier)
  if (!policy || policy.platformFeeRateBps === undefined || policy.platformFeeRateBps === null) {
    return tierBaseBps
  }

  if (policy.platformFeeExpiresAt) {
    const exp =
      policy.platformFeeExpiresAt instanceof Date
        ? policy.platformFeeExpiresAt
        : new Date(policy.platformFeeExpiresAt)
    const nowMs = (policy.asOf ?? new Date()).getTime()
    if (!Number.isNaN(exp.getTime()) && nowMs > exp.getTime()) {
      return tierBaseBps
    }
  }

  const bps = Math.round(policy.platformFeeRateBps)
  if (!Number.isFinite(bps) || bps < 0) return 0
  return Math.min(MAX_PLATFORM_FEE_BPS, bps)
}

export function isPlatformFeeDiscountActive(policy?: PlatformFeePolicyInput | null): boolean {
  const tierBaseBps = resolveTierBaseFeeBps(policy?.feeTier)
  return resolveEffectivePlatformFeeBps(policy) < tierBaseBps
}

/**
 * Computes:
 * - `basePlatformFeeToman`: nominal tier fee (3% standard, or 5% for PRO_5PCT)
 * - `platformFeeToman`: actual fee charged to the business under its active policy
 * - `platformFeeDiscountToman`: discount waived (`max(0, basePlatformFeeToman - platformFeeToman)`)
 */
export function calculatePlatformFeeBreakdown(
  netAmountToman: number,
  policy?: PlatformFeePolicyInput | null,
): PlatformFeeBreakdown {
  const cleanNet = assertNonNegativeInteger(netAmountToman, 'netAmountToman')
  const feeTier: FeeTierValue = policy?.feeTier === 'PRO_5PCT' ? 'PRO_5PCT' : 'STANDARD_3PCT'
  const baseFeeBps = resolveTierBaseFeeBps(feeTier)
  const effectiveFeeBps = resolveEffectivePlatformFeeBps(policy)
  if (cleanNet === 0) {
    return {
      feeTier,
      baseFeeBps,
      effectiveFeeBps,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFeeToman: 0,
    }
  }

  const basePlatformFeeToman = Math.round((cleanNet * baseFeeBps) / 10000)
  const platformFeeToman =
    effectiveFeeBps === baseFeeBps
      ? basePlatformFeeToman
      : Math.round((cleanNet * effectiveFeeBps) / 10000)
  const platformFeeDiscountToman = Math.max(0, basePlatformFeeToman - platformFeeToman)

  return {
    feeTier,
    baseFeeBps,
    effectiveFeeBps,
    basePlatformFeeToman,
    platformFeeDiscountToman,
    platformFeeToman,
  }
}

/**
 * Computes the net platform fee on an integer Toman amount.
 * Single-argument callers use the standard 3% rate (`300` bps).
 */
export function calculatePlatformFeeToman(
  netAmountToman: number,
  policy?: PlatformFeePolicyInput | null,
): number {
  return calculatePlatformFeeBreakdown(netAmountToman, policy).platformFeeToman
}

/**
 * Computes integer-Toman gross, coupon discount, net, standard 3% (or pro 5%) base fee,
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
    feeTier: feeInfo.feeTier,
    baseFeeBps: feeInfo.baseFeeBps,
    effectiveFeeBps: feeInfo.effectiveFeeBps,
    basePlatformFeeToman: feeInfo.basePlatformFeeToman,
    platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
    platformFeeToman: feeInfo.platformFeeToman,
    merchantNetToman: merchantNet,
  }
}
