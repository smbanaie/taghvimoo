// src/lib/finance/repository.ts
// Unified Prisma + globalThis in-memory repository for Phase P2:
// Coupons, Payments (idempotent ZarinPal/IDPay/Cash), Immutable 1% Ledger,
// Payout Requests, Gym Memberships, and Referral Rewards.

import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  findUserByIdInMemory,
  findUserByReferralCodeInMemory,
  generateReferralCode,
  listAllUsersInMemory,
  updateUserInMemory,
} from '@/lib/auth/user-store'
import {
  getBookingByIdAnyHost,
  listAllBookingsInMemory,
  updateBooking,
} from '@/lib/bookings/store'
import { listServicesForHost } from '@/lib/event-types/repository'
import {
  calculatePlatformFeeBreakdown,
  calculatePlatformFeeToman,
  calculatePricingBreakdown,
  resolveEffectivePlatformFeeBps,
  type PlatformFeePolicyInput,
  type PricingBreakdown,
} from '@/lib/ledger/fee'
import {
  initiateGatewayPayment,
  resolveConfiguredGateway,
  verifyGatewayPayment,
} from '@/lib/payments/gateway'
import { resolveEffectiveBranchScope } from '@/lib/auth/capabilities'
import {
  getBusinessById,
  listBusinessesForUser,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import { getTenantMemState } from '@/lib/tenants/store'
import { getFinanceMemState } from './store'
import { dispatchDomainEvent } from '@/lib/events/dispatcher'
import type {
  BillingCycleKind,
  CouponDiscountKind,
  CouponRecord,
  CustomerMembershipRecord,
  LedgerEntryKind,
  LedgerEntryRecord,
  MembershipPlanRecord,
  PaymentGatewayKind,
  PaymentTransactionRecord,
  PayoutRequestRecord,
  ReferralRewardRecord,
} from './types'

const ADMIN_ROLES = ['OWNER', 'ADMIN'] as const

export function isValidSheba(sheba: string): boolean {
  return /^IR\d{24}$/.test(sheba.replace(/\s+/g, '').toUpperCase())
}

function normalizePhoneSimple(phone?: string | null): string {
  if (!phone) return ''
  return phone
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, '')
    .replace(/^0/, '+98')
}

// ============================================================
// 1. COUPONS
// ============================================================

export async function listCouponsForBusiness(
  businessId: string,
  userId: string,
): Promise<{ coupons?: CouponRecord[]; error?: string; status?: number }> {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) {
    return { error: 'دسترسی غیرمجاز به کدهای تخفیف.', status: 403 }
  }

  if (!(await isDatabaseReady())) {
    const coupons = Array.from(getFinanceMemState().coupons.values())
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    return { coupons }
  }

  const rows = await prisma.coupon.findMany({
    where: { businessId },
    orderBy: { createdAt: 'desc' },
  })
  return {
    coupons: rows.map((r) => ({
      id: r.id,
      businessId: r.businessId,
      code: r.code,
      discountType: r.discountType as CouponDiscountKind,
      discountValue: r.discountValue,
      maxUses: r.maxUses,
      usedCount: r.usedCount,
      perUserLimit: r.perUserLimit,
      minAmountToman: r.minAmountToman,
      validFrom: r.validFrom,
      validUntil: r.validUntil,
      isActive: r.isActive,
      createdAt: r.createdAt,
    })),
  }
}

export async function createCouponForBusiness(
  businessId: string,
  userId: string,
  input: {
    code: string
    discountType: CouponDiscountKind
    discountValue: number
    maxUses?: number | null
    perUserLimit?: number
    minAmountToman?: number
    validFrom?: Date | null
    validUntil?: Date | null
  },
): Promise<{ coupon?: CouponRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) {
    return { error: 'دسترسی غیرمجاز برای ایجاد کد تخفیف.', status: 403 }
  }

  const cleanCode = input.code.trim().toUpperCase()
  if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
    return { error: 'کد تخفیف باید ۳ تا ۳۲ کاراکتر حروف انگلیسی یا عدد باشد.', status: 400 }
  }
  if (input.discountType === 'PERCENT' && (input.discountValue < 1 || input.discountValue > 100)) {
    return { error: 'درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.', status: 400 }
  }
  if (input.discountValue < 1) {
    return { error: 'مقدار تخفیف باید بیشتر از صفر باشد.', status: 400 }
  }

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const dup = Array.from(state.coupons.values()).find(
      (c) => c.businessId === businessId && c.code === cleanCode,
    )
    if (dup) {
      return { error: 'این کد تخفیف قبلاً ثبت شده است.', status: 409 }
    }
    const created: CouponRecord = {
      id: crypto.randomUUID(),
      businessId,
      code: cleanCode,
      discountType: input.discountType,
      discountValue: Math.round(input.discountValue),
      maxUses: input.maxUses ?? null,
      usedCount: 0,
      perUserLimit: input.perUserLimit ?? 1,
      minAmountToman: Math.max(0, Math.round(input.minAmountToman ?? 0)),
      validFrom: input.validFrom ?? null,
      validUntil: input.validUntil ?? null,
      isActive: true,
      createdAt: new Date(),
    }
    state.coupons.set(created.id, created)
    return { coupon: created }
  }

  const existing = await prisma.coupon.findUnique({
    where: { businessId_code: { businessId, code: cleanCode } },
  })
  if (existing) {
    return { error: 'این کد تخفیف قبلاً ثبت شده است.', status: 409 }
  }

  const row = await prisma.coupon.create({
    data: {
      businessId,
      code: cleanCode,
      discountType: input.discountType,
      discountValue: Math.round(input.discountValue),
      maxUses: input.maxUses ?? null,
      perUserLimit: input.perUserLimit ?? 1,
      minAmountToman: Math.max(0, Math.round(input.minAmountToman ?? 0)),
      validFrom: input.validFrom ?? null,
      validUntil: input.validUntil ?? null,
      isActive: true,
    },
  })

  return {
    coupon: {
      id: row.id,
      businessId: row.businessId,
      code: row.code,
      discountType: row.discountType as CouponDiscountKind,
      discountValue: row.discountValue,
      maxUses: row.maxUses,
      usedCount: row.usedCount,
      perUserLimit: row.perUserLimit,
      minAmountToman: row.minAmountToman,
      validFrom: row.validFrom,
      validUntil: row.validUntil,
      isActive: row.isActive,
      createdAt: row.createdAt,
    },
  }
}

export async function updateCouponForBusiness(
  couponId: string,
  userId: string,
  patch: Partial<{ isActive: boolean; maxUses: number | null }>,
): Promise<{ coupon?: CouponRecord; error?: string; status?: number }> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const existing = state.coupons.get(couponId)
    if (!existing) return { error: 'کد تخفیف یافت نشد.', status: 404 }
    const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
    if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }
    const updated = { ...existing, ...patch }
    state.coupons.set(couponId, updated)
    return { coupon: updated }
  }

  const existing = await prisma.coupon.findUnique({ where: { id: couponId } })
  if (!existing) return { error: 'کد تخفیف یافت نشد.', status: 404 }
  const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }

  const row = await prisma.coupon.update({
    where: { id: couponId },
    data: {
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.maxUses !== undefined ? { maxUses: patch.maxUses } : {}),
    },
  })

  return {
    coupon: {
      id: row.id,
      businessId: row.businessId,
      code: row.code,
      discountType: row.discountType as CouponDiscountKind,
      discountValue: row.discountValue,
      maxUses: row.maxUses,
      usedCount: row.usedCount,
      perUserLimit: row.perUserLimit,
      minAmountToman: row.minAmountToman,
      validFrom: row.validFrom,
      validUntil: row.validUntil,
      isActive: row.isActive,
      createdAt: row.createdAt,
    },
  }
}

export async function validateCouponCode(params: {
  businessId: string
  code: string
  grossAmountToman: number
  customerId?: string | null
  customerPhone?: string | null
}): Promise<{
  valid: boolean
  coupon?: CouponRecord
  breakdown: PricingBreakdown
  error?: string
}> {
  const gross = Math.max(0, Math.round(params.grossAmountToman))
  const cleanCode = params.code.trim().toUpperCase()
  const biz = await getBusinessById(params.businessId)
  const feePolicy: PlatformFeePolicyInput | null = biz
    ? {
        platformFeeRateBps: biz.platformFeeRateBps,
        platformFeeExpiresAt: biz.platformFeeExpiresAt,
      }
    : null
  const baseBreakdown = calculatePricingBreakdown({
    grossAmountToman: gross,
    discountAmountToman: 0,
    feePolicy,
  })

  if (!cleanCode) {
    return { valid: false, breakdown: baseBreakdown, error: 'کد تخفیف را وارد کنید.' }
  }

  let coupon: CouponRecord | null = null
  const dbReady = await isDatabaseReady()
  if (!dbReady) {
    coupon =
      Array.from(getFinanceMemState().coupons.values()).find(
        (c) => c.businessId === params.businessId && c.code === cleanCode,
      ) ?? null
  } else {
    const row = await prisma.coupon.findUnique({
      where: { businessId_code: { businessId: params.businessId, code: cleanCode } },
    })
    if (row) {
      coupon = {
        id: row.id,
        businessId: row.businessId,
        code: row.code,
        discountType: row.discountType as CouponDiscountKind,
        discountValue: row.discountValue,
        maxUses: row.maxUses,
        usedCount: row.usedCount,
        perUserLimit: row.perUserLimit,
        minAmountToman: row.minAmountToman,
        validFrom: row.validFrom,
        validUntil: row.validUntil,
        isActive: row.isActive,
        createdAt: row.createdAt,
      }
    }
  }

  if (!coupon || !coupon.isActive) {
    return { valid: false, breakdown: baseBreakdown, error: 'کد تخفیف معتبر یا فعال نیست.' }
  }

  const now = new Date()
  if (coupon.validFrom && now < coupon.validFrom) {
    return { valid: false, breakdown: baseBreakdown, error: 'زمان شروع استفاده از این کد تخفیف هنوز فرا نرسیده است.' }
  }
  if (coupon.validUntil && now > coupon.validUntil) {
    return { valid: false, breakdown: baseBreakdown, error: 'مهلت استفاده از این کد تخفیف به پایان رسیده است.' }
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, breakdown: baseBreakdown, error: 'سقف استفاده از این کد تخفیف تکمیل شده است.' }
  }
  if (gross < coupon.minAmountToman) {
    return {
      valid: false,
      breakdown: baseBreakdown,
      error: `حداقل مبلغ سفارش برای این کد ${coupon.minAmountToman} تومان است.`,
    }
  }

  const userKey = params.customerId || normalizePhoneSimple(params.customerPhone)
  if (userKey && coupon.perUserLimit > 0) {
    let userUsed = 0
    if (!dbReady) {
      userUsed = getFinanceMemState().couponUsageByUser.get(`${coupon.id}:${userKey}`) ?? 0
    } else {
      const cleanPhone = normalizePhoneSimple(params.customerPhone)
      userUsed = await prisma.booking.count({
        where: {
          couponId: coupon.id,
          status: { notIn: ['cancelled', 'rejected'] },
          OR: [
            ...(params.customerId ? [{ customerId: params.customerId }] : []),
            ...(cleanPhone ? [{ attendeePhone: { contains: cleanPhone.slice(-9) } }] : []),
          ],
        },
      })
    }
    if (userUsed >= coupon.perUserLimit) {
      return {
        valid: false,
        breakdown: baseBreakdown,
        error: 'شما قبلاً از این کد تخفیف به اندازه سقف مجاز استفاده کرده‌اید.',
      }
    }
  }

  const rawDiscount =
    coupon.discountType === 'PERCENT'
      ? Math.round((gross * coupon.discountValue) / 100)
      : coupon.discountValue

  const breakdown = calculatePricingBreakdown({
    grossAmountToman: gross,
    discountAmountToman: rawDiscount,
    feePolicy,
  })

  return { valid: true, coupon, breakdown }
}

