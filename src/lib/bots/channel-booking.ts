// src/lib/bots/channel-booking.ts
// Shared server-side helper for Telegram & Instagram conversational bots.
// Enforces the exact same slot availability, staff conflict, capacity,
// platform fee breakdown, and notification outbox rules as web bookings.
import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  addBooking,
  hasOverlap,
  isBookingBlockingStatus,
  listAllBookingsInMemory,
  withBookingSlotLock,
  type BookingRecord,
} from '@/lib/bookings/store'
import {
  calculatePricingBreakdown,
  type PlatformFeePolicyInput,
} from '@/lib/ledger/fee'
import {
  getBusinessBySlug,
  listStaffForBusiness,
} from '@/lib/tenants/repository'
import { listServicesForHost } from '@/lib/event-types/repository'
import { resolveCandidateStaffIds } from '@/lib/scheduling/slots'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import { normalizeIranianPhone } from '@/lib/phone'
import { notifyBookingConfirmed, notifyOwnerNewBooking } from '@/lib/notifications/booking-events'
import { dispatchDomainEvent } from '@/lib/events/dispatcher'

export type BotSourceChannel = 'TELEGRAM' | 'INSTAGRAM'

function timeLabelTehran(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export async function createBotChannelBooking(params: {
  slug: string
  dateYmd: string // YYYY-MM-DD (Gregorian)
  timeHm: string // HH:MM (Tehran time)
  attendeePhone: string
  attendeeName?: string
  customerId?: string | null
  serviceId?: string
  sourceChannel: BotSourceChannel
}): Promise<
  | {
      ok: true
      booking: BookingRecord
      businessName: string
      jalaliDate: string
      timeLabel: string
    }
  | { ok: false; status: number; error: string }
> {
  const business = await getBusinessBySlug(params.slug)
  if (!business || business.status !== 'ACTIVE') {
    return { ok: false, status: 404, error: 'کسب‌وکار مورد نظر یافت نشد یا غیرفعال است.' }
  }

  const services = await listServicesForHost(business.ownerId, business.id)
  const activeServices = services.filter((s) => s.isActive)
  const selectedService = params.serviceId
    ? activeServices.find((s) => s.id === params.serviceId)
    : activeServices[0]

  if (!selectedService) {
    return { ok: false, status: 404, error: 'خدمت فعالی برای این کسب‌وکار تعریف نشده است.' }
  }

  const normalizedYmd = normalizeDigits(params.dateYmd).trim()
  const normalizedHm = normalizeDigits(params.timeHm).trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedYmd) || !/^\d{2}:\d{2}$/.test(normalizedHm)) {
    return {
      ok: false,
      status: 400,
      error: 'فرمت تاریخ یا ساعت معتبر نیست (مثال: 2027-02-06 10:00).',
    }
  }

  // Tehran is fixed UTC+03:30
  const start = new Date(`${normalizedYmd}T${normalizedHm}:00+03:30`)
  if (isNaN(start.getTime())) {
    return { ok: false, status: 400, error: 'تاریخ یا ساعت نامعتبر است.' }
  }
  const end = new Date(start.getTime() + selectedService.duration * 60000)

  const canonicalPhone = normalizeIranianPhone(params.attendeePhone)
  if (!canonicalPhone) {
    return { ok: false, status: 400, error: 'شماره همراه معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).' }
  }

  const bufferedStart = new Date(start.getTime() - selectedService.bufferBeforeMin * 60000)
  const bufferedEnd = new Date(end.getTime() + selectedService.bufferAfterMin * 60000)
  const dbReady = await isDatabaseReady()

  const candidateIds = await resolveCandidateStaffIds({
    businessId: business.id,
    branchId: selectedService.branchId ?? null,
    eventTypeId: selectedService.id,
    requestedStaffId: null,
  })

  const lockKey = `slot:${business.id}:${selectedService.id}:${normalizedYmd}:${normalizedHm}`

  return withBookingSlotLock(lockKey, async () => {
    let assignedStaffId: string | null = null
    let assignedStaffName: string | null = null

    if (candidateIds.length > 0) {
      if (selectedService.capacity > 1) {
        const count = dbReady
          ? await prisma.booking.count({
              where: {
                eventTypeId: selectedService.id,
                status: { notIn: ['cancelled', 'rejected'] },
                startTime: { lt: bufferedEnd },
                endTime: { gt: bufferedStart },
              },
            })
          : listAllBookingsInMemory().filter(
              (b) =>
                b.eventTypeId === selectedService.id &&
                isBookingBlockingStatus(b.status) &&
                b.startTime < bufferedEnd &&
                b.endTime > bufferedStart,
            ).length

        if (count >= selectedService.capacity) {
          return {
            ok: false,
            status: 409,
            error: 'ظرفیت این زمان تکمیل شده است. لطفاً ساعت دیگری انتخاب کنید.',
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
            : hasOverlap(
                business.ownerId,
                selectedService.id,
                bufferedStart,
                bufferedEnd,
                undefined,
                cid,
                1,
              )
          if (!busy) {
            assignedStaffId = cid
            break
          }
        }
        if (!assignedStaffId) {
          return {
            ok: false,
            status: 409,
            error: 'این ساعت پر است. لطفاً زمان دیگری انتخاب کنید.',
          }
        }
      }

      const staffList = await listStaffForBusiness(business.id)
      assignedStaffName =
        staffList.find((m) => m.id === assignedStaffId)?.displayName ?? null
    }

    const feePolicy: PlatformFeePolicyInput = {
      platformFeeRateBps: business.platformFeeRateBps,
      platformFeeExpiresAt: business.platformFeeExpiresAt,
    }
    const grossAmountToman = selectedService.priceToman ?? 0
    const breakdown = calculatePricingBreakdown({ grossAmountToman, feePolicy })
    const finalPaymentMethod =
      breakdown.netAmountToman <= 0
        ? 'FREE'
        : selectedService.allowCash
          ? 'CASH'
          : 'ONLINE'
    const finalPaymentStatus = finalPaymentMethod === 'FREE' ? 'PAID' : 'UNPAID'

    const id = crypto.randomUUID()
    const jalaliDate = formatJalali(toJalaliDisplay(start))
    const titleFa = selectedService.titleFa || selectedService.title
    const initialStatus = selectedService.requiresApproval ? 'PENDING_APPROVAL' : 'confirmed'
    const attendeeName = params.attendeeName?.trim() || 'مشتری ربات'

    const booking: BookingRecord = {
      id,
      hostId: business.ownerId,
      businessId: business.id,
      branchId: selectedService.branchId ?? null,
      staffMemberId: assignedStaffId,
      staffName: assignedStaffName,
      customerId: params.customerId ?? null,
      eventTypeId: selectedService.id,
      eventTitle: titleFa,
      attendeeName,
      attendeePhone: canonicalPhone,
      startTime: start,
      endTime: end,
      status: initialStatus,
      paymentMethod: finalPaymentMethod,
      paymentStatus: finalPaymentStatus,
      grossAmountToman: breakdown.grossAmountToman,
      discountAmountToman: breakdown.discountAmountToman,
      netAmountToman: breakdown.netAmountToman,
      basePlatformFeeToman: finalPaymentMethod === 'FREE' ? 0 : breakdown.basePlatformFeeToman,
      platformFeeDiscountToman:
        finalPaymentMethod === 'FREE' ? 0 : breakdown.platformFeeDiscountToman,
      platformFeeToman: finalPaymentMethod === 'FREE' ? 0 : breakdown.platformFeeToman,
      sourceChannel: params.sourceChannel,
      intakeAnswers: [],
      jalaliDateFa: jalaliDate,
      createdAt: new Date(),
    }

    if (dbReady) {
      await prisma.booking.create({
        data: {
          id,
          eventTypeId: selectedService.id,
          userId: business.ownerId,
          businessId: business.id,
          branchId: selectedService.branchId ?? null,
          staffMemberId: assignedStaffId,
          customerId: params.customerId ?? null,
          attendeeName,
          attendeePhone: canonicalPhone,
          startTime: start,
          endTime: end,
          status: initialStatus,
          sourceChannel: params.sourceChannel,
          paymentMethod: finalPaymentMethod,
          paymentStatus: finalPaymentStatus,
          grossAmountToman: booking.grossAmountToman ?? 0,
          discountAmountToman: booking.discountAmountToman ?? 0,
          netAmountToman: booking.netAmountToman ?? 0,
          basePlatformFeeToman: booking.basePlatformFeeToman ?? 0,
          platformFeeDiscountToman: booking.platformFeeDiscountToman ?? 0,
          platformFeeToman: booking.platformFeeToman ?? 0,
          jalaliDateFa: jalaliDate,
        },
      })
    }

    addBooking(booking)

    const tLabel = timeLabelTehran(start)
    await notifyBookingConfirmed({
      bookingId: id,
      businessId: business.id,
      customerUserId: params.customerId ?? null,
      customerPhone: canonicalPhone,
      customerName: attendeeName,
      eventTitle: titleFa,
      jalaliDate,
      timeLabel: tLabel,
    })
    await notifyOwnerNewBooking({
      bookingId: id,
      businessId: business.id,
      customerUserId: params.customerId ?? null,
      customerPhone: canonicalPhone,
      customerName: attendeeName,
      eventTitle: titleFa,
      jalaliDate,
      timeLabel: tLabel,
    })

    await dispatchDomainEvent({
      businessId: business.id,
      actorUserId: params.customerId ?? `bot:${params.sourceChannel.toLowerCase()}`,
      actorName: attendeeName,
      actorPhone: canonicalPhone,
      actorRole: 'CHANNEL_BOT',
      action: 'RESERVATION_CREATED',
      entityType: 'BOOKING',
      entityId: id,
      summaryFa: `ثبت رزرو از کانال ${params.sourceChannel === 'TELEGRAM' ? 'تلگرام' : 'اینستاگرام'}: «${titleFa}» برای ${attendeeName} (${jalaliDate} ساعت ${tLabel})`,
      metadata: {
        bookingId: id,
        businessId: business.id,
        serviceTitle: titleFa,
        paymentMethod: finalPaymentMethod,
        netAmountToman: booking.netAmountToman ?? 0,
        platformFeeToman: booking.platformFeeToman ?? 0,
        sourceChannel: params.sourceChannel,
        jalaliDate,
        timeLabel: tLabel,
      },
    })

    return {
      ok: true,
      booking,
      businessName: business.name,
      jalaliDate,
      timeLabel: tLabel,
    }
  })
}
