// src/lib/reports/monthly.ts
// Comprehensive Jalali Monthly Management Reports for Business Owners & Super Admin.
// Covers registrations/signups, new memberships, cancellations & cancellation rates,
// online/cash revenue breakdowns, discounts, payouts, and 1% platform fees.

import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { listAllUsersInMemory } from '@/lib/auth/user-store'
import { listAllBookingsInMemory } from '@/lib/bookings/store'
import { listServicesForHost } from '@/lib/event-types/repository'
import { getFinanceMemState } from '@/lib/finance/store'
import { jalaliMonthName, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { calculatePlatformFeeToman, resolveEffectivePlatformFeeBps } from '@/lib/ledger/fee'
import { resolveEffectiveBranchScope } from '@/lib/auth/capabilities'
import { getBusinessById, requireBusinessRole } from '@/lib/tenants/repository'
import { getTenantMemState } from '@/lib/tenants/store'

const REPORT_ROLES = ['OWNER', 'ADMIN', 'BRANCH_MANAGER'] as const

export interface MonthlyBucketDescriptor {
  monthKey: string // e.g. "1405-09"
  jy: number
  jm: number
  monthLabelFa: string // e.g. "آذر ۱۴۰۵"
}

export interface BusinessMonthlyRow extends MonthlyBucketDescriptor {
  newCustomersCount: number
  newMembershipsCount: number
  membershipRevenueToman: number
  totalBookings: number
  confirmedBookings: number
  completedBookings: number
  noShowBookings: number
  pendingApprovalBookings: number
  cancelledBookings: number
  rejectedBookings: number
  cancellationRatePct: number
  grossRevenueToman: number
  discountToman: number
  netRevenueToman: number
  onlineRevenueToman: number
  cashRevenueToman: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFee1PctToman: number
  merchantNetToman: number
  payoutRequestedToman: number
}

export interface PlatformMonthlyRow extends MonthlyBucketDescriptor {
  newUsersCount: number
  newBusinessesCount: number
  newMembershipsCount: number
  totalBookings: number
  confirmedBookings: number
  cancelledOrRejectedBookings: number
  cancellationRatePct: number
  grossRevenueToman: number
  netRevenueToman: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFee1PctToman: number
}

function resolveSnapshotFees(params: {
  netAmountToman: number
  basePlatformFeeToman?: number | null
  platformFeeDiscountToman?: number | null
  platformFeeToman?: number | null
}) {
  const defaultBase = calculatePlatformFeeToman(params.netAmountToman)
  const rawBase = params.basePlatformFeeToman ?? 0
  const rawDiscount = params.platformFeeDiscountToman ?? 0
  const rawNetFee = params.platformFeeToman

  const hasExplicitPolicySnapshot = rawBase > 0 || rawDiscount > 0
  const basePlatformFeeToman = rawBase > 0 ? rawBase : defaultBase
  const platformFeeToman = hasExplicitPolicySnapshot
    ? (rawNetFee ?? 0)
    : rawNetFee !== undefined && rawNetFee !== null && rawNetFee > 0
      ? rawNetFee
      : defaultBase
  const platformFeeDiscountToman =
    rawDiscount > 0 ? rawDiscount : Math.max(0, basePlatformFeeToman - platformFeeToman)

  return {
    basePlatformFeeToman,
    platformFeeDiscountToman,
    platformFeeToman,
  }
}

function getJalaliMonthKey(date: Date): { key: string; jy: number; jm: number } {
  const j = toJalaliDisplay(date)
  return {
    key: `${j.jy}-${String(j.jm).padStart(2, '0')}`,
    jy: j.jy,
    jm: j.jm,
  }
}

function buildJalaliMonthWindow(
  monthsCount: number,
  referenceDate = new Date(),
  includeKeys: string[] = [],
): MonthlyBucketDescriptor[] {
  const count = Math.min(Math.max(Math.round(monthsCount), 1), 24)
  const nowJ = toJalaliDisplay(referenceDate)
  const currentOrdinal = nowJ.jy * 12 + (nowJ.jm - 1)

  const bucketMap = new Map<string, MonthlyBucketDescriptor>()
  for (let i = count - 1; i >= 0; i--) {
    const ordinal = currentOrdinal - i
    const jy = Math.floor(ordinal / 12)
    const jm = (ordinal % 12) + 1
    const monthKey = `${jy}-${String(jm).padStart(2, '0')}`
    bucketMap.set(monthKey, {
      monthKey,
      jy,
      jm,
      monthLabelFa: `${jalaliMonthName(jm)} ${toPersianDigits(String(jy))}`,
    })
  }

  // Also preserve forward scheduled months (e.g. bookings in the next Jalali month)
  for (const extra of includeKeys) {
    const m = /^(\d{4})-(\d{2})$/.exec(extra)
    if (!m) continue
    const jy = parseInt(m[1], 10)
    const jm = parseInt(m[2], 10)
    const ordinal = jy * 12 + (jm - 1)
    if (ordinal > currentOrdinal && ordinal <= currentOrdinal + 12 && !bucketMap.has(extra)) {
      bucketMap.set(extra, {
        monthKey: extra,
        jy,
        jm,
        monthLabelFa: `${jalaliMonthName(jm)} ${toPersianDigits(String(jy))}`,
      })
    }
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey))
}

