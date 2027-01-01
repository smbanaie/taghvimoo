// src/app/api/bookings/route.ts
// GET  /api/bookings -> list host/business bookings (enriched with staff, intake answers & reschedule requests)
// POST /api/bookings -> create booking with multi-staff slot resolution, intake validation & approval state
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { notifyBookingConfirmed, notifyOwnerNewBooking } from '@/lib/notifications/booking-events'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import {
  acquirePgBookingLocks,
  addBooking,
  buildBookingResourceLockKeys,
  hasOverlap,
  isBookingBlockingStatus,
  listAllBookingsInMemory,
  listBookingsForHostOrBusinesses,
  listRescheduleRequestsForBookingInMemory,
  withBookingResourceLocks,
  type BookingRecord,
  type IntakeAnswerItem,
} from '@/lib/bookings/store'
import { DEMO_HOST_ID } from '@/lib/event-types/catalog'
import {
  countActiveServicesForHost,
  resolveEventType,
} from '@/lib/event-types/repository'
import { validateBookingWindowAndAvailability } from '@/lib/scheduling/slots'
import { isBranchScopedMember } from '@/lib/auth/capabilities'
import {
  getBusinessById,
  listBusinessIdsForUser,
  listIntakeFieldsForService,
  listStaffForBusiness,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import {
  calculatePricingBreakdown,
  type PlatformFeePolicyInput,
} from '@/lib/ledger/fee'
import {
  consumeMembershipCredit,
  initiateOnlinePayment,
  markCouponUsed,
  recordCashFeeForBooking,
  validateCouponCode,
} from '@/lib/finance/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { verifyAccessPasscode } from '@/lib/tenants/passcode'

const createBookingSchema = z.object({
  eventTypeId: z.string().trim().min(1, 'انتخاب خدمت الزامی است.'),
  attendeeName: z.string().trim().min(1, 'نام و نام خانوادگی الزامی است.').max(200),
  attendeePhone: z.string().trim().min(8, 'شماره همراه معتبر نیست.').max(20),
  attendeeEmail: z.string().trim().email().optional().or(z.literal('')),
  startTime: z.string().min(1, 'زمان شروع الزامی است.'),
  endTime: z.string().optional(),
  branchId: z.string().trim().nullable().optional(),
  staffMemberId: z.string().trim().nullable().optional(),
  intakeAnswers: z.record(z.string(), z.unknown()).optional(),
  paymentMethod: z.enum(['ONLINE', 'CASH', 'MEMBERSHIP', 'FREE']).optional(),
  couponCode: z.string().trim().max(32).optional(),
  customerMembershipId: z.string().trim().optional(),
  gateway: z.enum(['ZARINPAL', 'IDPAY']).optional(),
  sourceChannel: z
    .enum(['WEB', 'MOBILE_ANDROID', 'MOBILE_IOS', 'TELEGRAM', 'INSTAGRAM'])
    .optional(),
  bookingOrigin: z.enum(['WALK_IN', 'PHONE', 'STAFF', 'ONLINE']).optional(),
  notes: z.string().trim().max(1000).optional(),
  accessCode: z.string().trim().max(40).optional(),
})

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

interface RescheduleRequestView {
  id: string
  proposedStartTime: string
  proposedTimeLabel: string
  proposedJalaliDate: string
  reason: string
  status: string
}

function serializeBooking(
  booking: BookingRecord,
  rescheduleRequests: RescheduleRequestView[] = [],
) {
  return {
    id: booking.id,
    eventTypeId: booking.eventTypeId,
    eventTitle: booking.eventTitle,
    businessId: booking.businessId ?? null,
    branchId: booking.branchId ?? null,
    staffMemberId: booking.staffMemberId ?? null,
    staffName: booking.staffName ?? null,
    attendeeName: booking.attendeeName,
    attendeePhone: booking.attendeePhone,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    status: booking.status,
    paymentMethod: booking.paymentMethod ?? 'FREE',
    paymentStatus: booking.paymentStatus ?? 'PAID',
    grossAmountToman: booking.grossAmountToman ?? 0,
    discountAmountToman: booking.discountAmountToman ?? 0,
    netAmountToman: booking.netAmountToman ?? 0,
    basePlatformFeeToman: booking.basePlatformFeeToman ?? 0,
    platformFeeDiscountToman: booking.platformFeeDiscountToman ?? 0,
    platformFeeToman: booking.platformFeeToman ?? 0,
    customerMembershipId: booking.customerMembershipId ?? null,
    sourceChannel: booking.sourceChannel ?? 'WEB',
    bookingOrigin: booking.bookingOrigin ?? null,
    meetingUrl: booking.meetingUrl ?? null,
    checkedInAt: booking.checkedInAt ? booking.checkedInAt.toISOString() : null,
    notes: booking.notes ?? null,
    rejectionReason: booking.rejectionReason ?? null,
    intakeAnswers: booking.intakeAnswers ?? [],
    rescheduleRequests,
    jalaliDate: booking.jalaliDateFa,
    timeLabel: timeLabel(booking.startTime),
    createdAt: booking.createdAt.toISOString(),
  }
}

function csvCell(value: unknown): string {
  const s = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  )
}

