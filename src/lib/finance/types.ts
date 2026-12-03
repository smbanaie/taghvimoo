// src/lib/finance/types.ts
// Domain TypeScript interfaces for Phase P2: payments, ledger, payouts,
// gym memberships, coupons, referrals, and reporting.

export type PaymentGatewayKind = 'ZARINPAL' | 'IDPAY' | 'CASH'
export type TransactionStatusKind = 'INITIATED' | 'VERIFIED' | 'FAILED' | 'REFUNDED'
export type LedgerEntryKind =
  | 'MERCHANT_CREDIT'
  | 'PLATFORM_FEE_1PCT'
  | 'CASH_FEE_OWED'
  | 'PAYOUT_DEBIT'
  | 'REFUND_DEBIT'
  | 'REFERRAL_BONUS'

export type PayoutStatusKind = 'PENDING' | 'PROCESSING' | 'PAID' | 'REJECTED'
export type CouponDiscountKind = 'PERCENT' | 'FIXED'
export type BillingCycleKind = 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK'
export type MembershipStatusKind = 'ACTIVE' | 'EXPIRED' | 'CANCELLED'
export type RewardTriggerKind = 'SIGNUP' | 'FIRST_PAID_BOOKING'
export type RewardTypeKind = 'WALLET_CREDIT' | 'PREMIUM_DAYS' | 'FEE_WAIVER'
export type RewardStatusKind = 'PENDING' | 'GRANTED'

export interface PaymentTransactionRecord {
  id: string
  bookingId: string | null
  membershipPlanId: string | null
  businessId: string
  customerId: string | null
  customerPhone?: string | null
  gateway: PaymentGatewayKind
  authority: string
  refId: string | null
  amountToman: number
  basePlatformFeeToman?: number
  platformFeeDiscountToman?: number
  platformFeeToman: number
  merchantNetToman: number
  status: TransactionStatusKind
  createdAt: Date
  updatedAt: Date
}

export interface LedgerEntryRecord {
  id: string
  businessId: string | null
  transactionId: string | null
  entryType: LedgerEntryKind
  amountToman: number
  balanceAfterToman: number
  descriptionFa?: string
  createdAt: Date
}

export interface PayoutRequestRecord {
  id: string
  businessId: string
  businessName?: string
  amountToman: number
  shebaNumber: string
  status: PayoutStatusKind
  processedByAdminId: string | null
  createdAt: Date
  updatedAt: Date
}

export interface CouponRecord {
  id: string
  businessId: string
  code: string
  discountType: CouponDiscountKind
  discountValue: number
  maxUses: number | null
  usedCount: number
  perUserLimit: number
  minAmountToman: number
  validFrom: Date | null
  validUntil: Date | null
  isActive: boolean
  createdAt: Date
}

export interface MembershipPlanRecord {
  id: string
  businessId: string
  branchId: string | null
  nameFa: string
  billingCycle: BillingCycleKind
  durationDays: number
  sessionCredits: number | null
  priceToman: number
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

export interface CustomerMembershipRecord {
  id: string
  planId: string
  planNameFa?: string
  billingCycle?: BillingCycleKind
  customerId: string | null
  customerPhone?: string
  businessId: string
  businessName?: string
  remainingCredits: number | null
  startsAt: Date
  expiresAt: Date
  status: MembershipStatusKind
  basePlatformFeeToman?: number
  platformFeeDiscountToman?: number
  platformFeeToman?: number
  createdAt: Date
  updatedAt: Date
}

export interface ReferralRewardRecord {
  id: string
  referrerUserId: string
  referredUserId: string
  referredPhoneMasked?: string
  triggerEvent: RewardTriggerKind
  rewardType: RewardTypeKind
  rewardValue: number
  status: RewardStatusKind
  createdAt: Date
  grantedAt: Date | null
}