export async function markCouponUsed(params: {
  couponId: string
  customerId?: string | null
  customerPhone?: string | null
}): Promise<void> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const c = state.coupons.get(params.couponId)
    if (c) {
      c.usedCount += 1
      state.coupons.set(c.id, c)
    }
    const userKey = params.customerId || normalizePhoneSimple(params.customerPhone)
    if (userKey) {
      const k = `${params.couponId}:${userKey}`
      state.couponUsageByUser.set(k, (state.couponUsageByUser.get(k) ?? 0) + 1)
    }
    return
  }

  await prisma.coupon.update({
    where: { id: params.couponId },
    data: { usedCount: { increment: 1 } },
  })
}

// ============================================================
// 2. IMMUTABLE LEDGER & WALLET HELPERS
// ============================================================

async function appendLedgerEntryInMemory(params: {
  businessId: string
  transactionId: string | null
  entryType: LedgerEntryKind
  amountToman: number
  descriptionFa: string
}): Promise<LedgerEntryRecord> {
  const state = getFinanceMemState()
  const prevEntries = state.ledgerEntries.filter((e) => e.businessId === params.businessId)
  const prevBalance =
    prevEntries.length > 0 ? prevEntries[prevEntries.length - 1].balanceAfterToman : 0
  const nextBalance = prevBalance + params.amountToman
  const entry: LedgerEntryRecord = {
    id: crypto.randomUUID(),
    businessId: params.businessId,
    transactionId: params.transactionId,
    entryType: params.entryType,
    amountToman: params.amountToman,
    balanceAfterToman: nextBalance,
    descriptionFa: params.descriptionFa,
    createdAt: new Date(),
  }
  state.ledgerEntries.push(entry)
  return entry
}

export async function getBusinessWalletBalance(businessId: string): Promise<number> {
  if (!(await isDatabaseReady())) {
    const entries = getFinanceMemState().ledgerEntries.filter(
      (e) => e.businessId === businessId,
    )
    return entries.length > 0 ? entries[entries.length - 1].balanceAfterToman : 0
  }

  // Sum the append-only ledger instead of trusting the newest row: entries
  // written in the same transaction share `createdAt`, so `orderBy` cannot
  // deterministically pick the fee row over the credit row.
  const aggregate = await prisma.ledgerEntry.aggregate({
    where: { businessId },
    _sum: { amountToman: true },
  })
  return aggregate._sum.amountToman ?? 0
}

async function getLedgerBalanceTx(
  tx: Pick<typeof prisma, 'ledgerEntry'>,
  businessId: string,
): Promise<number> {
  const aggregate = await tx.ledgerEntry.aggregate({
    where: { businessId },
    _sum: { amountToman: true },
  })
  return aggregate._sum.amountToman ?? 0
}

