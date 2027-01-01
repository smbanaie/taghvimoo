// src/lib/bots/channel-booking.ts
// Shared server-side helper for Telegram & Instagram conversational bots.
// Enforces strict Gregorian calendar validation, IANA timezone conversion,
// min lead time, unified slot lock key, PostgreSQL advisory-locked DB re-check,
// platform fee breakdown, and notification outbox rules (H1).
import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  acquirePgBookingLocks,
  addBooking,
  buildBookingResourceLockKeys,
  hasOverlap,
  isBookingBlockingStatus,
  listAllBookingsInMemory,
  withBookingResourceLocks,
  type BookingRecord,
} from '@/lib/bookings/store'
import {
  calculatePricingBreakdown,
  type PlatformFeePolicyInput,
} from '@/lib/ledger/fee'
import { autoAddBusinessToDefaultListOnBooking } from '@/lib/customer/lists'
import {
  getBusinessBySlug,
  listIntakeFieldsForService,
  listStaffForBusiness,
} from '@/lib/tenants/repository'
import { verifyAccessPasscode } from '@/lib/tenants/passcode'
import { listServicesForHost } from '@/lib/event-types/repository'
import {
  resolveValidTimeZone,
  validateBookingWindowAndAvailability,
} from '@/lib/scheduling/slots'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import { normalizeIranianPhone } from '@/lib/phone'
import { notifyBookingConfirmed, notifyOwnerNewBooking } from '@/lib/notifications/booking-events'
import { dispatchDomainEvent } from '@/lib/events/dispatcher'

export type BotSourceChannel = 'TELEGRAM' | 'INSTAGRAM'

function timeLabelInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function parseStrictZonedDateTime(
  ymd: string,
  hm: string,
  timeZone: string,
): Date | null {
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  const hmMatch = /^(\d{2}):(\d{2})$/.exec(hm)
  if (!ymdMatch || !hmMatch) return null

  const year = Number(ymdMatch[1])
  const month = Number(ymdMatch[2])
  const day = Number(ymdMatch[3])
  const hour = Number(hmMatch[1])
  const minute = Number(hmMatch[2])

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null
  }

  // Reject Gregorian calendar rollover (e.g. 2027-02-31 -> 2027-03-03)
  const calendarCheck = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null
  }

  const guessUtc = calendarCheck.getTime()
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const getParts = (ms: number) => {
    const parts = formatter.formatToParts(new Date(ms))
    const map: Record<string, number> = {}
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value)
    }
    const h = map.hour === 24 ? 0 : map.hour
    return Date.UTC(map.year, map.month - 1, map.day, h, map.minute, map.second ?? 0)
  }

  const firstOffset = getParts(guessUtc) - guessUtc
  let resolved = guessUtc - firstOffset
  const refinedOffset = getParts(resolved) - resolved
  if (refinedOffset !== firstOffset) {
    resolved = guessUtc - refinedOffset
  }
  return new Date(resolved)
}