async function loadBookings(
  hostId: string,
  businessIds: string[],
  filterBusinessId?: string | null,
): Promise<Array<{ booking: BookingRecord; rescheduleRequests: RescheduleRequestView[] }>> {
  const targetBizIds = filterBusinessId ? [filterBusinessId] : businessIds

  if (!(await isDatabaseReady())) {
    const raw = filterBusinessId
      ? listAllBookingsInMemory().filter((b) => b.businessId === filterBusinessId)
      : listBookingsForHostOrBusinesses(hostId, targetBizIds)

    return raw.map((b) => {
      const reqs = listRescheduleRequestsForBookingInMemory(b.id).map((r) => ({
        id: r.id,
        proposedStartTime: r.proposedStartTime.toISOString(),
        proposedTimeLabel: timeLabel(r.proposedStartTime),
        proposedJalaliDate: formatJalali(toJalaliDisplay(r.proposedStartTime)),
        reason: r.reason,
        status: r.status,
      }))
      return { booking: b, rescheduleRequests: reqs }
    })
  }

  const rows = await prisma.booking.findMany({
    where: filterBusinessId
      ? { businessId: filterBusinessId }
      : {
          OR: [
            { userId: hostId },
            ...(targetBizIds.length > 0 ? [{ businessId: { in: targetBizIds } }] : []),
          ],
        },
    orderBy: { startTime: 'asc' },
    include: {
      eventType: { select: { title: true, titleFa: true } },
      staffMember: { select: { displayName: true } },
      intakeAnswers: { include: { field: true } },
      rescheduleRequests: { orderBy: { createdAt: 'desc' } },
    },
  })

  return rows.map((row) => ({
    booking: {
      id: row.id,
      hostId: row.userId || hostId,
      businessId: row.businessId,
      branchId: row.branchId,
      staffMemberId: row.staffMemberId,
      staffName: row.staffMember?.displayName ?? null,
      eventTypeId: row.eventTypeId,
      eventTitle: row.eventType?.titleFa || row.eventType?.title || 'رویداد',
      attendeeName: row.attendeeName,
      attendeePhone: row.attendeePhone,
      attendeeEmail: row.attendeeEmail ?? undefined,
      startTime: row.startTime,
      endTime: row.endTime,
      status: row.status,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.paymentStatus,
      grossAmountToman: row.grossAmountToman,
      discountAmountToman: row.discountAmountToman,
      netAmountToman: row.netAmountToman,
      basePlatformFeeToman: row.basePlatformFeeToman,
      platformFeeDiscountToman: row.platformFeeDiscountToman,
      platformFeeToman: row.platformFeeToman,
      couponId: row.couponId,
      customerMembershipId: row.customerMembershipId,
      meetingUrl: row.meetingUrl,
      checkedInAt: row.checkedInAt,
      bookingOrigin: row.bookingOrigin,
      notes: row.notes,
      rejectionReason: row.rejectionReason,
      intakeAnswers: row.intakeAnswers.map((a) => ({
        fieldId: a.fieldId,
        key: a.field.key,
        labelFa: a.field.labelFa,
        value: a.valueJson as string | string[] | boolean | number,
      })),
      jalaliDateFa: row.jalaliDateFa || formatJalali(toJalaliDisplay(row.startTime)),
      createdAt: row.createdAt,
    },
    rescheduleRequests: row.rescheduleRequests.map((r) => ({
      id: r.id,
      proposedStartTime: r.proposedStartTime.toISOString(),
      proposedTimeLabel: timeLabel(r.proposedStartTime),
      proposedJalaliDate: formatJalali(toJalaliDisplay(r.proposedStartTime)),
      reason: r.reason || '',
      status: r.status,
    })),
  }))
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const filterBusinessId = req.nextUrl.searchParams.get('businessId')?.trim() || null
    let scopedMember: Awaited<ReturnType<typeof requireBusinessRole>> = null
    if (filterBusinessId) {
      scopedMember = await requireBusinessRole(filterBusinessId, session.id)
      if (!scopedMember) {
        return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
      }
    }

    const businessIds = await listBusinessIdsForUser(session.id)
    let rows = await loadBookings(session.id, businessIds, filterBusinessId)

    if (scopedMember) {
      if (isBranchScopedMember(scopedMember)) {
        rows = rows.filter(
          ({ booking }) => !booking.branchId || booking.branchId === scopedMember?.branchId,
        )
      }
      if (scopedMember.role === 'STAFF') {
        rows = rows.filter(
          ({ booking }) =>
            booking.staffMemberId === scopedMember?.id || booking.hostId === session.id,
        )
      }
    } else if (!filterBusinessId && businessIds.length > 0) {
      // Cross-business list: enforce per-business branch/staff scope
      type ActiveMember = NonNullable<Awaited<ReturnType<typeof requireBusinessRole>>>
      const membershipMap = new Map<string, ActiveMember>()
      await Promise.all(
        businessIds.map(async (bid) => {
          const m = await requireBusinessRole(bid, session.id)
          if (m) membershipMap.set(bid, m)
        }),
      )
      rows = rows.filter(({ booking }) => {
        if (!booking.businessId) return booking.hostId === session.id
        const m = membershipMap.get(booking.businessId)
        if (!m) return booking.hostId === session.id
        if (isBranchScopedMember(m) && booking.branchId && booking.branchId !== m.branchId) {
          return false
        }
        if (m.role === 'STAFF') {
          return booking.staffMemberId === m.id || booking.hostId === session.id
        }
        return true
      })
    }

    const now = new Date()

    const stats = {
      upcoming: rows.filter(
        ({ booking: b }) => b.status === 'confirmed' && b.startTime >= now,
      ).length,
      pendingApproval: rows.filter(
        ({ booking: b }) => b.status === 'PENDING_APPROVAL',
      ).length,
      cancelled: rows.filter(
        ({ booking: b }) => b.status === 'cancelled' || b.status === 'rejected',
      ).length,
      activeEventTypes: await countActiveServicesForHost(session.id),
    }

    const serialized = rows.map(({ booking, rescheduleRequests }) =>
      serializeBooking(booking, rescheduleRequests),
    )

    if (req.nextUrl.searchParams.get('format') === 'csv') {
      const header = [
        'تاریخ شمسی',
        'ساعت',
        'مشتری',
        'شماره همراه',
        'خدمت',
        'متخصص',
        'وضعیت',
        'روش پرداخت',
        'وضعیت پرداخت',
        'مبلغ خالص (تومان)',
        'کانال',
        'حضور',
      ]
      const lines = [
        header.map(csvCell).join(','),
        ...serialized.map((b) =>
          [
            b.jalaliDate,
            b.timeLabel,
            b.attendeeName,
            b.attendeePhone,
            b.eventTitle,
            b.staffName || '',
            b.status,
            b.paymentMethod,
            b.paymentStatus,
            b.netAmountToman,
            b.bookingOrigin || b.sourceChannel,
            b.checkedInAt ? 'حاضر' : '',
          ]
            .map(csvCell)
            .join(','),
        ),
      ]
      return new NextResponse('\ufeff' + lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="bookings.csv"',
          'Cache-Control': 'no-store',
        },
      })
    }

    return NextResponse.json({
      bookings: serialized,
      stats,
    })
  } catch (err) {
    console.error('list-bookings error:', err)
    return NextResponse.json(
      { error: 'خطا در دریافت نوبت‌ها.' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req)
    const raw = await req.json()
    const parsed = createBookingSchema.safeParse(raw)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'تمام فیلدهای الزامی را پر کنید.' },
        { status: 400 },
      )
    }

    const {
      eventTypeId,
      attendeeName,
      attendeePhone,
      attendeeEmail,
      startTime,
      endTime,
      branchId,
      staffMemberId,
      intakeAnswers: rawAnswers,
      paymentMethod: requestedPaymentMethod,
      couponCode,
      customerMembershipId,
      gateway,
      sourceChannel,
      bookingOrigin,
      notes,
      accessCode,
    } = parsed.data
    const finalSourceChannel = sourceChannel ?? 'WEB'
    const finalBookingOrigin = bookingOrigin ?? 'ONLINE'
    const isStaffManualOrigin =
      finalBookingOrigin === 'WALK_IN' ||
      finalBookingOrigin === 'PHONE' ||
      finalBookingOrigin === 'STAFF'

    const start = new Date(startTime)
    if (isNaN(start.getTime())) {
      return NextResponse.json(
        { error: 'زمان شروع معتبر نیست.' },
        { status: 400 },
      )
    }

    const eventType = await resolveEventType(
      eventTypeId,
      session?.id ?? DEMO_HOST_ID,
    )

    if (!eventType || !eventType.isActive) {
      return NextResponse.json(
        { error: 'رویداد مورد نظر موجود نیست یا غیرفعال است.' },
        { status: 404 },
      )
    }

    const hostId = eventType.hostId
    const durationMinutes = eventType.durationMinutes
    const serverEnd = new Date(start.getTime() + durationMinutes * 60000)

    if (isStaffManualOrigin) {
      if (!session) {
        return NextResponse.json(
          { error: 'برای ثبت نوبت حضوری یا تلفنی باید وارد حساب شوید.' },
          { status: 401 },
        )
      }
      if (eventType.businessId) {
        const staffMember = await requireBusinessRole(eventType.businessId, session.id)
        if (!staffMember && hostId !== session.id) {
          return NextResponse.json(
            { error: 'دسترسی ثبت نوبت حضوری برای این کسب‌وکار را ندارید.' },
            { status: 403 },
          )
        }
      } else if (hostId !== session.id) {
        return NextResponse.json(
          { error: 'دسترسی ثبت نوبت حضوری برای این خدمت را ندارید.' },
          { status: 403 },
        )
      }
    } else if (eventType.businessId) {
      const targetBiz = await getBusinessById(eventType.businessId)
      if (targetBiz?.accessPasscodeHash) {
        const isMember = session
          ? Boolean(await requireBusinessRole(eventType.businessId, session.id))
          : false
        if (!isMember && !verifyAccessPasscode(accessCode, targetBiz.accessPasscodeHash)) {
          return NextResponse.json(
            {
              error: 'برای ثبت نوبت در این کسب‌وکار خصوصی، وارد کردن رمز دسترسی معتبر الزامی است.',
              requiresPasscode: true,
            },
            { status: 403 },
          )
        }
      }
    }

    if (endTime) {
      const clientEnd = new Date(endTime)
      if (isNaN(clientEnd.getTime()) || Math.abs(clientEnd.getTime() - serverEnd.getTime()) > 60_000) {
        return NextResponse.json(
          { error: 'مدت زمان رزرو با مدت تعریف‌شده برای این خدمت مطابقت ندارد.' },
          { status: 400 },
        )
      }
    }

    const dbReady = await isDatabaseReady()
    const ownerTz = dbReady
      ? (
          await prisma.user.findUnique({
            where: { id: hostId },
            select: { timezone: true },
          })
        )?.timezone
      : null

    const minLeadMinutes = isStaffManualOrigin
      ? 0
      : ((eventType as { bookingMinLead?: number }).bookingMinLead ?? 0)
    const availabilityCheck = await validateBookingWindowAndAvailability({
      hostId,
      eventTypeId: eventType.id,
      businessId: eventType.businessId ?? null,
      branchId: branchId ?? eventType.branchId ?? null,
      requestedStaffId: staffMemberId,
      start,
      durationMinutes,
      minLeadMinutes,
      timeZone: ownerTz,
    })
    if (!availabilityCheck.ok) {
      return NextResponse.json(
        { error: availabilityCheck.error },
        { status: availabilityCheck.status },
      )
    }

    const end = availabilityCheck.end
    const workingStaffIds = availabilityCheck.workingStaffIds

    // Validate custom intake form fields on the server
    const intakeSchemaFields = await listIntakeFieldsForService(eventType.id)
    const validatedIntakeAnswers: IntakeAnswerItem[] = []
    for (const field of intakeSchemaFields) {
      const val = rawAnswers?.[field.key]
      const empty =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim() === '') ||
        (Array.isArray(val) && val.length === 0)
      if (field.isRequired && empty) {
        return NextResponse.json(
          { error: `تکمیل فیلد «${field.labelFa}» الزامی است.` },
          { status: 400 },
        )
      }
      if (!empty) {
        validatedIntakeAnswers.push({
          fieldId: field.id,
          key: field.key,
          labelFa: field.labelFa,
          value: val as string | string[] | boolean | number,
        })
      }
    }

    const bufferedStart = new Date(start.getTime() - eventType.bufferBeforeMin * 60000)
    const bufferedEnd = new Date(end.getTime() + eventType.bufferAfterMin * 60000)

    const lockKeys = buildBookingResourceLockKeys({
      eventTypeId: eventType.id,
      staffIds: workingStaffIds,
    })
    const lockedResult = await withBookingResourceLocks(lockKeys, async () => {
      // Multi-staff conflict & auto-assignment resolution (only staff working this window)
      let assignedStaffId: string | null = null
      let assignedStaffName: string | null = null
      const candidateIds = workingStaffIds

      if (eventType.businessId) {

        if (candidateIds.length > 0) {
          if (eventType.capacity > 1) {
            const count = dbReady
              ? await prisma.booking.count({
                  where: {
                    eventTypeId: eventType.id,
                    status: { notIn: ['cancelled', 'rejected'] },
                    startTime: { lt: bufferedEnd },
                    endTime: { gt: bufferedStart },
                  },
                })
              : listAllBookingsInMemory().filter(
                  (b) =>
                    b.eventTypeId === eventType.id &&
                    isBookingBlockingStatus(b.status) &&
                    b.startTime < bufferedEnd &&
                    b.endTime > bufferedStart,
                ).length

            if (count >= eventType.capacity) {
              return {
                errorResponse: NextResponse.json(
                  { error: 'ظرفیت این جلسه تکمیل شده است. لطفاً زمان دیگری انتخاب کنید.' },
                  { status: 409 },
                ),
              }
            }
            assignedStaffId = candidateIds[0]
          } else {
            for (const cid of candidateIds) {
              const busy = dbReady
                ? await prisma.booking.findFirst({
                    where: {
                      staffMemberId: cid,
                      status: { notIn: ['cancelled', 'rejected'] },
                      startTime: { lt: bufferedEnd },
                      endTime: { gt: bufferedStart },
                    },
                    select: { id: true },
                  })
                : hasOverlap(hostId, eventType.id, bufferedStart, bufferedEnd, undefined, cid, 1)

              if (!busy) {
                assignedStaffId = cid
                break
              }
            }

            if (!assignedStaffId) {
              return {
                errorResponse: NextResponse.json(
                  { error: 'متخصص انتخاب‌شده در این ساعت پر است. لطفاً ساعت یا متخصص دیگری را برگزینید.' },
                  { status: 409 },
                ),
              }
            }
          }

          const staffList = await listStaffForBusiness(eventType.businessId)
          assignedStaffName =
            staffList.find((m) => m.id === assignedStaffId)?.displayName ?? null
        }
      } else {
        if (dbReady) {
          const conflicting = await prisma.booking.findFirst({
            where: {
              eventTypeId: eventType.id,
              status: { notIn: ['cancelled', 'rejected'] },
              startTime: { lt: bufferedEnd },
              endTime: { gt: bufferedStart },
            },
          })
          if (conflicting) {
            return {
              errorResponse: NextResponse.json(
                { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
                { status: 409 },
              ),
            }
          }
        } else if (
          hasOverlap(
            hostId,
            eventType.id,
            bufferedStart,
            bufferedEnd,
            undefined,
            null,
            eventType.capacity,
          )
        ) {
          return {
            errorResponse: NextResponse.json(
              { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
              { status: 409 },
            ),
          }
        }
      }

      // Resolve P2 monetization, coupon discount, per-business platform fee policy, or gym membership credit
      const feeBiz = eventType.businessId ? await getBusinessById(eventType.businessId) : null
      const feePolicy: PlatformFeePolicyInput | null = feeBiz
        ? {
            platformFeeRateBps: feeBiz.platformFeeRateBps,
            platformFeeExpiresAt: feeBiz.platformFeeExpiresAt,
          }
        : null

      let finalPaymentMethod: 'ONLINE' | 'CASH' | 'MEMBERSHIP' | 'FREE' = 'FREE'
      let finalPaymentStatus: 'UNPAID' | 'PAID' | 'REFUNDED' | 'SETTLED_CASH' = 'PAID'
      let grossAmountToman = eventType.priceToman ?? 0
      let discountAmountToman = 0
      let netAmountToman = grossAmountToman
      let basePlatformFeeToman = 0
      let platformFeeDiscountToman = 0
      let platformFeeToman = 0
      let appliedCouponId: string | null = null
      let appliedMembershipId: string | null = null

      if (requestedPaymentMethod === 'MEMBERSHIP') {
        if (!eventType.businessId || !customerMembershipId) {
          return {
            errorResponse: NextResponse.json(
              { error: 'برای رزرو با اشتراک، انتخاب بستهٔ عضویت الزامی است.' },
              { status: 400 },
            ),
          }
        }
        const creditRes = await consumeMembershipCredit({
          customerMembershipId,
          businessId: eventType.businessId,
          customerId: session?.id ?? null,
          customerPhone: attendeePhone,
        })
        if (!creditRes.ok) {
          return {
            errorResponse: NextResponse.json(
              { error: creditRes.error || 'امکان استفاده از اشتراک وجود ندارد.' },
              { status: 400 },
            ),
          }
        }
        finalPaymentMethod = 'MEMBERSHIP'
        finalPaymentStatus = 'PAID'
        grossAmountToman = 0
        discountAmountToman = 0
        netAmountToman = 0
        basePlatformFeeToman = 0
        platformFeeDiscountToman = 0
        platformFeeToman = 0
        appliedMembershipId = customerMembershipId
      } else {
        if (couponCode && couponCode.trim()) {
          if (!eventType.businessId) {
            return {
              errorResponse: NextResponse.json(
                { error: 'کد تخفیف فقط برای صفحات کسب‌وکار فعال است.' },
                { status: 400 },
              ),
            }
          }
          const couponCheck = await validateCouponCode({
            businessId: eventType.businessId,
            code: couponCode,
            grossAmountToman,
            customerId: session?.id ?? null,
            customerPhone: attendeePhone,
          })
          if (!couponCheck.valid) {
            return {
              errorResponse: NextResponse.json(
                { error: couponCheck.error || 'کد تخفیف معتبر نیست.' },
                { status: 400 },
              ),
            }
          }
          discountAmountToman = couponCheck.breakdown.discountAmountToman
          netAmountToman = couponCheck.breakdown.netAmountToman
          basePlatformFeeToman = couponCheck.breakdown.basePlatformFeeToman
          platformFeeDiscountToman = couponCheck.breakdown.platformFeeDiscountToman
          platformFeeToman = couponCheck.breakdown.platformFeeToman
          appliedCouponId = couponCheck.coupon?.id ?? null
        } else {
          const breakdown = calculatePricingBreakdown({ grossAmountToman, feePolicy })
          netAmountToman = breakdown.netAmountToman
          basePlatformFeeToman = breakdown.basePlatformFeeToman
          platformFeeDiscountToman = breakdown.platformFeeDiscountToman
          platformFeeToman = breakdown.platformFeeToman
        }

        if (netAmountToman <= 0) {
          finalPaymentMethod = 'FREE'
          finalPaymentStatus = 'PAID'
          basePlatformFeeToman = 0
          platformFeeDiscountToman = 0
          platformFeeToman = 0
        } else {
          const chosen =
            requestedPaymentMethod && requestedPaymentMethod !== 'FREE'
              ? requestedPaymentMethod
              : eventType.allowOnline
                ? 'ONLINE'
                : 'CASH'
          if (chosen === 'CASH' && !eventType.allowCash) {
            return {
              errorResponse: NextResponse.json(
                { error: 'پرداخت نقدی برای این خدمت فعال نیست.' },
                { status: 400 },
              ),
            }
          }
          if (chosen === 'ONLINE' && !eventType.allowOnline) {
            return {
              errorResponse: NextResponse.json(
                { error: 'پرداخت آنلاین برای این خدمت فعال نیست.' },
                { status: 400 },
              ),
            }
          }
          finalPaymentMethod = chosen
          finalPaymentStatus = 'UNPAID'
        }
      }

      const id = crypto.randomUUID()
      const jalaliDate = formatJalali(toJalaliDisplay(start))
      const titleFa = eventType.titleFa || eventType.title
      const initialStatus =
        isStaffManualOrigin || !eventType.requiresApproval ? 'confirmed' : 'PENDING_APPROVAL'
      const serviceMeetingUrl =
        (eventType as { meetingUrl?: string | null }).meetingUrl ?? null

      const booking: BookingRecord = {
        id,
        hostId,
        businessId: eventType.businessId ?? null,
        branchId: branchId ?? eventType.branchId ?? null,
        staffMemberId: assignedStaffId,
        staffName: assignedStaffName,
        customerId: isStaffManualOrigin ? null : (session?.id ?? null),
        eventTypeId: eventType.id,
        eventTitle: titleFa,
        attendeeName,
        attendeePhone,
        attendeeEmail: attendeeEmail || undefined,
        startTime: start,
        endTime: end,
        status: initialStatus,
        paymentMethod: finalPaymentMethod,
        paymentStatus: finalPaymentStatus,
        grossAmountToman,
        discountAmountToman,
        netAmountToman,
        basePlatformFeeToman,
        platformFeeDiscountToman,
        platformFeeToman,
        couponId: appliedCouponId,
        customerMembershipId: appliedMembershipId,
        sourceChannel: finalSourceChannel,
        bookingOrigin: finalBookingOrigin,
        meetingUrl: serviceMeetingUrl,
        notes: notes || null,
        intakeAnswers: validatedIntakeAnswers,
        jalaliDateFa: jalaliDate,
        createdAt: new Date(),
      }

      if (dbReady) {
        const txOutcome = await prisma.$transaction(async (tx) => {
          await acquirePgBookingLocks(tx, {
            eventTypeId: eventType.id,
            staffIds: candidateIds,
          })

          let txStaffId: string | null = null
          if (candidateIds.length > 0 && eventType.capacity <= 1) {
            for (const cid of candidateIds) {
              const clash = await tx.booking.findFirst({
                where: {
                  staffMemberId: cid,
                  status: { notIn: ['cancelled', 'rejected'] },
                  startTime: { lt: bufferedEnd },
                  endTime: { gt: bufferedStart },
                },
                select: { id: true },
              })
              if (!clash) {
                txStaffId = cid
                break
              }
            }
            if (!txStaffId) return { conflict: true, staffId: null }
          } else if (eventType.capacity > 1) {
            const count = await tx.booking.count({
              where: {
                eventTypeId: eventType.id,
                status: { notIn: ['cancelled', 'rejected'] },
                startTime: { lt: bufferedEnd },
                endTime: { gt: bufferedStart },
              },
            })
            if (count >= eventType.capacity) return { conflict: true, staffId: null }
            txStaffId = candidateIds[0] ?? assignedStaffId
          } else {
            const clash = await tx.booking.findFirst({
              where: {
                eventTypeId: eventType.id,
                status: { notIn: ['cancelled', 'rejected'] },
                startTime: { lt: bufferedEnd },
                endTime: { gt: bufferedStart },
              },
              select: { id: true },
            })
            if (clash) return { conflict: true, staffId: null }
          }

          await tx.booking.create({
            data: {
              id,
              eventTypeId: eventType.id,
              userId: hostId,
              businessId: eventType.businessId ?? null,
              branchId: branchId ?? eventType.branchId ?? null,
              staffMemberId: txStaffId,
              customerId: isStaffManualOrigin ? null : (session?.id ?? null),
              attendeeName,
              attendeePhone,
              attendeeEmail: attendeeEmail || null,
              startTime: start,
              endTime: end,
              status: initialStatus,
              sourceChannel: finalSourceChannel,
              bookingOrigin: finalBookingOrigin,
              meetingUrl: serviceMeetingUrl,
              notes: notes || null,
              paymentMethod: finalPaymentMethod,
              paymentStatus: finalPaymentStatus,
              grossAmountToman,
              discountAmountToman,
              netAmountToman,
              basePlatformFeeToman,
              platformFeeDiscountToman,
              platformFeeToman,
              couponId: appliedCouponId,
              customerMembershipId: appliedMembershipId,
              jalaliDateFa: jalaliDate,
            },
          })

          if (validatedIntakeAnswers.length > 0) {
            await tx.bookingIntakeAnswer.createMany({
              data: validatedIntakeAnswers.map((ans) => ({
                bookingId: id,
                fieldId: ans.fieldId,
                valueJson: ans.value as unknown as Prisma.InputJsonValue,
              })),
            })
          }

          return { conflict: false, staffId: txStaffId }
        })

        if (txOutcome.conflict) {
          return {
            errorResponse: NextResponse.json(
              { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
              { status: 409 },
            ),
          }
        }
        booking.staffMemberId = txOutcome.staffId
      }

      addBooking(booking)

      return {
        booking,
        id,
        jalaliDate,
        titleFa,
        finalPaymentMethod,
        netAmountToman,
        appliedCouponId,
      }
    })

    if ('errorResponse' in lockedResult && lockedResult.errorResponse) {
      return lockedResult.errorResponse
    }

    const {
      booking,
      id,
      jalaliDate,
      titleFa,
      finalPaymentMethod,
      netAmountToman,
      appliedCouponId,
    } = lockedResult

    if (appliedCouponId) {
      await markCouponUsed({
        couponId: appliedCouponId,
        customerId: session?.id ?? null,
        customerPhone: attendeePhone,
      })
    }

    let paymentUrl: string | null = null
    let authority: string | null = null
    const serviceDepositPercent =
      (eventType as { depositPercent?: number }).depositPercent ?? 0
    const chargeableOnlineAmount =
      serviceDepositPercent > 0 && serviceDepositPercent < 100 && netAmountToman > 0
        ? Math.min(netAmountToman, Math.max(100, Math.round((netAmountToman * serviceDepositPercent) / 100)))
        : netAmountToman

    if (eventType.businessId && netAmountToman > 0) {
      if (finalPaymentMethod === 'CASH') {
        await recordCashFeeForBooking({
          bookingId: id,
          businessId: eventType.businessId,
          netAmountToman,
          customerId: session?.id ?? null,
          customerPhone: attendeePhone,
        })
      } else if (finalPaymentMethod === 'ONLINE') {
        const origin =
          process.env.NEXT_PUBLIC_APP_URL?.trim() ||
          `${req.nextUrl.protocol}//${req.nextUrl.host}`
        const isDeposit = chargeableOnlineAmount < netAmountToman
        const gwInit = await initiateOnlinePayment({
          bookingId: id,
          businessId: eventType.businessId,
          customerId: session?.id ?? null,
          customerPhone: attendeePhone,
          gateway,
          amountToman: chargeableOnlineAmount,
          description: isDeposit
            ? `بیعانه (${serviceDepositPercent}٪) رزرو ${titleFa} — ${attendeeName}`
            : `رزرو ${titleFa} — ${attendeeName}`,
          callbackUrl: `${origin}/api/v1/payments/verify`,
        })
        paymentUrl = gwInit.paymentUrl
        authority = gwInit.transaction.authority
      }
    }

    const phone = normalizeDigits(attendeePhone).replace(/^0/, '+98 ').replace(/\s/g, '')
    // Outbox only: the dispatcher delivers the SMS after the response is sent.
    if (booking.status === 'confirmed') {
      await notifyBookingConfirmed({
        bookingId: id,
        businessId: eventType.businessId ?? null,
        customerUserId: session?.id ?? null,
        customerPhone: phone,
        customerName: attendeeName,
        eventTitle: titleFa,
        jalaliDate,
        timeLabel: timeLabel(start),
      })
    }
    await notifyOwnerNewBooking({
      bookingId: id,
      businessId: eventType.businessId ?? null,
      customerUserId: session?.id ?? null,
      customerPhone: phone,
      customerName: attendeeName,
      eventTitle: titleFa,
      jalaliDate,
      timeLabel: timeLabel(start),
    })

    if (eventType.businessId) {
      await dispatchDomainEvent({
        businessId: eventType.businessId,
        actorUserId: session?.id ?? 'guest',
        actorName: attendeeName,
        actorPhone: attendeePhone,
        actorRole: 'CUSTOMER',
        action: 'RESERVATION_CREATED',
        entityType: 'BOOKING',
        entityId: id,
        summaryFa: `ثبت رزرو جدید «${titleFa}» برای ${attendeeName} (${jalaliDate} ساعت ${timeLabel(start)})`,
        metadata: {
          bookingId: id,
          businessId: eventType.businessId,
          serviceTitle: titleFa,
          paymentMethod: finalPaymentMethod,
          netAmountToman,
          platformFeeToman: booking.platformFeeToman ?? 0,
          sourceChannel: finalSourceChannel,
          jalaliDate,
          timeLabel: timeLabel(start),
          staffName: booking.staffName ?? null,
        },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({
      success: true,
      booking: serializeBooking(booking),
      paymentUrl,
      authority,
      depositPercent: serviceDepositPercent > 0 ? serviceDepositPercent : 0,
      chargeableAmountToman: finalPaymentMethod === 'ONLINE' ? chargeableOnlineAmount : netAmountToman,
    })
  } catch (err) {
    console.error('create-booking error:', err)
    return NextResponse.json(
      { error: 'خطا در ایجاد رزرو.' },
      { status: 500 },
    )
  }
}