function normalizeCustomerIdentity(customerId?: string | null, phone?: string | null): string {
  if (phone) {
    const clean = phone
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\D/g, '')
      .slice(-10)
    if (clean) return `tel:${clean}`
  }
  return customerId ? `uid:${customerId}` : ''
}

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : 0
  return Math.round(((current - previous) / previous) * 1000) / 10
}

export async function getBusinessMonthlyManagementReport(params: {
  businessId: string
  userId: string
  months?: number
  branchId?: string | null
  staffMemberId?: string | null
}) {
  const member = await requireBusinessRole(
    params.businessId,
    params.userId,
    Array.from(REPORT_ROLES),
  )
  if (!member) {
    return { error: 'دسترسی غیرمجاز به گزارش‌های ماهانه.', status: 403 as const }
  }

  const scope = resolveEffectiveBranchScope(member, params.branchId)
  if (!scope.allowed) {
    return { error: 'شما فقط به گزارش شعبهٔ تحت مدیریت خود دسترسی دارید.', status: 403 as const }
  }
  const effectiveParams = { ...params, branchId: scope.branchId }
  params = effectiveParams

  const monthsCount = Math.min(Math.max(params.months ?? 6, 1), 24)
  const [services, biz] = await Promise.all([
    listServicesForHost('', params.businessId),
    getBusinessById(params.businessId),
  ])
  const priceByService = new Map(services.map((s) => [s.id, s.priceToman]))

  interface BookingStatItem {
    customerKey: string
    createdAt: Date
    startTime: Date
    status: string
    paymentMethod: string
    grossAmountToman: number
    discountAmountToman: number
    netAmountToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFeeToman: number
  }
  interface MembershipStatItem {
    createdAt: Date
    amountToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFeeToman: number
  }
  interface PayoutStatItem {
    createdAt: Date
    amountToman: number
  }

  let bookings: BookingStatItem[] = []
  let memberships: MembershipStatItem[] = []
  let payouts: PayoutStatItem[] = []

  if (!(await isDatabaseReady())) {
    bookings = listAllBookingsInMemory()
      .filter((b) => {
        if (b.businessId !== params.businessId) return false
        if (params.branchId && b.branchId !== params.branchId) return false
        if (params.staffMemberId && b.staffMemberId !== params.staffMemberId) return false
        return true
      })
      .map((b) => {
        const fallbackGross = priceByService.get(b.eventTypeId) ?? 0
        const gross = b.grossAmountToman ?? fallbackGross
        const discount = b.discountAmountToman ?? 0
        const net = b.netAmountToman ?? Math.max(0, gross - discount)
        const fee = resolveSnapshotFees({
          netAmountToman: net,
          basePlatformFeeToman: b.basePlatformFeeToman,
          platformFeeDiscountToman: b.platformFeeDiscountToman,
          platformFeeToman: b.platformFeeToman,
        })
        return {
          customerKey: normalizeCustomerIdentity(b.customerId, b.attendeePhone),
          createdAt: b.createdAt,
          startTime: b.startTime,
          status: b.status,
          paymentMethod: b.paymentMethod || (net > 0 ? 'CASH' : 'FREE'),
          grossAmountToman: gross,
          discountAmountToman: discount,
          netAmountToman: net,
          basePlatformFeeToman: fee.basePlatformFeeToman,
          platformFeeDiscountToman: fee.platformFeeDiscountToman,
          platformFeeToman: fee.platformFeeToman,
        }
      })

    const finState = getFinanceMemState()
    const plansById = finState.membershipPlans
    memberships = Array.from(finState.customerMemberships.values())
      .filter((m) => {
        if (m.businessId !== params.businessId) return false
        if (params.branchId) {
          const plan = plansById.get(m.planId)
          return plan?.branchId === params.branchId
        }
        return true
      })
      .map((m) => {
        const amount = plansById.get(m.planId)?.priceToman ?? 0
        const fee = resolveSnapshotFees({
          netAmountToman: amount,
          basePlatformFeeToman: m.basePlatformFeeToman,
          platformFeeDiscountToman: m.platformFeeDiscountToman,
          platformFeeToman: m.platformFeeToman,
        })
        return {
          createdAt: m.createdAt,
          amountToman: amount,
          basePlatformFeeToman: fee.basePlatformFeeToman,
          platformFeeDiscountToman: fee.platformFeeDiscountToman,
          platformFeeToman: fee.platformFeeToman,
        }
      })

    payouts = params.branchId
      ? []
      : Array.from(finState.payouts.values())
          .filter((p) => p.businessId === params.businessId && p.status !== 'REJECTED')
          .map((p) => ({
            createdAt: p.createdAt,
            amountToman: p.amountToman,
          }))
  } else {
    const [dbBookings, dbMemberships, dbPayouts] = await Promise.all([
      prisma.booking.findMany({
        where: {
          businessId: params.businessId,
          ...(params.branchId ? { branchId: params.branchId } : {}),
          ...(params.staffMemberId ? { staffMemberId: params.staffMemberId } : {}),
        },
        include: {
          eventType: { select: { priceToman: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.customerMembership.findMany({
        where: {
          businessId: params.businessId,
          ...(params.branchId ? { plan: { branchId: params.branchId } } : {}),
        },
        include: { plan: { select: { priceToman: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      params.branchId
        ? Promise.resolve([])
        : prisma.payoutRequest.findMany({
            where: {
              businessId: params.businessId,
              status: { not: 'REJECTED' },
            },
          }),
    ])

    bookings = dbBookings.map((b) => {
      const gross = b.grossAmountToman || b.eventType?.priceToman || 0
      const net = b.netAmountToman || Math.max(0, gross - b.discountAmountToman)
      const fee = resolveSnapshotFees({
        netAmountToman: net,
        basePlatformFeeToman: b.basePlatformFeeToman,
        platformFeeDiscountToman: b.platformFeeDiscountToman,
        platformFeeToman: b.platformFeeToman,
      })
      return {
        customerKey: normalizeCustomerIdentity(b.customerId, b.attendeePhone),
        createdAt: b.createdAt,
        startTime: b.startTime,
        status: b.status,
        paymentMethod: b.paymentMethod,
        grossAmountToman: gross,
        discountAmountToman: b.discountAmountToman,
        netAmountToman: net,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })

    memberships = dbMemberships.map((m) => {
      const amount = m.plan?.priceToman ?? 0
      const fee = resolveSnapshotFees({
        netAmountToman: amount,
        basePlatformFeeToman: m.basePlatformFeeToman,
        platformFeeDiscountToman: m.platformFeeDiscountToman,
        platformFeeToman: m.platformFeeToman,
      })
      return {
        createdAt: m.createdAt,
        amountToman: amount,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })

    payouts = dbPayouts.map((p) => ({
      createdAt: p.createdAt,
      amountToman: p.amountToman,
    }))
  }

  // First-seen registration month per unique customer (ordered by earliest createdAt)
  const customerFirstMonth = new Map<string, string>()
  const bookingsByCreated = [...bookings].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  )
  for (const b of bookingsByCreated) {
    if (!b.customerKey) continue
    if (!customerFirstMonth.has(b.customerKey)) {
      customerFirstMonth.set(b.customerKey, getJalaliMonthKey(b.createdAt).key)
    }
  }

  const bookingKeys = bookings.map((b) => getJalaliMonthKey(b.startTime).key)
  const descriptors = buildJalaliMonthWindow(monthsCount, new Date(), bookingKeys)
  const rowsByKey = new Map<string, BusinessMonthlyRow>()

  for (const d of descriptors) {
    rowsByKey.set(d.monthKey, {
      ...d,
      newCustomersCount: 0,
      newMembershipsCount: 0,
      membershipRevenueToman: 0,
      totalBookings: 0,
      confirmedBookings: 0,
      completedBookings: 0,
      noShowBookings: 0,
      pendingApprovalBookings: 0,
      cancelledBookings: 0,
      rejectedBookings: 0,
      cancellationRatePct: 0,
      grossRevenueToman: 0,
      discountToman: 0,
      netRevenueToman: 0,
      onlineRevenueToman: 0,
      cashRevenueToman: 0,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFee1PctToman: 0,
      merchantNetToman: 0,
      payoutRequestedToman: 0,
    })
  }

  for (const [, firstKey] of Array.from(customerFirstMonth.entries())) {
    const row = rowsByKey.get(firstKey)
    if (row) row.newCustomersCount += 1
  }

  for (const b of bookings) {
    const row = rowsByKey.get(getJalaliMonthKey(b.startTime).key)
    if (!row) continue
    row.totalBookings += 1
    if (b.status === 'confirmed') {
      row.confirmedBookings += 1
    } else if (b.status === 'completed') {
      row.confirmedBookings += 1
      row.completedBookings += 1
    } else if (b.status === 'no_show') {
      row.noShowBookings += 1
    } else if (b.status === 'PENDING_APPROVAL' || b.status === 'pending') {
      row.pendingApprovalBookings += 1
    } else if (b.status === 'cancelled') {
      row.cancelledBookings += 1
    } else if (b.status === 'rejected') {
      row.rejectedBookings += 1
    }

    if (b.status !== 'cancelled' && b.status !== 'rejected' && b.status !== 'no_show') {
      row.grossRevenueToman += b.grossAmountToman
      row.discountToman += b.discountAmountToman
      row.netRevenueToman += b.netAmountToman
      row.basePlatformFeeToman += b.basePlatformFeeToman
      row.platformFeeDiscountToman += b.platformFeeDiscountToman
      row.platformFee1PctToman += b.platformFeeToman
      if (b.paymentMethod === 'ONLINE') row.onlineRevenueToman += b.netAmountToman
      if (b.paymentMethod === 'CASH') row.cashRevenueToman += b.netAmountToman
    }
  }

  for (const m of memberships) {
    const row = rowsByKey.get(getJalaliMonthKey(m.createdAt).key)
    if (!row) continue
    row.newMembershipsCount += 1
    row.membershipRevenueToman += m.amountToman
    row.grossRevenueToman += m.amountToman
    row.netRevenueToman += m.amountToman
    row.onlineRevenueToman += m.amountToman
    row.basePlatformFeeToman += m.basePlatformFeeToman
    row.platformFeeDiscountToman += m.platformFeeDiscountToman
    row.platformFee1PctToman += m.platformFeeToman
  }

  for (const p of payouts) {
    const row = rowsByKey.get(getJalaliMonthKey(p.createdAt).key)
    if (!row) continue
    row.payoutRequestedToman += p.amountToman
  }

  const months = Array.from(rowsByKey.values()).map((row) => {
    const cancelledTotal = row.cancelledBookings + row.rejectedBookings
    const cancellationRatePct =
      row.totalBookings > 0
        ? Math.round((cancelledTotal / row.totalBookings) * 1000) / 10
        : 0
    return {
      ...row,
      cancellationRatePct,
      merchantNetToman: Math.max(0, row.netRevenueToman - row.platformFee1PctToman),
    }
  })

  const totals = months.reduce(
    (acc, r) => ({
      newCustomersCount: acc.newCustomersCount + r.newCustomersCount,
      newMembershipsCount: acc.newMembershipsCount + r.newMembershipsCount,
      membershipRevenueToman: acc.membershipRevenueToman + r.membershipRevenueToman,
      totalBookings: acc.totalBookings + r.totalBookings,
      confirmedBookings: acc.confirmedBookings + r.confirmedBookings,
      cancelledOrRejectedCount:
        acc.cancelledOrRejectedCount + r.cancelledBookings + r.rejectedBookings,
      grossRevenueToman: acc.grossRevenueToman + r.grossRevenueToman,
      discountToman: acc.discountToman + r.discountToman,
      netRevenueToman: acc.netRevenueToman + r.netRevenueToman,
      onlineRevenueToman: acc.onlineRevenueToman + r.onlineRevenueToman,
      cashRevenueToman: acc.cashRevenueToman + r.cashRevenueToman,
      basePlatformFeeToman: acc.basePlatformFeeToman + r.basePlatformFeeToman,
      platformFeeDiscountToman: acc.platformFeeDiscountToman + r.platformFeeDiscountToman,
      platformFee1PctToman: acc.platformFee1PctToman + r.platformFee1PctToman,
      merchantNetToman: acc.merchantNetToman + r.merchantNetToman,
      payoutRequestedToman: acc.payoutRequestedToman + r.payoutRequestedToman,
    }),
    {
      newCustomersCount: 0,
      newMembershipsCount: 0,
      membershipRevenueToman: 0,
      totalBookings: 0,
      confirmedBookings: 0,
      cancelledOrRejectedCount: 0,
      grossRevenueToman: 0,
      discountToman: 0,
      netRevenueToman: 0,
      onlineRevenueToman: 0,
      cashRevenueToman: 0,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFee1PctToman: 0,
      merchantNetToman: 0,
      payoutRequestedToman: 0,
    },
  )

  const overallCancellationRatePct =
    totals.totalBookings > 0
      ? Math.round((totals.cancelledOrRejectedCount / totals.totalBookings) * 1000) / 10
      : 0

  const currentKey = getJalaliMonthKey(new Date()).key
  const currentIdx = months.findIndex((m) => m.monthKey === currentKey)
  const latest = currentIdx >= 0 ? months[currentIdx] : months[months.length - 1]
  const prev = currentIdx > 0 ? months[currentIdx - 1] : undefined

  return {
    feePolicy: biz
      ? {
          platformFeeRateBps: biz.platformFeeRateBps,
          effectiveFeeBps: resolveEffectivePlatformFeeBps(biz),
          platformFeeExpiresAt: biz.platformFeeExpiresAt,
          platformFeeNote: biz.platformFeeNote,
        }
      : null,
    months,
    totals: {
      ...totals,
      cancellationRatePct: overallCancellationRatePct,
      revenueGrowthPct: prev ? pctChange(latest?.netRevenueToman ?? 0, prev.netRevenueToman) : 0,
      bookingsGrowthPct: prev ? pctChange(latest?.totalBookings ?? 0, prev.totalBookings) : 0,
    },
  }
}

export async function getPlatformMonthlyManagementReport(monthsCount = 6) {
  const count = Math.min(Math.max(monthsCount, 1), 24)

  let usersCreated: Date[] = []
  let businessesCreated: Date[] = []
  let memberships: Array<{
    createdAt: Date
    amountToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFeeToman: number
  }> = []
  let bookings: Array<{
    startTime: Date
    status: string
    grossAmountToman: number
    netAmountToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFeeToman: number
  }> = []

  if (!(await isDatabaseReady())) {
    usersCreated = listAllUsersInMemory().map((u) => u.createdAt)
    businessesCreated = Array.from(getTenantMemState().businesses.values()).map(
      (b) => b.createdAt,
    )

    const finState = getFinanceMemState()
    const planPrices = new Map(
      Array.from(finState.membershipPlans.values()).map((p) => [p.id, p.priceToman]),
    )
    memberships = Array.from(finState.customerMemberships.values()).map((m) => {
      const amount = planPrices.get(m.planId) ?? 0
      const fee = resolveSnapshotFees({
        netAmountToman: amount,
        basePlatformFeeToman: m.basePlatformFeeToman,
        platformFeeDiscountToman: m.platformFeeDiscountToman,
        platformFeeToman: m.platformFeeToman,
      })
      return {
        createdAt: m.createdAt,
        amountToman: amount,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })

    bookings = listAllBookingsInMemory().map((b) => {
      const gross = b.grossAmountToman ?? 0
      const net = b.netAmountToman ?? Math.max(0, gross - (b.discountAmountToman ?? 0))
      const fee = resolveSnapshotFees({
        netAmountToman: net,
        basePlatformFeeToman: b.basePlatformFeeToman,
        platformFeeDiscountToman: b.platformFeeDiscountToman,
        platformFeeToman: b.platformFeeToman,
      })
      return {
        startTime: b.startTime,
        status: b.status,
        grossAmountToman: gross,
        netAmountToman: net,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })
  } else {
    const [dbUsers, dbBusinesses, dbMemberships, dbBookings] = await Promise.all([
      prisma.user.findMany({ select: { createdAt: true } }),
      prisma.business.findMany({ select: { createdAt: true } }),
      prisma.customerMembership.findMany({
        include: { plan: { select: { priceToman: true } } },
      }),
      prisma.booking.findMany({
        select: {
          startTime: true,
          status: true,
          grossAmountToman: true,
          netAmountToman: true,
          basePlatformFeeToman: true,
          platformFeeDiscountToman: true,
          platformFeeToman: true,
        },
      }),
    ])

    usersCreated = dbUsers.map((u) => u.createdAt)
    businessesCreated = dbBusinesses.map((b) => b.createdAt)
    memberships = dbMemberships.map((m) => {
      const amount = m.plan?.priceToman ?? 0
      const fee = resolveSnapshotFees({
        netAmountToman: amount,
        basePlatformFeeToman: m.basePlatformFeeToman,
        platformFeeDiscountToman: m.platformFeeDiscountToman,
        platformFeeToman: m.platformFeeToman,
      })
      return {
        createdAt: m.createdAt,
        amountToman: amount,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })
    bookings = dbBookings.map((b) => {
      const fee = resolveSnapshotFees({
        netAmountToman: b.netAmountToman,
        basePlatformFeeToman: b.basePlatformFeeToman,
        platformFeeDiscountToman: b.platformFeeDiscountToman,
        platformFeeToman: b.platformFeeToman,
      })
      return {
        startTime: b.startTime,
        status: b.status,
        grossAmountToman: b.grossAmountToman,
        netAmountToman: b.netAmountToman,
        basePlatformFeeToman: fee.basePlatformFeeToman,
        platformFeeDiscountToman: fee.platformFeeDiscountToman,
        platformFeeToman: fee.platformFeeToman,
      }
    })
  }

  const extraKeys = bookings.map((b) => getJalaliMonthKey(b.startTime).key)
  const descriptors = buildJalaliMonthWindow(count, new Date(), extraKeys)
  const rowsByKey = new Map<string, PlatformMonthlyRow>()

  for (const d of descriptors) {
    rowsByKey.set(d.monthKey, {
      ...d,
      newUsersCount: 0,
      newBusinessesCount: 0,
      newMembershipsCount: 0,
      totalBookings: 0,
      confirmedBookings: 0,
      cancelledOrRejectedBookings: 0,
      cancellationRatePct: 0,
      grossRevenueToman: 0,
      netRevenueToman: 0,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFee1PctToman: 0,
    })
  }

  for (const dt of usersCreated) {
    const row = rowsByKey.get(getJalaliMonthKey(dt).key)
    if (row) row.newUsersCount += 1
  }
  for (const dt of businessesCreated) {
    const row = rowsByKey.get(getJalaliMonthKey(dt).key)
    if (row) row.newBusinessesCount += 1
  }
  for (const m of memberships) {
    const row = rowsByKey.get(getJalaliMonthKey(m.createdAt).key)
    if (!row) continue
    row.newMembershipsCount += 1
    row.grossRevenueToman += m.amountToman
    row.netRevenueToman += m.amountToman
    row.basePlatformFeeToman += m.basePlatformFeeToman
    row.platformFeeDiscountToman += m.platformFeeDiscountToman
    row.platformFee1PctToman += m.platformFeeToman
  }
  for (const b of bookings) {
    const row = rowsByKey.get(getJalaliMonthKey(b.startTime).key)
    if (!row) continue
    row.totalBookings += 1
    if (b.status === 'confirmed' || b.status === 'completed') row.confirmedBookings += 1
    if (b.status === 'cancelled' || b.status === 'rejected') {
      row.cancelledOrRejectedBookings += 1
    } else if (b.status !== 'no_show') {
      row.grossRevenueToman += b.grossAmountToman
      row.netRevenueToman += b.netAmountToman
      row.basePlatformFeeToman += b.basePlatformFeeToman
      row.platformFeeDiscountToman += b.platformFeeDiscountToman
      row.platformFee1PctToman += b.platformFeeToman
    }
  }

  const months = Array.from(rowsByKey.values()).map((r) => ({
    ...r,
    cancellationRatePct:
      r.totalBookings > 0
        ? Math.round((r.cancelledOrRejectedBookings / r.totalBookings) * 1000) / 10
        : 0,
  }))

  const totals = months.reduce(
    (acc, r) => ({
      newUsersCount: acc.newUsersCount + r.newUsersCount,
      newBusinessesCount: acc.newBusinessesCount + r.newBusinessesCount,
      newMembershipsCount: acc.newMembershipsCount + r.newMembershipsCount,
      totalBookings: acc.totalBookings + r.totalBookings,
      confirmedBookings: acc.confirmedBookings + r.confirmedBookings,
      cancelledOrRejectedBookings:
        acc.cancelledOrRejectedBookings + r.cancelledOrRejectedBookings,
      grossRevenueToman: acc.grossRevenueToman + r.grossRevenueToman,
      netRevenueToman: acc.netRevenueToman + r.netRevenueToman,
      basePlatformFeeToman: acc.basePlatformFeeToman + r.basePlatformFeeToman,
      platformFeeDiscountToman: acc.platformFeeDiscountToman + r.platformFeeDiscountToman,
      platformFee1PctToman: acc.platformFee1PctToman + r.platformFee1PctToman,
    }),
    {
      newUsersCount: 0,
      newBusinessesCount: 0,
      newMembershipsCount: 0,
      totalBookings: 0,
      confirmedBookings: 0,
      cancelledOrRejectedBookings: 0,
      grossRevenueToman: 0,
      netRevenueToman: 0,
      basePlatformFeeToman: 0,
      platformFeeDiscountToman: 0,
      platformFee1PctToman: 0,
    },
  )

  return {
    months,
    totals: {
      ...totals,
      cancellationRatePct:
        totals.totalBookings > 0
          ? Math.round((totals.cancelledOrRejectedBookings / totals.totalBookings) * 1000) / 10
          : 0,
      totalRegisteredUsers: usersCreated.length,
      totalRegisteredBusinesses: businessesCreated.length,
    },
  }
}
