// src/lib/finance/store.ts
// GlobalThis-pinned in-memory fallback store for Phase P2:
// PaymentTransaction, LedgerEntry, PayoutRequest, Coupon, MembershipPlan,
// CustomerMembership, and ReferralReward.

import { calculatePlatformFeeToman } from '@/lib/ledger/fee'
import type {
  CouponRecord,
  CustomerMembershipRecord,
  LedgerEntryRecord,
  MembershipPlanRecord,
  PaymentTransactionRecord,
  PayoutRequestRecord,
  ReferralRewardRecord,
} from './types'

export interface FinanceMemoryState {
  seeded: boolean
  transactions: Map<string, PaymentTransactionRecord>
  ledgerEntries: LedgerEntryRecord[]
  payouts: Map<string, PayoutRequestRecord>
  coupons: Map<string, CouponRecord>
  couponUsageByUser: Map<string, number> // `${couponId}:${phoneOrUserId}` -> count
  membershipPlans: Map<string, MembershipPlanRecord>
  customerMemberships: Map<string, CustomerMembershipRecord>
  referralRewards: Map<string, ReferralRewardRecord>
}

const g = globalThis as unknown as {
  __ttFinanceState?: FinanceMemoryState
}

function getState(): FinanceMemoryState {
  if (!g.__ttFinanceState) {
    g.__ttFinanceState = {
      seeded: false,
      transactions: new Map(),
      ledgerEntries: [],
      payouts: new Map(),
      coupons: new Map(),
      couponUsageByUser: new Map(),
      membershipPlans: new Map(),
      customerMemberships: new Map(),
      referralRewards: new Map(),
    }
  }
  if (!g.__ttFinanceState.seeded) {
    seedFinanceData(g.__ttFinanceState)
    g.__ttFinanceState.seeded = true
  }
  return g.__ttFinanceState
}

function seedFinanceData(state: FinanceMemoryState) {
  const now = new Date()
  const ago = (hours: number) => new Date(now.getTime() - hours * 3600 * 1000)
  const futureDays = (days: number) => new Date(now.getTime() + days * 86400 * 1000)

  // 1. Seeded Gym Membership Plans for oxygen-pilates-club (biz-gym-oxygen)
  state.membershipPlans.set('plan-gym-monthly', {
    id: 'plan-gym-monthly',
    businessId: 'biz-gym-oxygen',
    branchId: 'br-gym-mardavij',
    nameFa: 'اشتراک ماهانه نامحدود پیلاتس و فیتنس',
    billingCycle: 'MONTHLY',
    durationDays: 30,
    sessionCredits: null,
    priceToman: 2400000,
    isActive: true,
    createdAt: ago(48),
    updatedAt: ago(48),
  })
  state.membershipPlans.set('plan-gym-12pack', {
    id: 'plan-gym-12pack',
    businessId: 'biz-gym-oxygen',
    branchId: 'br-gym-mardavij',
    nameFa: 'بسته ۱۲ جلسه‌ای کلاس‌های گروهی پیلاتس',
    billingCycle: 'SESSION_PACK',
    durationDays: 45,
    sessionCredits: 12,
    priceToman: 1850000,
    isActive: true,
    createdAt: ago(48),
    updatedAt: ago(48),
  })

  // 2. Seeded Coupons for Salon & Data Consulting
  state.coupons.set('cpn-salon-welcome', {
    id: 'cpn-salon-welcome',
    businessId: 'biz-salon-fereshteh',
    code: 'WELCOME20',
    discountType: 'PERCENT',
    discountValue: 20,
    maxUses: 100,
    usedCount: 3,
    perUserLimit: 1,
    minAmountToman: 200000,
    validFrom: ago(72),
    validUntil: futureDays(90),
    isActive: true,
    createdAt: ago(72),
  })
  state.coupons.set('cpn-data-vip', {
    id: 'cpn-data-vip',
    businessId: 'biz-data-sepahram',
    code: 'DATA200K',
    discountType: 'FIXED',
    discountValue: 200000,
    maxUses: 50,
    usedCount: 1,
    perUserLimit: 1,
    minAmountToman: 500000,
    validFrom: ago(48),
    validUntil: futureDays(120),
    isActive: true,
    createdAt: ago(48),
  })

  // 3. Seeded Ledger & Transaction Example for barbershop-farsi
  const sampleNet = 450000
  const sampleFee = calculatePlatformFeeToman(sampleNet) // 4500
  const sampleMerchant = sampleNet - sampleFee // 445500
  const txId = 'tx-seed-salon-1'

  state.transactions.set(txId, {
    id: txId,
    bookingId: null,
    membershipPlanId: null,
    businessId: 'biz-salon-fereshteh',
    customerId: null,
    customerPhone: '+989121112233',
    gateway: 'ZARINPAL',
    authority: 'TT-SEED-0001',
    refId: 'REF-900101',
    amountToman: sampleNet,
    platformFeeToman: sampleFee,
    merchantNetToman: sampleMerchant,
    status: 'VERIFIED',
    createdAt: ago(24),
    updatedAt: ago(24),
  })

  state.ledgerEntries.push(
    {
      id: 'led-seed-1',
      businessId: 'biz-salon-fereshteh',
      transactionId: txId,
      entryType: 'MERCHANT_CREDIT',
      amountToman: sampleNet,
      balanceAfterToman: sampleNet,
      descriptionFa: 'واریز آنلاین نوبت #TT-SEED-0001',
      createdAt: ago(24),
    },
    {
      id: 'led-seed-2',
      businessId: 'biz-salon-fereshteh',
      transactionId: txId,
      entryType: 'PLATFORM_FEE_1PCT',
      amountToman: -sampleFee,
      balanceAfterToman: sampleMerchant,
      descriptionFa: 'کارمزد ۱٪ پلتفرم بابت #TT-SEED-0001',
      createdAt: ago(24),
    },
  )
}

export function getFinanceMemState(): FinanceMemoryState {
  return getState()
}