export async function getBusinessFinanceSummary(businessId: string, userId: string) {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) {
    return { error: 'دسترسی غیرمجاز به بخش مالی.', status: 403 as const }
  }

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const transactions = Array.from(state.transactions.values())
      .filter((t) => t.businessId === businessId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const ledger = state.ledgerEntries
      .filter((e) => e.businessId === businessId)
      .slice()
      .reverse()
    const payouts = Array.from(state.payouts.values())
      .filter((p) => p.businessId === businessId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

    const balanceToman = await getBusinessWalletBalance(businessId)
    const verifiedTx = transactions.filter((t) => t.status === 'VERIFIED')
    const onlineRevenueToman = verifiedTx
      .filter((t) => t.gateway !== 'CASH')
      .reduce((acc, t) => acc + t.amountToman, 0)
    const cashRevenueToman = verifiedTx
      .filter((t) => t.gateway === 'CASH')
      .reduce((acc, t) => acc + t.amountToman, 0)
    const totalPlatformFeeToman = verifiedTx.reduce((acc, t) => acc + t.platformFeeToman, 0)
    const totalBasePlatformFeeToman = verifiedTx.reduce(
      (acc, t) => acc + (t.basePlatformFeeToman ?? calculatePlatformFeeToman(t.amountToman)),
      0,
    )
    const totalPlatformFeeDiscountToman = verifiedTx.reduce(
      (acc, t) => acc + (t.platformFeeDiscountToman ?? 0),
      0,
    )
    const cashFeeOwedToman = verifiedTx
      .filter((t) => t.gateway === 'CASH')
      .reduce((acc, t) => acc + t.platformFeeToman, 0)
    const totalPaidOutToman = payouts
      .filter((p) => p.status === 'PAID')
      .reduce((acc, p) => acc + p.amountToman, 0)
    const biz = await getBusinessById(businessId)

    return {
      balanceToman,
      onlineRevenueToman,
      cashRevenueToman,
      totalPlatformFeeToman,
      totalBasePlatformFeeToman,
      totalPlatformFeeDiscountToman,
      cashFeeOwedToman,
      totalPaidOutToman,
      feePolicy: biz
        ? {
            platformFeeRateBps: biz.platformFeeRateBps,
            effectiveFeeBps: resolveEffectivePlatformFeeBps(biz),
            platformFeeExpiresAt: biz.platformFeeExpiresAt,
            platformFeeNote: biz.platformFeeNote,
          }
        : null,
      transactions,
      ledger,
      payouts,
    }
  }

  const [transactionsRows, ledgerRows, payoutRows] = await Promise.all([
    prisma.paymentTransaction.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.ledgerEntry.findMany({
      where: { businessId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.payoutRequest.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  const balanceToman = ledgerRows.reduce((acc, row) => acc + row.amountToman, 0)
  const verifiedTx = transactionsRows.filter((t) => t.status === 'VERIFIED')
  const onlineRevenueToman = verifiedTx
    .filter((t) => t.gateway !== 'CASH')
    .reduce((acc, t) => acc + t.amountToman, 0)
  const cashRevenueToman = verifiedTx
    .filter((t) => t.gateway === 'CASH')
    .reduce((acc, t) => acc + t.amountToman, 0)
  const totalPlatformFeeToman = verifiedTx.reduce((acc, t) => acc + t.platformFeeToman, 0)
  const totalBasePlatformFeeToman = verifiedTx.reduce(
    (acc, t) => acc + (t.basePlatformFeeToman || calculatePlatformFeeToman(t.amountToman)),
    0,
  )
  const totalPlatformFeeDiscountToman = verifiedTx.reduce(
    (acc, t) => acc + t.platformFeeDiscountToman,
    0,
  )
  const cashFeeOwedToman = verifiedTx
    .filter((t) => t.gateway === 'CASH')
    .reduce((acc, t) => acc + t.platformFeeToman, 0)
  const totalPaidOutToman = payoutRows
    .filter((p) => p.status === 'PAID')
    .reduce((acc, p) => acc + p.amountToman, 0)
  const biz = await getBusinessById(businessId)

  return {
    balanceToman,
    onlineRevenueToman,
    cashRevenueToman,
    totalPlatformFeeToman,
    totalBasePlatformFeeToman,
    totalPlatformFeeDiscountToman,
    cashFeeOwedToman,
    totalPaidOutToman,
    feePolicy: biz
      ? {
          platformFeeRateBps: biz.platformFeeRateBps,
          effectiveFeeBps: resolveEffectivePlatformFeeBps(biz),
          platformFeeExpiresAt: biz.platformFeeExpiresAt,
          platformFeeNote: biz.platformFeeNote,
        }
      : null,
    transactions: transactionsRows.map((t) => ({
      id: t.id,
      bookingId: t.bookingId,
      membershipPlanId: t.membershipId,
      businessId: t.businessId,
      customerId: t.customerId,
      gateway: t.gateway as PaymentGatewayKind,
      authority: t.authority,
      refId: t.refId,
      amountToman: t.amountToman,
      basePlatformFeeToman: t.basePlatformFeeToman || calculatePlatformFeeToman(t.amountToman),
      platformFeeDiscountToman: t.platformFeeDiscountToman,
      platformFeeToman: t.platformFeeToman,
      merchantNetToman: t.merchantNetToman,
      status: t.status,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    })),
    ledger: ledgerRows.map((l) => ({
      id: l.id,
      businessId: l.businessId,
      transactionId: l.transactionId,
      entryType: l.entryType as LedgerEntryKind,
      amountToman: l.amountToman,
      balanceAfterToman: l.balanceAfterToman,
      createdAt: l.createdAt,
    })),
    payouts: payoutRows.map((p) => ({
      id: p.id,
      businessId: p.businessId,
      amountToman: p.amountToman,
      shebaNumber: p.shebaNumber,
      status: p.status,
      processedByAdminId: p.processedByAdminId,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  }
}

export async function createPayoutRequest(params: {
  businessId: string
  userId: string
  amountToman: number
  shebaNumber: string
}): Promise<{ payout?: PayoutRequestRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId, ['OWNER', 'ADMIN'])
  if (!member) {
    return { error: 'فقط مدیر کسب‌وکار مجاز به درخواست تسویه است.', status: 403 }
  }

  const cleanSheba = params.shebaNumber.replace(/\s+/g, '').toUpperCase()
  if (!isValidSheba(cleanSheba)) {
    return { error: 'شماره شبا باید با IR شروع شده و ۲۶ کاراکتر معتبر باشد.', status: 400 }
  }

  const amount = Math.round(params.amountToman)
  if (!Number.isInteger(amount) || amount < 10000) {
    return { error: 'حداقل مبلغ درخواست تسویه ۱۰,۰۰۰ تومان است.', status: 400 }
  }

  if (!(await isDatabaseReady())) {
    const balance = await getBusinessWalletBalance(params.businessId)
    if (amount > balance) {
      return { error: 'مبلغ درخواستی از موجودی قابل تسویه بیشتر است.', status: 400 }
    }
    const now = new Date()
    const payout: PayoutRequestRecord = {
      id: crypto.randomUUID(),
      businessId: params.businessId,
      amountToman: amount,
      shebaNumber: cleanSheba,
      status: 'PENDING',
      processedByAdminId: null,
      createdAt: now,
      updatedAt: now,
    }
    getFinanceMemState().payouts.set(payout.id, payout)
    await appendLedgerEntryInMemory({
      businessId: params.businessId,
      transactionId: null,
      entryType: 'PAYOUT_DEBIT',
      amountToman: -amount,
      descriptionFa: `مسدودی بابت درخواست تسویه ${cleanSheba.slice(0, 8)}...`,
    })
    return { payout }
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${params.businessId}`}))`
      const currentBal = await getLedgerBalanceTx(tx, params.businessId)
      if (amount > currentBal) {
        throw new Error('INSUFFICIENT_BALANCE')
      }
      const payout = await tx.payoutRequest.create({
        data: {
          businessId: params.businessId,
          amountToman: amount,
          shebaNumber: cleanSheba,
          status: 'PENDING',
        },
      })
      await tx.ledgerEntry.create({
        data: {
          businessId: params.businessId,
          entryType: 'PAYOUT_DEBIT',
          amountToman: -amount,
          balanceAfterToman: currentBal - amount,
        },
      })
      return payout
    })

    return {
      payout: {
        id: created.id,
        businessId: created.businessId,
        amountToman: created.amountToman,
        shebaNumber: created.shebaNumber,
        status: created.status,
        processedByAdminId: created.processedByAdminId,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      },
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
      return { error: 'مبلغ درخواستی از موجودی قابل تسویه بیشتر است.', status: 400 }
    }
    throw err
  }
}

export async function listPayoutsAndStatsForAdmin() {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const businesses = getTenantMemState().businesses
    const payouts = Array.from(state.payouts.values())
      .map((p) => ({
        ...p,
        businessName: businesses.get(p.businessId)?.name ?? 'کسب‌وکار',
      }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

    const verifiedTx = Array.from(state.transactions.values()).filter(
      (t) => t.status === 'VERIFIED',
    )
    const totalGrossToman = verifiedTx.reduce((a, t) => a + t.amountToman, 0)
    const totalPlatformFee1PctToman = verifiedTx.reduce((a, t) => a + t.platformFeeToman, 0)
    const totalBasePlatformFeeToman = verifiedTx.reduce(
      (a, t) => a + (t.basePlatformFeeToman ?? calculatePlatformFeeToman(t.amountToman)),
      0,
    )
    const totalPlatformFeeDiscountToman = verifiedTx.reduce(
      (a, t) => a + (t.platformFeeDiscountToman ?? 0),
      0,
    )
    const pendingPayoutsCount = payouts.filter((p) => p.status === 'PENDING').length

    return {
      payouts,
      metrics: {
        totalGrossToman,
        totalBasePlatformFeeToman,
        totalPlatformFeeDiscountToman,
        totalPlatformFee1PctToman,
        pendingPayoutsCount,
        verifiedTransactionsCount: verifiedTx.length,
      },
    }
  }

  const [payoutRows, agg] = await Promise.all([
    prisma.payoutRequest.findMany({
      include: { business: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.paymentTransaction.aggregate({
      where: { status: 'VERIFIED' },
      _sum: {
        amountToman: true,
        basePlatformFeeToman: true,
        platformFeeDiscountToman: true,
        platformFeeToman: true,
      },
      _count: { id: true },
    }),
  ])

  const payouts = payoutRows.map((p) => ({
    id: p.id,
    businessId: p.businessId,
    businessName: p.business.name,
    amountToman: p.amountToman,
    shebaNumber: p.shebaNumber,
    status: p.status,
    processedByAdminId: p.processedByAdminId,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }))

  return {
    payouts,
    metrics: {
      totalGrossToman: agg._sum.amountToman ?? 0,
      totalBasePlatformFeeToman:
        agg._sum.basePlatformFeeToman ??
        calculatePlatformFeeToman(agg._sum.amountToman ?? 0),
      totalPlatformFeeDiscountToman: agg._sum.platformFeeDiscountToman ?? 0,
      totalPlatformFee1PctToman: agg._sum.platformFeeToman ?? 0,
      pendingPayoutsCount: payouts.filter((p) => p.status === 'PENDING').length,
      verifiedTransactionsCount: agg._count.id,
    },
  }
}

export async function reviewPayoutForAdmin(params: {
  payoutId: string
  adminId: string
  decision: 'PAID' | 'REJECTED'
}): Promise<{ payout?: PayoutRequestRecord; error?: string; status?: number }> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const payout = state.payouts.get(params.payoutId)
    if (!payout) return { error: 'درخواست تسویه یافت نشد.', status: 404 }
    if (payout.status === 'PAID' || payout.status === 'REJECTED') {
      return { payout }
    }
    const updated: PayoutRequestRecord = {
      ...payout,
      status: params.decision,
      processedByAdminId: params.adminId,
      updatedAt: new Date(),
    }
    state.payouts.set(payout.id, updated)
    if (params.decision === 'REJECTED') {
      await appendLedgerEntryInMemory({
        businessId: payout.businessId,
        transactionId: null,
        entryType: 'MERCHANT_CREDIT',
        amountToman: payout.amountToman,
        descriptionFa: 'بازگشت موجودی بابت رد درخواست تسویه',
      })
    }
    return { payout: updated }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.payoutRequest.findUnique({ where: { id: params.payoutId } })
    if (!existing) return null
    if (existing.status === 'PAID' || existing.status === 'REJECTED') return existing

    const next = await tx.payoutRequest.update({
      where: { id: params.payoutId },
      data: {
        status: params.decision,
        processedByAdminId: params.adminId,
      },
    })

    if (params.decision === 'REJECTED') {
      const currentBal = await getLedgerBalanceTx(tx, existing.businessId)
      await tx.ledgerEntry.create({
        data: {
          businessId: existing.businessId,
          entryType: 'MERCHANT_CREDIT',
          amountToman: existing.amountToman,
          balanceAfterToman: currentBal + existing.amountToman,
        },
      })
    }
    return next
  })

  if (!updated) return { error: 'درخواست تسویه یافت نشد.', status: 404 }
  return {
    payout: {
      id: updated.id,
      businessId: updated.businessId,
      amountToman: updated.amountToman,
      shebaNumber: updated.shebaNumber,
      status: updated.status,
      processedByAdminId: updated.processedByAdminId,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  }
}

// ============================================================
// 3. PAYMENTS (ONLINE & CASH LEDGER + IDEMPOTENT CALLBACKS)
// ============================================================

export async function initiateOnlinePayment(params: {
  bookingId?: string | null
  membershipPlanId?: string | null
  businessId: string
  customerId?: string | null
  customerPhone?: string | null
  gateway?: string
  amountToman: number
  description: string
  callbackUrl: string
}): Promise<{
  transaction: PaymentTransactionRecord
  paymentUrl: string
  mode: string
}> {
  const biz = await getBusinessById(params.businessId)
  const breakdown = calculatePricingBreakdown({
    grossAmountToman: Math.round(params.amountToman),
    feePolicy: biz
      ? {
          platformFeeRateBps: biz.platformFeeRateBps,
          platformFeeExpiresAt: biz.platformFeeExpiresAt,
        }
      : null,
  })
  const gw = resolveConfiguredGateway(params.gateway)
  const gatewayKind: PaymentGatewayKind = gw === 'CASH' ? 'ZARINPAL' : gw

  const gwRes = await initiateGatewayPayment({
    gateway: gatewayKind,
    amountToman: breakdown.netAmountToman,
    description: params.description,
    callbackUrl: params.callbackUrl,
    phoneNumber: params.customerPhone ?? undefined,
  })

  if (!(await isDatabaseReady())) {
    const now = new Date()
    const txRecord: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      bookingId: params.bookingId ?? null,
      membershipPlanId: params.membershipPlanId ?? null,
      businessId: params.businessId,
      customerId: params.customerId ?? null,
      customerPhone: params.customerPhone ?? null,
      gateway: gatewayKind,
      authority: gwRes.authority,
      refId: null,
      amountToman: breakdown.netAmountToman,
      basePlatformFeeToman: breakdown.basePlatformFeeToman,
      platformFeeDiscountToman: breakdown.platformFeeDiscountToman,
      platformFeeToman: breakdown.platformFeeToman,
      merchantNetToman: breakdown.merchantNetToman,
      status: 'INITIATED',
      createdAt: now,
      updatedAt: now,
    }
    getFinanceMemState().transactions.set(txRecord.id, txRecord)
    return { transaction: txRecord, paymentUrl: gwRes.paymentUrl, mode: gwRes.mode }
  }

  const row = await prisma.paymentTransaction.create({
    data: {
      bookingId: params.bookingId ?? null,
      membershipId: params.membershipPlanId ?? null,
      businessId: params.businessId,
      customerId: params.customerId ?? null,
      gateway: gatewayKind,
      authority: gwRes.authority,
      amountToman: breakdown.netAmountToman,
      basePlatformFeeToman: breakdown.basePlatformFeeToman,
      platformFeeDiscountToman: breakdown.platformFeeDiscountToman,
      platformFeeToman: breakdown.platformFeeToman,
      merchantNetToman: breakdown.merchantNetToman,
      status: 'INITIATED',
    },
  })

  return {
    transaction: {
      id: row.id,
      bookingId: row.bookingId,
      membershipPlanId: row.membershipId,
      businessId: row.businessId,
      customerId: row.customerId,
      customerPhone: params.customerPhone ?? null,
      gateway: row.gateway as PaymentGatewayKind,
      authority: row.authority,
      refId: row.refId,
      amountToman: row.amountToman,
      basePlatformFeeToman: row.basePlatformFeeToman,
      platformFeeDiscountToman: row.platformFeeDiscountToman,
      platformFeeToman: row.platformFeeToman,
      merchantNetToman: row.merchantNetToman,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
    paymentUrl: gwRes.paymentUrl,
    mode: gwRes.mode,
  }
}

export async function getPaymentTransactionByAuthority(authority: string) {
  if (!(await isDatabaseReady())) {
    const tx =
      Array.from(getFinanceMemState().transactions.values()).find(
        (t) => t.authority === authority,
      ) ?? null
    if (!tx) return null
    const biz = await getBusinessById(tx.businessId)
    return { transaction: tx, businessName: biz?.name ?? 'کسب‌وکار', businessSlug: biz?.slug ?? '' }
  }

  const row = await prisma.paymentTransaction.findUnique({
    where: { authority },
    include: { business: { select: { name: true, slug: true } } },
  })
  if (!row) return null
  return {
    transaction: {
      id: row.id,
      bookingId: row.bookingId,
      membershipPlanId: row.membershipId,
      businessId: row.businessId,
      customerId: row.customerId,
      gateway: row.gateway as PaymentGatewayKind,
      authority: row.authority,
      refId: row.refId,
      amountToman: row.amountToman,
      basePlatformFeeToman: row.basePlatformFeeToman,
      platformFeeDiscountToman: row.platformFeeDiscountToman,
      platformFeeToman: row.platformFeeToman,
      merchantNetToman: row.merchantNetToman,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    } as PaymentTransactionRecord,
    businessName: row.business.name,
    businessSlug: row.business.slug,
  }
}

export async function verifyPaymentByAuthority(params: {
  authority: string
  status?: string
}): Promise<{
  verified: boolean
  idempotentReplay: boolean
  transaction?: PaymentTransactionRecord
  membership?: CustomerMembershipRecord
  error?: string
  httpStatus?: number
}> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const tx = Array.from(state.transactions.values()).find(
      (t) => t.authority === params.authority,
    )
    if (!tx) {
      return { verified: false, idempotentReplay: false, error: 'تراکنش یافت نشد.', httpStatus: 404 }
    }

    // Strict idempotency: never double-credit ledger if already VERIFIED
    if (tx.status === 'VERIFIED') {
      return { verified: true, idempotentReplay: true, transaction: tx }
    }

    const gwRes = await verifyGatewayPayment({
      gateway: tx.gateway,
      authority: tx.authority,
      amountToman: tx.amountToman,
      status: params.status,
    })

    if (!gwRes.verified) {
      tx.status = 'FAILED'
      tx.updatedAt = new Date()
      state.transactions.set(tx.id, tx)
      await dispatchDomainEvent({
        businessId: tx.businessId,
        actorUserId: tx.customerId ?? 'gateway',
        actorName: tx.customerPhone || 'درگاه پرداخت',
        actorPhone: tx.customerPhone ?? null,
        actorRole: 'CUSTOMER',
        action: 'PAYMENT_FAILED',
        entityType: 'PAYMENT',
        entityId: tx.id,
        summaryFa: `پرداخت ناموفق یا لغوشده (${tx.amountToman.toLocaleString('fa-IR')} تومان · ${tx.gateway})`,
        metadata: {
          businessId: tx.businessId,
          transactionId: tx.id,
          bookingId: tx.bookingId,
          membershipPlanId: tx.membershipPlanId,
          gateway: tx.gateway,
          authority: tx.authority,
          amountToman: tx.amountToman,
        },
      })
      return { verified: false, idempotentReplay: false, transaction: tx, error: 'پرداخت ناموفق یا لغو شد.' }
    }

    tx.status = 'VERIFIED'
    tx.refId = gwRes.refId
    tx.updatedAt = new Date()
    state.transactions.set(tx.id, tx)

    // Append double-entry ledger entries (+gross, -1% fee -> net merchant credit)
    await appendLedgerEntryInMemory({
      businessId: tx.businessId,
      transactionId: tx.id,
      entryType: 'MERCHANT_CREDIT',
      amountToman: tx.amountToman,
      descriptionFa: `پرداخت آنلاین تاییدشده (${tx.authority})`,
    })
    if (tx.platformFeeToman > 0) {
      await appendLedgerEntryInMemory({
        businessId: tx.businessId,
        transactionId: tx.id,
        entryType: 'PLATFORM_FEE_1PCT',
        amountToman: -tx.platformFeeToman,
        descriptionFa: `کسر کارمزد ۱٪ پلتفرم (${tx.authority})`,
      })
    }

    if (tx.bookingId) {
      const booking = getBookingByIdAnyHost(tx.bookingId)
      if (booking) {
        updateBooking(
          booking.id,
          booking.hostId,
          {
            paymentStatus: 'PAID',
          },
          true,
        )
      }
    }

    let createdMembership: CustomerMembershipRecord | undefined
    if (tx.membershipPlanId) {
      createdMembership = await activateMembershipFromPurchase({
        planId: tx.membershipPlanId,
        businessId: tx.businessId,
        customerId: tx.customerId,
        customerPhone: tx.customerPhone || '',
        basePlatformFeeToman: tx.basePlatformFeeToman,
        platformFeeDiscountToman: tx.platformFeeDiscountToman,
        platformFeeToman: tx.platformFeeToman,
      })
    }

    if (tx.customerId) {
      await grantQualifyingReferralReward(tx.customerId)
    }

    await dispatchDomainEvent({
      businessId: tx.businessId,
      actorUserId: tx.customerId ?? 'gateway',
      actorName: tx.customerPhone || 'پرداخت آنلاین',
      actorPhone: tx.customerPhone ?? null,
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_COMPLETED',
      entityType: 'PAYMENT',
      entityId: tx.id,
      summaryFa: `تکمیل پرداخت آنلاین ${tx.amountToman.toLocaleString('fa-IR')} تومان (کد پیگیری ${tx.refId || tx.authority})`,
      metadata: {
        businessId: tx.businessId,
        transactionId: tx.id,
        bookingId: tx.bookingId,
        membershipPlanId: tx.membershipPlanId,
        gateway: tx.gateway,
        authority: tx.authority,
        refId: tx.refId,
        amountToman: tx.amountToman,
        platformFeeToman: tx.platformFeeToman,
        merchantNetToman: tx.merchantNetToman,
      },
    })

    return {
      verified: true,
      idempotentReplay: false,
      transaction: tx,
      membership: createdMembership,
    }
  }

  // PostgreSQL transactional verification + idempotency
  const existing = await prisma.paymentTransaction.findUnique({
    where: { authority: params.authority },
  })
  if (!existing) {
    return { verified: false, idempotentReplay: false, error: 'تراکنش یافت نشد.', httpStatus: 404 }
  }
  if (existing.status === 'VERIFIED') {
    return {
      verified: true,
      idempotentReplay: true,
      transaction: {
        id: existing.id,
        bookingId: existing.bookingId,
        membershipPlanId: existing.membershipId,
        businessId: existing.businessId,
        customerId: existing.customerId,
        gateway: existing.gateway as PaymentGatewayKind,
        authority: existing.authority,
        refId: existing.refId,
        amountToman: existing.amountToman,
        basePlatformFeeToman: existing.basePlatformFeeToman,
        platformFeeDiscountToman: existing.platformFeeDiscountToman,
        platformFeeToman: existing.platformFeeToman,
        merchantNetToman: existing.merchantNetToman,
        status: existing.status,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      },
    }
  }

  const gwRes = await verifyGatewayPayment({
    gateway: existing.gateway as PaymentGatewayKind,
    authority: existing.authority,
    amountToman: existing.amountToman,
    status: params.status,
  })

  if (!gwRes.verified) {
    const failed = await prisma.paymentTransaction.update({
      where: { id: existing.id },
      data: { status: 'FAILED' },
    })
    await dispatchDomainEvent({
      businessId: failed.businessId,
      actorUserId: failed.customerId ?? 'gateway',
      actorName: 'درگاه پرداخت',
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_FAILED',
      entityType: 'PAYMENT',
      entityId: failed.id,
      summaryFa: `پرداخت ناموفق یا لغوشده (${failed.amountToman.toLocaleString('fa-IR')} تومان · ${failed.gateway})`,
      metadata: {
        businessId: failed.businessId,
        transactionId: failed.id,
        bookingId: failed.bookingId,
        membershipPlanId: failed.membershipId,
        gateway: failed.gateway,
        authority: failed.authority,
        amountToman: failed.amountToman,
      },
    })
    return {
      verified: false,
      idempotentReplay: false,
      error: 'پرداخت ناموفق یا لغو شد.',
      transaction: {
        id: failed.id,
        bookingId: failed.bookingId,
        membershipPlanId: failed.membershipId,
        businessId: failed.businessId,
        customerId: failed.customerId,
        gateway: failed.gateway as PaymentGatewayKind,
        authority: failed.authority,
        refId: failed.refId,
        amountToman: failed.amountToman,
        basePlatformFeeToman: failed.basePlatformFeeToman,
        platformFeeDiscountToman: failed.platformFeeDiscountToman,
        platformFeeToman: failed.platformFeeToman,
        merchantNetToman: failed.merchantNetToman,
        status: failed.status,
        createdAt: failed.createdAt,
        updatedAt: failed.updatedAt,
      },
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.paymentTransaction.findUnique({ where: { id: existing.id } })
    if (!current || current.status === 'VERIFIED') {
      return { replay: true as const, txRow: current }
    }

    const updatedTx = await tx.paymentTransaction.update({
      where: { id: existing.id },
      data: { status: 'VERIFIED', refId: gwRes.refId },
    })

    const bal0 = await getLedgerBalanceTx(tx, existing.businessId)
    const bal1 = bal0 + existing.amountToman
    await tx.ledgerEntry.create({
      data: {
        businessId: existing.businessId,
        transactionId: existing.id,
        entryType: 'MERCHANT_CREDIT',
        amountToman: existing.amountToman,
        balanceAfterToman: bal1,
      },
    })
    if (existing.platformFeeToman > 0) {
      await tx.ledgerEntry.create({
        data: {
          businessId: existing.businessId,
          transactionId: existing.id,
          entryType: 'PLATFORM_FEE_1PCT',
          amountToman: -existing.platformFeeToman,
          balanceAfterToman: bal1 - existing.platformFeeToman,
        },
      })
    }

    if (existing.bookingId) {
      await tx.booking.update({
        where: { id: existing.bookingId },
        data: { paymentStatus: 'PAID' },
      })
    }

    return { replay: false as const, txRow: updatedTx }
  })

  if (existing.bookingId) {
    const memBooking = getBookingByIdAnyHost(existing.bookingId)
    if (memBooking) {
      updateBooking(memBooking.id, memBooking.hostId, { paymentStatus: 'PAID' }, true)
    }
  }

  let membership: CustomerMembershipRecord | undefined
  if (!result.replay && existing.membershipId && existing.customerId) {
    membership = await activateMembershipFromPurchase({
      planId: existing.membershipId,
      businessId: existing.businessId,
      customerId: existing.customerId,
      customerPhone: '',
      basePlatformFeeToman: existing.basePlatformFeeToman,
      platformFeeDiscountToman: existing.platformFeeDiscountToman,
      platformFeeToman: existing.platformFeeToman,
    })
  }

  if (!result.replay && existing.customerId) {
    await grantQualifyingReferralReward(existing.customerId)
  }

  const row = result.txRow ?? existing
  if (!result.replay) {
    await dispatchDomainEvent({
      businessId: row.businessId,
      actorUserId: row.customerId ?? 'gateway',
      actorName: 'پرداخت آنلاین',
      actorRole: 'CUSTOMER',
      action: 'PAYMENT_COMPLETED',
      entityType: 'PAYMENT',
      entityId: row.id,
      summaryFa: `تکمیل پرداخت آنلاین ${row.amountToman.toLocaleString('fa-IR')} تومان (کد پیگیری ${row.refId || row.authority})`,
      metadata: {
        businessId: row.businessId,
        transactionId: row.id,
        bookingId: row.bookingId,
        membershipPlanId: row.membershipId,
        gateway: row.gateway,
        authority: row.authority,
        refId: row.refId,
        amountToman: row.amountToman,
        platformFeeToman: row.platformFeeToman,
        merchantNetToman: row.merchantNetToman,
      },
    })
  }

  return {
    verified: true,
    idempotentReplay: result.replay,
    membership,
    transaction: {
      id: row.id,
      bookingId: row.bookingId,
      membershipPlanId: row.membershipId,
      businessId: row.businessId,
      customerId: row.customerId,
      gateway: row.gateway as PaymentGatewayKind,
      authority: row.authority,
      refId: row.refId,
      amountToman: row.amountToman,
      basePlatformFeeToman: row.basePlatformFeeToman,
      platformFeeDiscountToman: row.platformFeeDiscountToman,
      platformFeeToman: row.platformFeeToman,
      merchantNetToman: row.merchantNetToman,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function deleteMembershipPlanForBusiness(
  planId: string,
  userId: string,
): Promise<{ deleted?: boolean; businessId?: string; nameFa?: string; error?: string; status?: number }> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const existing = state.membershipPlans.get(planId)
    if (!existing) return { error: 'پلن عضویت یافت نشد.', status: 404 }
    const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
    if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }
    const hasActive = Array.from(state.customerMemberships.values()).some(
      (m) => m.planId === planId && m.status === 'ACTIVE',
    )
    if (hasActive) {
      return {
        error: 'این پلن دارای عضو فعال است؛ به‌جای حذف، آن را غیرفعال کنید.',
        status: 409,
      }
    }
    state.membershipPlans.delete(planId)
    return { deleted: true, businessId: existing.businessId, nameFa: existing.nameFa }
  }

  const existing = await prisma.membershipPlan.findUnique({ where: { id: planId } })
  if (!existing) return { error: 'پلن عضویت یافت نشد.', status: 404 }
  const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }
  const activeCount = await prisma.customerMembership.count({
    where: { planId, status: 'ACTIVE' },
  })
  if (activeCount > 0) {
    return {
      error: 'این پلن دارای عضو فعال است؛ به‌جای حذف، آن را غیرفعال کنید.',
      status: 409,
    }
  }
  await prisma.membershipPlan.delete({ where: { id: planId } })
  return { deleted: true, businessId: existing.businessId, nameFa: existing.nameFa }
}

export async function recordCashFeeForBooking(params: {
  bookingId: string
  businessId: string
  netAmountToman: number
  customerId?: string | null
  customerPhone?: string | null
}): Promise<void> {
  if (params.netAmountToman <= 0) return
  const biz = await getBusinessById(params.businessId)
  const feeInfo = calculatePlatformFeeBreakdown(
    params.netAmountToman,
    biz
      ? {
          platformFeeRateBps: biz.platformFeeRateBps,
          platformFeeExpiresAt: biz.platformFeeExpiresAt,
        }
      : null,
  )
  const fee = feeInfo.platformFeeToman
  const authority = `CASH-${params.bookingId}`

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const dup = Array.from(state.transactions.values()).find((t) => t.authority === authority)
    if (dup) return

    const now = new Date()
    const txId = crypto.randomUUID()
    state.transactions.set(txId, {
      id: txId,
      bookingId: params.bookingId,
      membershipPlanId: null,
      businessId: params.businessId,
      customerId: params.customerId ?? null,
      customerPhone: params.customerPhone ?? null,
      gateway: 'CASH',
      authority,
      refId: authority,
      amountToman: params.netAmountToman,
      basePlatformFeeToman: feeInfo.basePlatformFeeToman,
      platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
      platformFeeToman: fee,
      merchantNetToman: params.netAmountToman - fee,
      status: 'VERIFIED',
      createdAt: now,
      updatedAt: now,
    })

    if (fee > 0) {
      await appendLedgerEntryInMemory({
        businessId: params.businessId,
        transactionId: txId,
        entryType: 'CASH_FEE_OWED',
        amountToman: -fee,
        descriptionFa: `کارمزد پلتفرم نوبت نقدی (${params.bookingId.slice(0, 8)})`,
      })
    }
    return
  }

  const existing = await prisma.paymentTransaction.findUnique({ where: { authority } })
  if (existing) return

  await prisma.$transaction(async (tx) => {
    const created = await tx.paymentTransaction.create({
      data: {
        bookingId: params.bookingId,
        businessId: params.businessId,
        customerId: params.customerId ?? null,
        gateway: 'CASH',
        authority,
        refId: authority,
        amountToman: params.netAmountToman,
        basePlatformFeeToman: feeInfo.basePlatformFeeToman,
        platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
        platformFeeToman: fee,
        merchantNetToman: params.netAmountToman - fee,
        status: 'VERIFIED',
      },
    })
    if (fee > 0) {
      const currentBal = await getLedgerBalanceTx(tx, params.businessId)
      await tx.ledgerEntry.create({
        data: {
          businessId: params.businessId,
          transactionId: created.id,
          entryType: 'CASH_FEE_OWED',
          amountToman: -fee,
          balanceAfterToman: currentBal - fee,
        },
      })
    }
  })
}

export async function recordCashFeeForMembership(params: {
  membershipId: string
  membershipPlanId: string
  businessId: string
  amountToman: number
  customerId?: string | null
  customerPhone?: string | null
}): Promise<void> {
  if (params.amountToman <= 0) return
  const biz = await getBusinessById(params.businessId)
  const feeInfo = calculatePlatformFeeBreakdown(
    params.amountToman,
    biz
      ? {
          platformFeeRateBps: biz.platformFeeRateBps,
          platformFeeExpiresAt: biz.platformFeeExpiresAt,
        }
      : null,
  )
  const fee = feeInfo.platformFeeToman
  const authority = `CASH-MEM-${params.membershipId}`

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const dup = Array.from(state.transactions.values()).find((t) => t.authority === authority)
    if (dup) return

    const now = new Date()
    const txId = crypto.randomUUID()
    state.transactions.set(txId, {
      id: txId,
      bookingId: null,
      membershipPlanId: params.membershipPlanId,
      businessId: params.businessId,
      customerId: params.customerId ?? null,
      customerPhone: params.customerPhone ?? null,
      gateway: 'CASH',
      authority,
      refId: authority,
      amountToman: params.amountToman,
      basePlatformFeeToman: feeInfo.basePlatformFeeToman,
      platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
      platformFeeToman: fee,
      merchantNetToman: params.amountToman - fee,
      status: 'VERIFIED',
      createdAt: now,
      updatedAt: now,
    })

    if (fee > 0) {
      await appendLedgerEntryInMemory({
        businessId: params.businessId,
        transactionId: txId,
        entryType: 'CASH_FEE_OWED',
        amountToman: -fee,
        descriptionFa: `کارمزد پلتفرم اشتراک نقدی باشگاه (${params.membershipId.slice(0, 8)})`,
      })
    }
    return
  }

  const existing = await prisma.paymentTransaction.findUnique({ where: { authority } })
  if (existing) return

  await prisma.$transaction(async (tx) => {
    const created = await tx.paymentTransaction.create({
      data: {
        membershipId: params.membershipPlanId,
        businessId: params.businessId,
        customerId: params.customerId ?? null,
        gateway: 'CASH',
        authority,
        refId: authority,
        amountToman: params.amountToman,
        basePlatformFeeToman: feeInfo.basePlatformFeeToman,
        platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
        platformFeeToman: fee,
        merchantNetToman: params.amountToman - fee,
        status: 'VERIFIED',
      },
    })
    if (fee > 0) {
      const currentBal = await getLedgerBalanceTx(tx, params.businessId)
      await tx.ledgerEntry.create({
        data: {
          businessId: params.businessId,
          transactionId: created.id,
          entryType: 'CASH_FEE_OWED',
          amountToman: -fee,
          balanceAfterToman: currentBal - fee,
        },
      })
    }
  })
}

// ============================================================
// 4. GYM / CLUB MEMBERSHIPS
// ============================================================

export async function listMembershipPlansForBusiness(
  businessId: string,
  activeOnly = false,
): Promise<MembershipPlanRecord[]> {
  if (!(await isDatabaseReady())) {
    return Array.from(getFinanceMemState().membershipPlans.values())
      .filter((p) => p.businessId === businessId && (!activeOnly || p.isActive))
      .sort((a, b) => a.priceToman - b.priceToman)
  }

  const rows = await prisma.membershipPlan.findMany({
    where: { businessId, ...(activeOnly ? { isActive: true } : {}) },
    orderBy: { priceToman: 'asc' },
  })
  return rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    branchId: r.branchId,
    nameFa: r.nameFa,
    billingCycle: r.billingCycle as BillingCycleKind,
    durationDays: r.durationDays,
    sessionCredits: r.sessionCredits,
    priceToman: r.priceToman,
    isActive: r.isActive,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }))
}