export async function createBotChannelBooking(params: {
  slug: string
  dateYmd: string
  timeHm: string
  attendeePhone: string
  attendeeName?: string
  customerId?: string | null
  serviceId?: string
  accessCode?: string | null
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
  if (
    business.accessPasscodeHash &&
    !verifyAccessPasscode(params.accessCode, business.accessPasscodeHash)
  ) {
    return {
      ok: false,
      status: 403,
      error: 'این کسب‌وکار خصوصی است و برای رزرو به رمز دسترسی معتبر نیاز دارد.',
    }
  }

  const services = await listServicesForHost(business.ownerId, business.id)
  const activeServices = services.filter((s) => s.isActive)
  const selectedService = params.serviceId
    ? activeServices.find((s) => s.id === params.serviceId)
    : activeServices[0]

  if (!selectedService) {
    return { ok: false, status: 404, error: 'خدمت فعالی برای این کسب‌وکار تعریف نشده است.' }
  }

  const intakeFields = await listIntakeFieldsForService(selectedService.id)
  if (intakeFields.some((f) => f.isRequired)) {
    return {
      ok: false,
      status: 400,
      error: 'این خدمت دارای فرم پرسشنامهٔ الزامی است؛ لطفاً رزرو را از طریق صفحهٔ وب کسب‌وکار تکمیل کنید.',
    }
  }

  const dbReady = await isDatabaseReady()
  const ownerTz = dbReady
    ? (
        await prisma.user.findUnique({
          where: { id: business.ownerId },
          select: { timezone: true },
        })
      )?.timezone
    : null
  const timeZone = resolveValidTimeZone(ownerTz)
  const normalizedYmd = normalizeDigits(params.dateYmd).trim()
  const normalizedHm = normalizeDigits(params.timeHm).trim()
  const start = parseStrictZonedDateTime(normalizedYmd, normalizedHm, timeZone)
  if (!start || isNaN(start.getTime())) {
    return {
      ok: false,
      status: 400,
      error: 'تاریخ یا ساعت معتبر نیست (مثال: 2027-02-06 10:00).',
    }
  }

  const minLeadMinutes = Math.max(0, selectedService.bookingMinLead ?? 60)
  const availabilityCheck = await validateBookingWindowAndAvailability({
    hostId: business.ownerId,
    eventTypeId: selectedService.id,
    businessId: business.id,
    branchId: selectedService.branchId ?? null,
    requestedStaffId: null,
    start,
    durationMinutes: selectedService.duration,
    minLeadMinutes,
    timeZone,
  })
  if (!availabilityCheck.ok) {
    return { ok: false, status: availabilityCheck.status, error: availabilityCheck.error }
  }

  const end = availabilityCheck.end
  const workingStaffIds = availabilityCheck.workingStaffIds

  const canonicalPhone = normalizeIranianPhone(params.attendeePhone)
  if (!canonicalPhone) {
    return { ok: false, status: 400, error: 'شماره همراه معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).' }
  }

  const bufferedStart = new Date(start.getTime() - selectedService.bufferBeforeMin * 60000)
  const bufferedEnd = new Date(end.getTime() + selectedService.bufferAfterMin * 60000)

  const lockKeys = buildBookingResourceLockKeys({
    eventTypeId: selectedService.id,
    staffIds: workingStaffIds,
  })

  return withBookingResourceLocks(lockKeys, async () => {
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
    const staffList = await listStaffForBusiness(business.id)
    const candidateIds = workingStaffIds

    let assignedStaffId: string | null = null
    let assignedStaffName: string | null = null

    if (dbReady) {
      const txResult = await prisma.$transaction(async (tx) => {
        await acquirePgBookingLocks(tx, {
          eventTypeId: selectedService.id,
          staffIds: candidateIds,
        })

        let pickedStaffId: string | null = null
        if (candidateIds.length > 0) {
          if (selectedService.capacity > 1) {
            const count = await tx.booking.count({
              where: {
                eventTypeId: selectedService.id,
                status: { notIn: ['cancelled', 'rejected'] },
                startTime: { lt: bufferedEnd },
                endTime: { gt: bufferedStart },
              },
            })
            if (count >= selectedService.capacity) {
              return {
                conflict: 'ظرفیت این زمان تکمیل شده است. لطفاً ساعت دیگری انتخاب کنید.',
              }
            }
            pickedStaffId = candidateIds[0]
          } else {
            for (const cid of candidateIds) {
              const busy = await tx.booking.findFirst({
                where: {
                  staffMemberId: cid,
                  status: { notIn: ['cancelled', 'rejected'] },
                  startTime: { lt: bufferedEnd },
                  endTime: { gt: bufferedStart },
                },
                select: { id: true },
              })
              if (!busy) {
                pickedStaffId = cid
                break
              }
            }
            if (!pickedStaffId) {
              return { conflict: 'این ساعت پر است. لطفاً زمان دیگری انتخاب کنید.' }
            }
          }
        } else {
          const clash = await tx.booking.findFirst({
            where: {
              eventTypeId: selectedService.id,
              status: { notIn: ['cancelled', 'rejected'] },
              startTime: { lt: bufferedEnd },
              endTime: { gt: bufferedStart },
            },
            select: { id: true },
          })
          if (clash) {
            return { conflict: 'این ساعت پر است. لطفاً زمان دیگری انتخاب کنید.' }
          }
        }

        await tx.booking.create({
          data: {
            id,
            eventTypeId: selectedService.id,
            userId: business.ownerId,
            businessId: business.id,
            branchId: selectedService.branchId ?? null,
            staffMemberId: pickedStaffId,
            customerId: params.customerId ?? null,
            attendeeName,
            attendeePhone: canonicalPhone,
            startTime: start,
            endTime: end,
            status: initialStatus,
            sourceChannel: params.sourceChannel,
            bookingOrigin: 'ONLINE',
            meetingUrl: selectedService.meetingUrl ?? null,
            paymentMethod: finalPaymentMethod,
            paymentStatus: finalPaymentStatus,
            grossAmountToman: breakdown.grossAmountToman,
            discountAmountToman: breakdown.discountAmountToman,
            netAmountToman: breakdown.netAmountToman,
            basePlatformFeeToman: finalPaymentMethod === 'FREE' ? 0 : breakdown.basePlatformFeeToman,
            platformFeeDiscountToman:
              finalPaymentMethod === 'FREE' ? 0 : breakdown.platformFeeDiscountToman,
            platformFeeToman: finalPaymentMethod === 'FREE' ? 0 : breakdown.platformFeeToman,
            jalaliDateFa: jalaliDate,
          },
        })

        return { conflict: null, pickedStaffId }
      })

      if (txResult.conflict) {
        return { ok: false, status: 409, error: txResult.conflict }
      }
      assignedStaffId = txResult.pickedStaffId ?? null
    } else {
      if (candidateIds.length > 0) {
        if (selectedService.capacity > 1) {
          const count = listAllBookingsInMemory().filter(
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
            const busy = hasOverlap(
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
      } else if (
        hasOverlap(
          business.ownerId,
          selectedService.id,
          bufferedStart,
          bufferedEnd,
          undefined,
          undefined,
          selectedService.capacity,
        )
      ) {
        return {
          ok: false,
          status: 409,
          error: 'این ساعت پر است. لطفاً زمان دیگری انتخاب کنید.',
        }
      }
    }

    if (assignedStaffId) {
      assignedStaffName =
        staffList.find((m) => m.id === assignedStaffId)?.displayName ?? null
    }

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
      bookingOrigin: 'ONLINE',
      meetingUrl: selectedService.meetingUrl ?? null,
      intakeAnswers: [],
      jalaliDateFa: jalaliDate,
      createdAt: new Date(),
    }

    addBooking(booking)

    if (params.customerId) {
      await autoAddBusinessToDefaultListOnBooking({
        customerId: params.customerId,
        businessId: business.id,
        serviceTitle: titleFa,
        bookedAt: booking.createdAt,
      })
    }

    const tLabel = timeLabelInZone(start, timeZone)
    if (initialStatus === 'confirmed') {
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
    }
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
