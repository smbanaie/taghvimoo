// src/lib/ledger/fee.ts
// Single authoritative domain helper for integer-Toman 1% platform fee math (ADR-0004).

export const PLATFORM_FEE_RATE = 0.01

export interface PricingBreakdown {
  grossAmountToman: number
  discountAmountToman: number
  netAmountToman: number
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
 * Computes the 1% platform fee on a net integer Toman amount.
 * Uses standard rounding so netAmount = merchantNet + platformFee holds in integers.
 */
export function calculatePlatformFeeToman(netAmountToman: number): number {
  const cleanNet = assertNonNegativeInteger(netAmountToman, 'netAmountToman')
  if (cleanNet === 0) return 0
  return Math.round(cleanNet * PLATFORM_FEE_RATE)
}

/**
 * Computes integer-Toman gross, discount, net, 1% platform fee, and merchant net amounts.
 */
export function calculatePricingBreakdown(params: {
  grossAmountToman: number
  discountAmountToman?: number
}): PricingBreakdown {
  const gross = assertNonNegativeInteger(params.grossAmountToman, 'grossAmountToman')
  const rawDiscount = assertNonNegativeInteger(
    params.discountAmountToman ?? 0,
    'discountAmountToman',
  )
  const discount = Math.min(gross, rawDiscount)
  const net = gross - discount
  const fee = calculatePlatformFeeToman(net)
  const merchantNet = net - fee

  return {
    grossAmountToman: gross,
    discountAmountToman: discount,
    netAmountToman: net,
    platformFeeToman: fee,
    merchantNetToman: merchantNet,
  }
}