export async function createMembershipPlanForBusiness(
  businessId: string,
  userId: string,
  input: {
    branchId?: string | null
    nameFa: string
    billingCycle: BillingCycleKind
    durationDays: number
    sessionCredits?: number | null
    priceToman: number
  },
): Promise<{ plan?: MembershipPlanRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }

  if (!(await isDatabaseReady())) {
    if (input.branchId) {
      const br = getTenantMemState().branches.get(input.branchId)
      if (!br || br.businessId !== businessId) {
        return { error: 'شعبهٔ انتخاب‌شده متعلق به این کسب‌وکار نیست.', status: 400 }
      }
    }
    const now = new Date()
    const plan: MembershipPlanRecord = {
      id: crypto.randomUUID(),
      businessId,
      branchId: input.branchId ?? null,
      nameFa: input.nameFa.trim(),
      billingCycle: input.billingCycle,
      durationDays: Math.max(1, Math.round(input.durationDays)),
      sessionCredits:
        input.billingCycle === 'SESSION_PACK'
          ? Math.max(1, Math.round(input.sessionCredits ?? 10))
          : null,
      priceToman: Math.max(0, Math.round(input.priceToman)),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }
    getFinanceMemState().membershipPlans.set(plan.id, plan)
    return { plan }
  }

  if (input.branchId) {
    const br = await prisma.branch.findUnique({
      where: { id: input.branchId },
      select: { businessId: true },
    })
    if (!br || br.businessId !== businessId) {
      return { error: 'شعبهٔ انتخاب‌شده متعلق به این کسب‌وکار نیست.', status: 400 }
    }
  }

  const row = await prisma.membershipPlan.create({
    data: {
      businessId,
      branchId: input.branchId ?? null,
      nameFa: input.nameFa.trim(),
      billingCycle: input.billingCycle,
      durationDays: Math.max(1, Math.round(input.durationDays)),
      sessionCredits:
        input.billingCycle === 'SESSION_PACK'
          ? Math.max(1, Math.round(input.sessionCredits ?? 10))
          : null,
      priceToman: Math.max(0, Math.round(input.priceToman)),
      isActive: true,
    },
  })
  return {
    plan: {
      id: row.id,
      businessId: row.businessId,
      branchId: row.branchId,
      nameFa: row.nameFa,
      billingCycle: row.billingCycle as BillingCycleKind,
      durationDays: row.durationDays,
      sessionCredits: row.sessionCredits,
      priceToman: row.priceToman,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function updateMembershipPlanForBusiness(
  planId: string,
  userId: string,
  patch: Partial<{ isActive: boolean; priceToman: number }>,
): Promise<{ plan?: MembershipPlanRecord; error?: string; status?: number }> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const existing = state.membershipPlans.get(planId)
    if (!existing) return { error: 'پلن عضویت یافت نشد.', status: 404 }
    const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
    if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }
    const updated = { ...existing, ...patch, updatedAt: new Date() }
    state.membershipPlans.set(planId, updated)
    return { plan: updated }
  }

  const existing = await prisma.membershipPlan.findUnique({ where: { id: planId } })
  if (!existing) return { error: 'پلن عضویت یافت نشد.', status: 404 }
  const member = await requireBusinessRole(existing.businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) return { error: 'دسترسی غیرمجاز.', status: 403 }

  const row = await prisma.membershipPlan.update({
    where: { id: planId },
    data: {
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.priceToman !== undefined ? { priceToman: Math.round(patch.priceToman) } : {}),
    },
  })
  return {
    plan: {
      id: row.id,
      businessId: row.businessId,
      branchId: row.branchId,
      nameFa: row.nameFa,
      billingCycle: row.billingCycle as BillingCycleKind,
      durationDays: row.durationDays,
      sessionCredits: row.sessionCredits,
      priceToman: row.priceToman,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function activateMembershipFromPurchase(params: {
  planId: string
  businessId: string
  customerId: string | null
  customerPhone: string
  basePlatformFeeToman?: number
  platformFeeDiscountToman?: number
  platformFeeToman?: number
}): Promise<CustomerMembershipRecord | undefined> {
  const now = new Date()
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const plan = state.membershipPlans.get(params.planId)
    if (!plan) return undefined
    const biz = await getBusinessById(params.businessId)
    const feeInfo =
      params.platformFeeToman !== undefined
        ? {
            basePlatformFeeToman:
              params.basePlatformFeeToman ?? calculatePlatformFeeToman(plan.priceToman),
            platformFeeDiscountToman: params.platformFeeDiscountToman ?? 0,
            platformFeeToman: params.platformFeeToman,
          }
        : calculatePlatformFeeBreakdown(
            plan.priceToman,
            biz
              ? {
                  platformFeeRateBps: biz.platformFeeRateBps,
                  platformFeeExpiresAt: biz.platformFeeExpiresAt,
                }
              : null,
          )
    const expiresAt = new Date(now.getTime() + plan.durationDays * 86400 * 1000)
    const membership: CustomerMembershipRecord = {
      id: crypto.randomUUID(),
      planId: plan.id,
      planNameFa: plan.nameFa,
      billingCycle: plan.billingCycle,
      customerId: params.customerId,
      customerPhone: normalizePhoneSimple(params.customerPhone),
      businessId: params.businessId,
      businessName: biz?.name,
      remainingCredits: plan.sessionCredits,
      startsAt: now,
      expiresAt,
      status: 'ACTIVE',
      basePlatformFeeToman: feeInfo.basePlatformFeeToman,
      platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
      platformFeeToman: feeInfo.platformFeeToman,
      createdAt: now,
      updatedAt: now,
    }
    state.customerMemberships.set(membership.id, membership)
    return membership
  }

  if (!params.customerId) return undefined
  const plan = await prisma.membershipPlan.findUnique({
    where: { id: params.planId },
    include: {
      business: {
        select: { name: true, platformFeeRateBps: true, platformFeeExpiresAt: true },
      },
    },
  })
  if (!plan) return undefined
  const feeInfo =
    params.platformFeeToman !== undefined
      ? {
          basePlatformFeeToman:
            params.basePlatformFeeToman ?? calculatePlatformFeeToman(plan.priceToman),
          platformFeeDiscountToman: params.platformFeeDiscountToman ?? 0,
          platformFeeToman: params.platformFeeToman,
        }
      : calculatePlatformFeeBreakdown(plan.priceToman, {
          platformFeeRateBps: plan.business.platformFeeRateBps,
          platformFeeExpiresAt: plan.business.platformFeeExpiresAt,
        })
  const expiresAt = new Date(now.getTime() + plan.durationDays * 86400 * 1000)
  const row = await prisma.customerMembership.create({
    data: {
      planId: plan.id,
      customerId: params.customerId,
      businessId: params.businessId,
      remainingCredits: plan.sessionCredits,
      startsAt: now,
      expiresAt,
      status: 'ACTIVE',
      basePlatformFeeToman: feeInfo.basePlatformFeeToman,
      platformFeeDiscountToman: feeInfo.platformFeeDiscountToman,
      platformFeeToman: feeInfo.platformFeeToman,
    },
  })
  return {
    id: row.id,
    planId: row.planId,
    planNameFa: plan.nameFa,
    billingCycle: plan.billingCycle as BillingCycleKind,
    customerId: row.customerId,
    businessId: row.businessId,
    businessName: plan.business.name,
    remainingCredits: row.remainingCredits,
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    status: row.status,
    basePlatformFeeToman: row.basePlatformFeeToman,
    platformFeeDiscountToman: row.platformFeeDiscountToman,
    platformFeeToman: row.platformFeeToman,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function listCustomerMemberships(params: {
  customerId?: string | null
  customerPhone?: string | null
  businessId?: string | null
}): Promise<CustomerMembershipRecord[]> {
  const now = new Date()
  const cleanPhone = normalizePhoneSimple(params.customerPhone)

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    return Array.from(state.customerMemberships.values())
      .filter((m) => {
        if (m.status !== 'ACTIVE' || m.expiresAt <= now) return false
        if (m.remainingCredits !== null && m.remainingCredits <= 0) return false
        if (params.businessId && m.businessId !== params.businessId) return false
        const matchUser = Boolean(params.customerId && m.customerId === params.customerId)
        const matchPhone = Boolean(cleanPhone && m.customerPhone === cleanPhone)
        return matchUser || matchPhone
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }

  if (!params.customerId) return []
  const rows = await prisma.customerMembership.findMany({
    where: {
      customerId: params.customerId,
      ...(params.businessId ? { businessId: params.businessId } : {}),
      status: 'ACTIVE',
      expiresAt: { gt: now },
    },
    include: {
      plan: { select: { nameFa: true, billingCycle: true } },
      business: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return rows
    .filter((r) => r.remainingCredits === null || r.remainingCredits > 0)
    .map((r) => ({
      id: r.id,
      planId: r.planId,
      planNameFa: r.plan.nameFa,
      billingCycle: r.plan.billingCycle as BillingCycleKind,
      customerId: r.customerId,
      businessId: r.businessId,
      businessName: r.business.name,
      remainingCredits: r.remainingCredits,
      startsAt: r.startsAt,
      expiresAt: r.expiresAt,
      status: r.status,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }))
}

export async function consumeMembershipCredit(params: {
  customerMembershipId: string
  businessId: string
  customerId?: string | null
  customerPhone?: string | null
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date()
  const cleanPhone = normalizePhoneSimple(params.customerPhone)

  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const m = state.customerMemberships.get(params.customerMembershipId)
    if (!m || m.businessId !== params.businessId || m.status !== 'ACTIVE' || m.expiresAt <= now) {
      return { ok: false, error: 'اشتراک باشگاه معتبر یا فعال نیست.' }
    }
    const owns =
      (params.customerId && m.customerId === params.customerId) ||
      (cleanPhone && m.customerPhone === cleanPhone)
    if (!owns) {
      return { ok: false, error: 'این اشتراک متعلق به شما نیست.' }
    }
    if (m.remainingCredits !== null) {
      if (m.remainingCredits <= 0) {
        return { ok: false, error: 'اعتبار جلسات این بسته به پایان رسیده است.' }
      }
      m.remainingCredits -= 1
      m.updatedAt = now
      state.customerMemberships.set(m.id, m)
    }
    return { ok: true }
  }

  const m = await prisma.customerMembership.findUnique({
    where: { id: params.customerMembershipId },
  })
  if (!m || m.businessId !== params.businessId || m.status !== 'ACTIVE' || m.expiresAt <= now) {
    return { ok: false, error: 'اشتراک باشگاه معتبر یا فعال نیست.' }
  }
  if (params.customerId && m.customerId !== params.customerId) {
    return { ok: false, error: 'این اشتراک متعلق به شما نیست.' }
  }
  if (m.remainingCredits !== null) {
    if (m.remainingCredits <= 0) {
      return { ok: false, error: 'اعتبار جلسات این بسته به پایان رسیده است.' }
    }
    await prisma.customerMembership.update({
      where: { id: m.id },
      data: { remainingCredits: { decrement: 1 } },
    })
  }
  return { ok: true }
}

export async function refundMembershipCredit(customerMembershipId: string): Promise<void> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const m = state.customerMemberships.get(customerMembershipId)
    if (m && m.remainingCredits !== null) {
      m.remainingCredits += 1
      m.updatedAt = new Date()
      state.customerMemberships.set(m.id, m)
    }
    return
  }

  const m = await prisma.customerMembership.findUnique({
    where: { id: customerMembershipId },
    select: { id: true, remainingCredits: true },
  })
  if (m && m.remainingCredits !== null) {
    await prisma.customerMembership.update({
      where: { id: m.id },
      data: { remainingCredits: { increment: 1 } },
    })
  }
}

// ============================================================
// 5. REFERRAL PROGRAM
// ============================================================

export async function getUserReferralSummary(userId: string) {
  if (!(await isDatabaseReady())) {
    let user = findUserByIdInMemory(userId)
    const code = user?.referralCode || generateReferralCode(userId)
    if (user && !user.referralCode) {
      user = updateUserInMemory(userId, { referralCode: code })
    }
    const rewards = Array.from(getFinanceMemState().referralRewards.values())
      .filter((r) => r.referrerUserId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const invitedCount = listAllUsersInMemory().filter(
      (u) => u.referredByUserId === userId,
    ).length
    const grantedValueToman = rewards
      .filter((r) => r.status === 'GRANTED' && r.rewardType === 'WALLET_CREDIT')
      .reduce((acc, r) => acc + r.rewardValue, 0)

    return {
      referralCode: code,
      alreadyReferred: Boolean(user?.referredByUserId),
      rewards,
      stats: {
        invitedCount,
        pendingCount: rewards.filter((r) => r.status === 'PENDING').length,
        grantedCount: rewards.filter((r) => r.status === 'GRANTED').length,
        grantedValueToman,
      },
    }
  }

  let user = await prisma.user.findUnique({ where: { id: userId } })
  let code = user?.referralCode
  if (user && !code) {
    code = generateReferralCode(user.id)
    user = await prisma.user.update({
      where: { id: user.id },
      data: { referralCode: code },
    })
  }
  const [rewardsRows, invitedCount] = await Promise.all([
    prisma.referralReward.findMany({
      where: { referrerUserId: userId },
      include: { referredUser: { select: { phoneNumber: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.user.count({ where: { referredByUserId: userId } }),
  ])

  const rewards: ReferralRewardRecord[] = rewardsRows.map((r) => ({
    id: r.id,
    referrerUserId: r.referrerUserId,
    referredUserId: r.referredUserId,
    referredPhoneMasked: r.referredUser.phoneNumber.slice(0, 7) + '****',
    triggerEvent: r.triggerEvent,
    rewardType: r.rewardType,
    rewardValue: r.rewardValue,
    status: r.status,
    createdAt: r.createdAt,
    grantedAt: r.grantedAt,
  }))

  return {
    referralCode: code || generateReferralCode(userId),
    alreadyReferred: Boolean(user?.referredByUserId),
    rewards,
    stats: {
      invitedCount,
      pendingCount: rewards.filter((r) => r.status === 'PENDING').length,
      grantedCount: rewards.filter((r) => r.status === 'GRANTED').length,
      grantedValueToman: rewards
        .filter((r) => r.status === 'GRANTED' && r.rewardType === 'WALLET_CREDIT')
        .reduce((acc, r) => acc + r.rewardValue, 0),
    },
  }
}

export async function applyReferralCode(params: {
  userId: string
  referralCode: string
}): Promise<{ ok: boolean; error?: string; status?: number }> {
  const cleanCode = params.referralCode.trim().toUpperCase().replace(/\s+/g, '')
  if (!cleanCode) {
    return { ok: false, error: 'کد معرفی معتبر نیست.', status: 400 }
  }

  if (!(await isDatabaseReady())) {
    const current = findUserByIdInMemory(params.userId)
    if (!current) return { ok: false, error: 'کاربر یافت نشد.', status: 404 }
    if (current.referredByUserId) {
      return { ok: false, error: 'قبلاً یک کد معرفی روی حساب شما ثبت شده است.', status: 409 }
    }
    const referrer = findUserByReferralCodeInMemory(cleanCode)
    if (!referrer) {
      return { ok: false, error: 'کد معرفی یافت نشد.', status: 404 }
    }
    if (referrer.id === current.id) {
      return { ok: false, error: 'امکان استفاده از کد معرفی خودتان وجود ندارد.', status: 400 }
    }
    updateUserInMemory(current.id, { referredByUserId: referrer.id })
    const reward: ReferralRewardRecord = {
      id: crypto.randomUUID(),
      referrerUserId: referrer.id,
      referredUserId: current.id,
      referredPhoneMasked: current.phoneNumber.slice(0, 7) + '****',
      triggerEvent: 'FIRST_PAID_BOOKING',
      rewardType: 'WALLET_CREDIT',
      rewardValue: 50000,
      status: 'PENDING',
      createdAt: new Date(),
      grantedAt: null,
    }
    getFinanceMemState().referralRewards.set(reward.id, reward)
    return { ok: true }
  }

  const current = await prisma.user.findUnique({ where: { id: params.userId } })
  if (!current) return { ok: false, error: 'کاربر یافت نشد.', status: 404 }
  if (current.referredByUserId) {
    return { ok: false, error: 'قبلاً یک کد معرفی روی حساب شما ثبت شده است.', status: 409 }
  }
  const referrer = await prisma.user.findUnique({ where: { referralCode: cleanCode } })
  if (!referrer) return { ok: false, error: 'کد معرفی یافت نشد.', status: 404 }
  if (referrer.id === current.id) {
    return { ok: false, error: 'امکان استفاده از کد معرفی خودتان وجود ندارد.', status: 400 }
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: current.id },
      data: { referredByUserId: referrer.id },
    }),
    prisma.referralReward.create({
      data: {
        referrerUserId: referrer.id,
        referredUserId: current.id,
        triggerEvent: 'FIRST_PAID_BOOKING',
        rewardType: 'WALLET_CREDIT',
        rewardValue: 50000,
        status: 'PENDING',
      },
    }),
  ])
  return { ok: true }
}

export async function grantQualifyingReferralReward(referredUserId: string): Promise<void> {
  if (!(await isDatabaseReady())) {
    const state = getFinanceMemState()
    const pending = Array.from(state.referralRewards.values()).filter(
      (r) => r.referredUserId === referredUserId && r.status === 'PENDING',
    )
    for (const r of pending) {
      r.status = 'GRANTED'
      r.grantedAt = new Date()
      state.referralRewards.set(r.id, r)
      const referrerBusinesses = await listBusinessesForUser(r.referrerUserId)
      if (referrerBusinesses.length > 0 && r.rewardType === 'WALLET_CREDIT') {
        await appendLedgerEntryInMemory({
          businessId: referrerBusinesses[0].id,
          transactionId: null,
          entryType: 'REFERRAL_BONUS',
          amountToman: r.rewardValue,
          descriptionFa: 'پاداش معرفی دوستان',
        })
      }
    }
    return
  }

  const pending = await prisma.referralReward.findMany({
    where: { referredUserId, status: 'PENDING' },
  })
  for (const r of pending) {
    await prisma.referralReward.update({
      where: { id: r.id },
      data: { status: 'GRANTED', grantedAt: new Date() },
    })
    const biz = await prisma.business.findFirst({
      where: { ownerId: r.referrerUserId },
      select: { id: true },
    })
    if (biz && r.rewardType === 'WALLET_CREDIT') {
      const currentBal = await getLedgerBalanceTx(prisma, biz.id)
      await prisma.ledgerEntry.create({
        data: {
          businessId: biz.id,
          entryType: 'REFERRAL_BONUS',
          amountToman: r.rewardValue,
          balanceAfterToman: currentBal + r.rewardValue,
        },
      })
    }
  }
}

// ============================================================
// 6. BUSINESS & PER-STAFF ANALYTICS REPORT
// ============================================================

export async function getBusinessAnalyticsReport(params: {
  businessId: string
  userId: string
  fromDate?: Date | null
  toDate?: Date | null
  branchId?: string | null
  staffMemberId?: string | null
}) {
  const member = await requireBusinessRole(params.businessId, params.userId, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!member) {
    return { error: 'دسترسی غیرمجاز به گزارش‌ها.', status: 403 as const }
  }

  const scope = resolveEffectiveBranchScope(member, params.branchId)
  if (!scope.allowed) {
    return { error: 'شما فقط به گزارش شعبهٔ تحت مدیریت خود دسترسی دارید.', status: 403 as const }
  }
  params = { ...params, branchId: scope.branchId }

  const services = await listServicesForHost('', params.businessId)
  const priceByService = new Map(services.map((s) => [s.id, s.priceToman]))

  let bookingRows: Array<{
    id: string
    eventTypeId: string
    eventTitle: string
    branchId: string | null
    staffMemberId: string | null
    staffName: string | null
    attendeeName: string
    attendeePhone: string
    startTime: Date
    jalaliDateFa: string
    status: string
    paymentMethod: string
    paymentStatus: string
    grossAmountToman: number
    discountAmountToman: number
    netAmountToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFeeToman: number
  }> = []

  if (!(await isDatabaseReady())) {
    bookingRows = listAllBookingsInMemory()
      .filter((b) => {
        if (b.businessId !== params.businessId) return false
        if (params.branchId && b.branchId !== params.branchId) return false
        if (params.staffMemberId && b.staffMemberId !== params.staffMemberId) return false
        if (params.fromDate && b.startTime < params.fromDate) return false
        if (params.toDate && b.startTime > params.toDate) return false
        return true
      })
      .map((b) => {
        const fallbackGross = priceByService.get(b.eventTypeId) ?? 0
        const net = b.netAmountToman ?? fallbackGross
        const defaultBaseFee = calculatePlatformFeeToman(net)
        const netFee = b.platformFeeToman ?? defaultBaseFee
        const baseFee = b.basePlatformFeeToman ?? defaultBaseFee
        const feeDiscount =
          b.platformFeeDiscountToman ?? Math.max(0, baseFee - netFee)
        return {
          id: b.id,
          eventTypeId: b.eventTypeId,
          eventTitle: b.eventTitle,
          branchId: b.branchId ?? null,
          staffMemberId: b.staffMemberId ?? null,
          staffName: b.staffName ?? null,
          attendeeName: b.attendeeName,
          attendeePhone: b.attendeePhone,
          startTime: b.startTime,
          jalaliDateFa: b.jalaliDateFa,
          status: b.status,
          paymentMethod: b.paymentMethod || (net > 0 ? 'CASH' : 'FREE'),
          paymentStatus: b.paymentStatus || 'UNPAID',
          grossAmountToman: b.grossAmountToman ?? fallbackGross,
          discountAmountToman: b.discountAmountToman ?? 0,
          netAmountToman: net,
          basePlatformFeeToman: baseFee,
          platformFeeDiscountToman: feeDiscount,
          platformFeeToman: netFee,
        }
      })
  } else {
    const dbRows = await prisma.booking.findMany({
      where: {
        businessId: params.businessId,
        ...(params.branchId ? { branchId: params.branchId } : {}),
        ...(params.staffMemberId ? { staffMemberId: params.staffMemberId } : {}),
        ...(params.fromDate || params.toDate
          ? {
              startTime: {
                ...(params.fromDate ? { gte: params.fromDate } : {}),
                ...(params.toDate ? { lte: params.toDate } : {}),
              },
            }
          : {}),
      },
      include: {
        eventType: { select: { title: true, titleFa: true, priceToman: true } },
        staffMember: { select: { displayName: true } },
      },
      orderBy: { startTime: 'desc' },
    })

    bookingRows = dbRows.map((b) => {
      const gross = b.grossAmountToman || b.eventType?.priceToman || 0
      const net = b.netAmountToman || Math.max(0, gross - b.discountAmountToman)
      const defaultBaseFee = calculatePlatformFeeToman(net)
      const baseFee = b.basePlatformFeeToman || defaultBaseFee
      const netFee =
        b.platformFeeDiscountToman > 0 || b.basePlatformFeeToman > 0
          ? b.platformFeeToman
          : b.platformFeeToman || defaultBaseFee
      const feeDiscount = b.platformFeeDiscountToman || Math.max(0, baseFee - netFee)
      return {
        id: b.id,
        eventTypeId: b.eventTypeId,
        eventTitle: b.eventType?.titleFa || b.eventType?.title || 'خدمت',
        branchId: b.branchId,
        staffMemberId: b.staffMemberId,
        staffName: b.staffMember?.displayName ?? null,
        attendeeName: b.attendeeName,
        attendeePhone: b.attendeePhone,
        startTime: b.startTime,
        jalaliDateFa: b.jalaliDateFa || '',
        status: b.status,
        paymentMethod: b.paymentMethod,
        paymentStatus: b.paymentStatus,
        grossAmountToman: gross,
        discountAmountToman: b.discountAmountToman,
        netAmountToman: net,
        basePlatformFeeToman: baseFee,
        platformFeeDiscountToman: feeDiscount,
        platformFeeToman: netFee,
      }
    })
  }

  const activeBookings = bookingRows.filter(
    (b) => b.status !== 'cancelled' && b.status !== 'rejected' && b.status !== 'no_show',
  )

  const staffMap = new Map<
    string,
    {
      staffId: string
      staffName: string
      bookingsCount: number
      netRevenueToman: number
      basePlatformFeeToman: number
      platformFeeDiscountToman: number
      platformFeeToman: number
    }
  >()
  const serviceMap = new Map<
    string,
    { serviceId: string; titleFa: string; bookingsCount: number; netRevenueToman: number }
  >()

  let grossRevenueToman = 0
  let discountToman = 0
  let netRevenueToman = 0
  let onlineRevenueToman = 0
  let cashRevenueToman = 0
  let basePlatformFeeToman = 0
  let platformFeeDiscountToman = 0
  let platformFee1PctToman = 0
  let membershipBookingsCount = 0

  for (const b of activeBookings) {
    grossRevenueToman += b.grossAmountToman
    discountToman += b.discountAmountToman
    netRevenueToman += b.netAmountToman
    basePlatformFeeToman += b.basePlatformFeeToman
    platformFeeDiscountToman += b.platformFeeDiscountToman
    platformFee1PctToman += b.platformFeeToman
    if (b.paymentMethod === 'ONLINE') onlineRevenueToman += b.netAmountToman
    if (b.paymentMethod === 'CASH') cashRevenueToman += b.netAmountToman
    if (b.paymentMethod === 'MEMBERSHIP') membershipBookingsCount += 1

    const stKey = b.staffMemberId || 'unassigned'
    const stEntry = staffMap.get(stKey) ?? {
      staffId: stKey,
      staffName: b.staffName || 'تخصیص خودکار / عمومی',
      bookingsCount: 0,
      netRevenueToman: 0,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFeeToman: 0,
    }
    stEntry.bookingsCount += 1
    stEntry.netRevenueToman += b.netAmountToman
    stEntry.basePlatformFeeToman += b.basePlatformFeeToman
    stEntry.platformFeeDiscountToman += b.platformFeeDiscountToman
    stEntry.platformFeeToman += b.platformFeeToman
    staffMap.set(stKey, stEntry)

    const svEntry = serviceMap.get(b.eventTypeId) ?? {
      serviceId: b.eventTypeId,
      titleFa: b.eventTitle,
      bookingsCount: 0,
      netRevenueToman: 0,
    }
    svEntry.bookingsCount += 1
    svEntry.netRevenueToman += b.netAmountToman
    serviceMap.set(b.eventTypeId, svEntry)
  }

  return {
    summary: {
      totalBookings: bookingRows.length,
      activeBookings: activeBookings.length,
      confirmedCount: bookingRows.filter(
        (b) => b.status === 'confirmed' || b.status === 'completed',
      ).length,
      completedCount: bookingRows.filter((b) => b.status === 'completed').length,
      noShowCount: bookingRows.filter((b) => b.status === 'no_show').length,
      pendingApprovalCount: bookingRows.filter((b) => b.status === 'PENDING_APPROVAL').length,
      cancelledOrRejectedCount: bookingRows.filter(
        (b) => b.status === 'cancelled' || b.status === 'rejected',
      ).length,
      grossRevenueToman,
      discountToman,
      netRevenueToman,
      onlineRevenueToman,
      cashRevenueToman,
      membershipBookingsCount,
      basePlatformFeeToman,
      platformFeeDiscountToman,
      platformFee1PctToman,
      merchantNetToman: netRevenueToman - platformFee1PctToman,
    },
    byStaff: Array.from(staffMap.values()).sort((a, b) => b.netRevenueToman - a.netRevenueToman),
    byService: Array.from(serviceMap.values()).sort((a, b) => b.bookingsCount - a.bookingsCount),
    rows: bookingRows.map((b) => ({
      ...b,
      startTime: b.startTime.toISOString(),
    })),
  }
}
