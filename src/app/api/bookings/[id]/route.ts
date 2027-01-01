// src/app/api/bookings/[id]/route.ts
// PATCH /api/bookings/:id -> approve, reject, cancel, or reschedule a booking
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import {
  acquirePgBookingLocks,
  buildBookingResourceLockKeys,
  getBookingByIdAnyHost,
  hasOverlap,
  updateBooking,
  withBookingResourceLocks,
} from '@/lib/bookings/store'
import { validateBookingWindowAndAvailability } from '@/lib/scheduling/slots'
import {
  notifyBookingCancelled,
  notifyBookingConfirmed,
  notifyBookingRescheduled,
} from '@/lib/notifications/booking-events'
import { strictBranchMatch } from '@/lib/auth/capabilities'
import { requireBusinessRole } from '@/lib/tenants/repository'
import { recordCashFeeForBooking, refundMembershipCredit } from '@/lib/finance/repository'
import { resolveEventType } from '@/lib/event-types/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { normalizeIranianPhone } from '@/lib/phone'

const patchBookingSchema = z.object({
  action: z
    .enum([
      'approve',
      'reject',
      'cancel',
      'reschedule',
      'complete',
      'no_show',
      'mark_paid_cash',
      'check_in',
      'uncheck_in',
      'set_meeting_url',
    ])
    .optional(),
  status: z.enum(['cancelled', 'confirmed', 'rejected', 'completed', 'no_show']).optional(),
  rejectionReason: z.string().trim().max(400).optional(),
  meetingUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (v) => v === '' || /^https?:\/\//i.test(v),
      'لینک جلسه باید با https:// یا http:// شروع شود.',
    )
    .nullable()
    .optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
})

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

async function canManageBooking(params: {
  bookingHostId: string | null
  bookingBusinessId: string | null
  bookingBranchId?: string | null
  bookingStaffMemberId?: string | null
  sessionUserId: string
}): Promise<boolean> {
  if (params.bookingHostId === params.sessionUserId) return true
  if (params.bookingBusinessId) {
    const member = await requireBusinessRole(
      params.bookingBusinessId,
      params.sessionUserId,
      ['OWNER', 'ADMIN', 'BRANCH_MANAGER', 'OPERATOR', 'STAFF'],
    )
    if (!member) return false
    if (!strictBranchMatch(member, params.bookingBranchId)) {
      return false
    }
    if (member.role === 'STAFF') {
      return params.bookingStaffMemberId === member.id
    }
    return true
  }
  return false
}

function isBookingCustomerOwner(params: {
  bookingCustomerId: string | null | undefined
  bookingAttendeePhone: string
  sessionUserId: string
  sessionPhone: string
}): boolean {
  if (params.bookingCustomerId && params.bookingCustomerId === params.sessionUserId) {
    return true
  }
  return normalizeIranianPhone(params.bookingAttendeePhone) === normalizeIranianPhone(params.sessionPhone)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    )
  }

  try {
    const raw = await req.json().catch(() => ({}))
    const parsed = patchBookingSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'درخواست نامعتبر است.' },
        { status: 400 },
      )
    }

    const { action, status, rejectionReason, startTime, endTime } = parsed.data
    const dbReady = await isDatabaseReady()

    // Case 1: Reschedule
    if (startTime || action === 'reschedule') {
      if (!startTime) {
        return NextResponse.json({ error: 'زمان شروع جدید الزامی است.' }, { status: 400 })
      }
      const nextStart = new Date(startTime)
      if (isNaN(nextStart.getTime())) {
        return NextResponse.json(
          { error: 'زمان شروع جدید معتبر نیست.' },
          { status: 400 },
        )
      }

      if (dbReady) {
        const existing = await prisma.booking.findUnique({
          where: { id: params.id },
          include: {
            eventType: {
              select: {
                title: true,
                titleFa: true,
                duration: true,
                capacity: true,
                bufferBeforeMin: true,
                bufferAfterMin: true,
              },
            },
          },
        })
        if (
          !existing ||
          !(await canManageBooking({
            bookingHostId: existing.userId,
            bookingBusinessId: existing.businessId,
            bookingBranchId: existing.branchId,
            bookingStaffMemberId: existing.staffMemberId,
            sessionUserId: session.id,
          }))
        ) {
          return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
        }

        const durationMinutes =
          Math.round((existing.endTime.getTime() - existing.startTime.getTime()) / 60000) ||
          existing.eventType?.duration ||
          30
        const serverEnd = new Date(nextStart.getTime() + durationMinutes * 60000)
        if (endTime) {
          const clientEnd = new Date(endTime)
          if (
            isNaN(clientEnd.getTime()) ||
            Math.abs(clientEnd.getTime() - serverEnd.getTime()) > 60_000
          ) {
            return NextResponse.json(
              { error: 'مدت زمان رزرو جدید با مدت خدمت مطابقت ندارد.' },
              { status: 400 },
            )
          }
        }

        const ownerRow = existing.userId
          ? await prisma.user.findUnique({
              where: { id: existing.userId },
              select: { timezone: true },
            })
          : null

        const avail = await validateBookingWindowAndAvailability({
          hostId: existing.userId || session.id,
          eventTypeId: existing.eventTypeId,
          businessId: existing.businessId,
          branchId: existing.branchId,
          requestedStaffId: existing.staffMemberId,
          start: nextStart,
          durationMinutes,
          skipLeadCheck: true,
          timeZone: ownerRow?.timezone,
        })
        if (!avail.ok) {
          return NextResponse.json({ error: avail.error }, { status: avail.status })
        }

        const nextEnd = avail.end
        const nextJalali = formatJalali(toJalaliDisplay(nextStart))
        const lockKeys = buildBookingResourceLockKeys({
          eventTypeId: existing.eventTypeId,
          staffIds: [existing.staffMemberId],
        })

        const capacity = Math.max(1, existing.eventType?.capacity ?? 1)
        const bufBeforeMs = Math.max(0, existing.eventType?.bufferBeforeMin ?? 0) * 60000
        const bufAfterMs = Math.max(0, existing.eventType?.bufferAfterMin ?? 0) * 60000
        const bufferedStart = new Date(nextStart.getTime() - bufBeforeMs)
        const bufferedEnd = new Date(nextEnd.getTime() + bufAfterMs)
        const nextStatus =
          existing.status === 'PENDING_APPROVAL' || existing.status === 'pending'
            ? existing.status
            : 'confirmed'

        const updatedRow = await withBookingResourceLocks(lockKeys, () =>
          prisma.$transaction(async (tx) => {
            await acquirePgBookingLocks(tx, {
              eventTypeId: existing.eventTypeId,
              staffIds: [existing.staffMemberId],
            })

            if (capacity > 1) {
              const count = await tx.booking.count({
                where: {
                  id: { not: params.id },
                  eventTypeId: existing.eventTypeId,
                  status: { notIn: ['cancelled', 'rejected'] },
                  startTime: { lt: bufferedEnd },
                  endTime: { gt: bufferedStart },
                },
              })
              if (count >= capacity) return null
            } else {
              const conflict = await tx.booking.findFirst({
                where: {
                  id: { not: params.id },
                  ...(existing.staffMemberId
                    ? { staffMemberId: existing.staffMemberId }
                    : { eventTypeId: existing.eventTypeId }),
                  status: { notIn: ['cancelled', 'rejected'] },
                  startTime: { lt: bufferedEnd },
                  endTime: { gt: bufferedStart },
                },
                select: { id: true },
              })
              if (conflict) return null
            }

            return tx.booking.update({
              where: { id: params.id },
              data: {
                startTime: nextStart,
                endTime: nextEnd,
                jalaliDateFa: nextJalali,
                status: nextStatus,
              },
            })
          }),
        )

        if (!updatedRow) {
          return NextResponse.json(
            { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
            { status: 409 },
          )
        }

        const phone = normalizeDigits(existing.attendeePhone)
          .replace(/^0/, '+98 ')
          .replace(/\s/g, '')

        await notifyBookingRescheduled({
          bookingId: params.id,
          businessId: existing.businessId ?? null,
          customerUserId: existing.customerId ?? null,
          customerPhone: phone,
          customerName: existing.attendeeName,
          eventTitle: existing.eventType?.titleFa || existing.eventType?.title || 'رویداد',
          jalaliDate: nextJalali,
          timeLabel: timeLabel(nextStart),
          previousJalaliDate:
            existing.jalaliDateFa || formatJalali(toJalaliDisplay(existing.startTime)),
          previousTimeLabel: timeLabel(existing.startTime),
        })

        if (existing.businessId) {
          await dispatchDomainEvent({
            businessId: existing.businessId,
            branchId: existing.branchId ?? null,
            actorUserId: session.id,
            actorName: session.name ?? null,
            actorPhone: session.phoneNumber,
            action: 'BOOKING_RESCHEDULED',
            entityType: 'BOOKING',
            entityId: params.id,
            summaryFa: `تغییر زمان نوبت «${existing.attendeeName}» به ${nextJalali} ساعت ${timeLabel(nextStart)}`,
            metadata: { businessId: existing.businessId, newJalaliDate: nextJalali, newTime: timeLabel(nextStart) },
            ipAddress: extractRequestIp(req),
          })
        }

        return NextResponse.json({
          success: true,
          message: 'زمان رزرو تغییر کرد.',
          booking: {
            id: updatedRow.id,
            startTime: updatedRow.startTime.toISOString(),
            endTime: updatedRow.endTime.toISOString(),
            jalaliDate: nextJalali,
            timeLabel: timeLabel(nextStart),
            status: updatedRow.status,
          },
        })
      }

      const existing = getBookingByIdAnyHost(params.id)
      if (
        !existing ||
        !(await canManageBooking({
          bookingHostId: existing.hostId,
          bookingBusinessId: existing.businessId ?? null,
          bookingBranchId: existing.branchId ?? null,
          bookingStaffMemberId: existing.staffMemberId ?? null,
          sessionUserId: session.id,
        }))
      ) {
        return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
      }

      const durationMinutes =
        Math.round((existing.endTime.getTime() - existing.startTime.getTime()) / 60000) || 30
      const serverEnd = new Date(nextStart.getTime() + durationMinutes * 60000)
      if (endTime) {
        const clientEnd = new Date(endTime)
        if (
          isNaN(clientEnd.getTime()) ||
          Math.abs(clientEnd.getTime() - serverEnd.getTime()) > 60_000
        ) {
          return NextResponse.json(
            { error: 'مدت زمان رزرو جدید با مدت خدمت مطابقت ندارد.' },
            { status: 400 },
          )
        }
      }

      const avail = await validateBookingWindowAndAvailability({
        hostId: existing.hostId,
        eventTypeId: existing.eventTypeId,
        businessId: existing.businessId ?? null,
        branchId: existing.branchId ?? null,
        requestedStaffId: existing.staffMemberId ?? null,
        start: nextStart,
        durationMinutes,
        skipLeadCheck: true,
      })
      if (!avail.ok) {
        return NextResponse.json({ error: avail.error }, { status: avail.status })
      }
      const nextEnd = avail.end
      const nextJalali = formatJalali(toJalaliDisplay(nextStart))

      const evt = await resolveEventType(existing.eventTypeId, existing.hostId)
      const memCapacity = Math.max(1, evt?.capacity ?? 1)
      const memBufBeforeMs = Math.max(0, evt?.bufferBeforeMin ?? 0) * 60000
      const memBufAfterMs = Math.max(0, evt?.bufferAfterMin ?? 0) * 60000
      const memBufferedStart = new Date(nextStart.getTime() - memBufBeforeMs)
      const memBufferedEnd = new Date(nextEnd.getTime() + memBufAfterMs)
      const memNextStatus =
        existing.status === 'PENDING_APPROVAL' || existing.status === 'pending'
          ? existing.status
          : 'confirmed'

      const memLockKeys = buildBookingResourceLockKeys({
        eventTypeId: existing.eventTypeId,
        staffIds: [existing.staffMemberId],
      })
      const updated = await withBookingResourceLocks(memLockKeys, async () => {
        if (
          hasOverlap(
            existing.hostId,
            existing.eventTypeId,
            memBufferedStart,
            memBufferedEnd,
            params.id,
            memCapacity > 1 ? null : existing.staffMemberId,
            memCapacity,
          )
        ) {
          return null
        }
        return updateBooking(
          params.id,
          existing.hostId,
          {
            startTime: nextStart,
            endTime: nextEnd,
            jalaliDateFa: nextJalali,
            status: memNextStatus,
          },
          true,
        )
      })
      if (!updated) {
        return NextResponse.json(
          { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
          { status: 409 },
        )
      }

      const phone = normalizeDigits(existing.attendeePhone)
        .replace(/^0/, '+98 ')
        .replace(/\s/g, '')

      await notifyBookingRescheduled({
        bookingId: params.id,
        businessId: existing.businessId ?? null,
        customerUserId: existing.customerId ?? null,
        customerPhone: phone,
        customerName: existing.attendeeName,
        eventTitle: existing.eventTitle,
        jalaliDate: nextJalali,
        timeLabel: timeLabel(nextStart),
        previousJalaliDate: existing.jalaliDateFa,
        previousTimeLabel: timeLabel(existing.startTime),
      })

      if (existing.businessId) {
        await dispatchDomainEvent({
          businessId: existing.businessId,
          branchId: existing.branchId ?? null,
          actorUserId: session.id,
          actorName: session.name ?? null,
          actorPhone: session.phoneNumber,
          action: 'BOOKING_RESCHEDULED',
          entityType: 'BOOKING',
          entityId: params.id,
          summaryFa: `تغییر زمان نوبت «${existing.attendeeName}» به ${nextJalali} ساعت ${timeLabel(nextStart)}`,
          metadata: { businessId: existing.businessId, newJalaliDate: nextJalali, newTime: timeLabel(nextStart) },
          ipAddress: extractRequestIp(req),
        })
      }

      return NextResponse.json({
        success: true,
        message: 'زمان رزرو تغییر کرد.',
        booking: {
          id: updated?.id ?? params.id,
          startTime: nextStart.toISOString(),
          endTime: nextEnd.toISOString(),
          jalaliDate: nextJalali,
          timeLabel: timeLabel(nextStart),
          status: memNextStatus,
        },
      })
    }

    // Case 1.5: Operational actions (mark_paid_cash, check_in, uncheck_in, set_meeting_url)
    if (
      action === 'mark_paid_cash' ||
      action === 'check_in' ||
      action === 'uncheck_in' ||
      action === 'set_meeting_url'
    ) {
      if (dbReady) {
        const existing = await prisma.booking.findUnique({ where: { id: params.id } })
        if (!existing) {
          return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
        }
        const ok = await canManageBooking({
          bookingHostId: existing.userId,
          bookingBusinessId: existing.businessId,
          bookingBranchId: existing.branchId,
          bookingStaffMemberId: existing.staffMemberId,
          sessionUserId: session.id,
        })
        if (!ok) {
          return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
        }
        const data: Record<string, unknown> = {}
        if (action === 'mark_paid_cash') data.paymentStatus = 'SETTLED_CASH'
        if (action === 'check_in') data.checkedInAt = new Date()
        if (action === 'uncheck_in') data.checkedInAt = null
        if (action === 'set_meeting_url') data.meetingUrl = parsed.data.meetingUrl || null

        const updated = await prisma.booking.update({ where: { id: params.id }, data })
        if (action === 'mark_paid_cash' && existing.businessId && existing.netAmountToman > 0) {
          await recordCashFeeForBooking({
            bookingId: existing.id,
            businessId: existing.businessId,
            netAmountToman: existing.netAmountToman,
            customerId: existing.customerId ?? null,
            customerPhone: existing.attendeePhone,
          })
        }
        if (existing.businessId) {
          await dispatchDomainEvent({
            businessId: existing.businessId,
            branchId: existing.branchId ?? null,
            actorUserId: session.id,
            actorName: session.name ?? null,
            actorPhone: session.phoneNumber,
            action: 'BOOKING_UPDATED',
            entityType: 'BOOKING',
            entityId: params.id,
            summaryFa:
              action === 'mark_paid_cash'
                ? `تسویهٔ نقدی نوبت «${existing.attendeeName}» ثبت شد`
                : action === 'check_in'
                  ? `حضور «${existing.attendeeName}» ثبت شد`
                  : action === 'uncheck_in'
                    ? `ثبت حضور «${existing.attendeeName}» لغو شد`
                    : `لینک جلسهٔ آنلاین نوبت «${existing.attendeeName}» بروزرسانی شد`,
            metadata: { action },
            ipAddress: extractRequestIp(req),
          })
        }
        return NextResponse.json({
          success: true,
          paymentStatus: updated.paymentStatus,
          checkedInAt: updated.checkedInAt ? updated.checkedInAt.toISOString() : null,
          meetingUrl: updated.meetingUrl ?? null,
        })
      }

      const memExisting = getBookingByIdAnyHost(params.id)
      if (!memExisting) {
        return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
      }
      const ok = await canManageBooking({
        bookingHostId: memExisting.hostId,
        bookingBusinessId: memExisting.businessId ?? null,
        bookingBranchId: memExisting.branchId ?? null,
        bookingStaffMemberId: memExisting.staffMemberId ?? null,
        sessionUserId: session.id,
      })
      if (!ok) {
        return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
      }
      const patch: Parameters<typeof updateBooking>[2] = {}
      if (action === 'mark_paid_cash') patch.paymentStatus = 'SETTLED_CASH'
      if (action === 'check_in') patch.checkedInAt = new Date()
      if (action === 'uncheck_in') patch.checkedInAt = null
      if (action === 'set_meeting_url') patch.meetingUrl = parsed.data.meetingUrl || null

      const updated = updateBooking(params.id, memExisting.hostId, patch, true)
      if (action === 'mark_paid_cash' && memExisting.businessId && (memExisting.netAmountToman ?? 0) > 0) {
        await recordCashFeeForBooking({
          bookingId: memExisting.id,
          businessId: memExisting.businessId,
          netAmountToman: memExisting.netAmountToman ?? 0,
          customerId: memExisting.customerId ?? null,
          customerPhone: memExisting.attendeePhone,
        })
      }
      if (memExisting.businessId) {
        await dispatchDomainEvent({
          businessId: memExisting.businessId,
          branchId: memExisting.branchId ?? null,
          actorUserId: session.id,
          actorName: session.name ?? null,
          actorPhone: session.phoneNumber,
          action: 'BOOKING_UPDATED',
          entityType: 'BOOKING',
          entityId: params.id,
          summaryFa:
            action === 'mark_paid_cash'
              ? `تسویهٔ نقدی نوبت «${memExisting.attendeeName}» ثبت شد`
              : action === 'check_in'
                ? `حضور «${memExisting.attendeeName}» ثبت شد`
                : action === 'uncheck_in'
                  ? `ثبت حضور «${memExisting.attendeeName}» لغو شد`
                  : `لینک جلسهٔ آنلاین نوبت «${memExisting.attendeeName}» بروزرسانی شد`,
          metadata: { action },
          ipAddress: extractRequestIp(req),
        })
      }
      return NextResponse.json({
        success: true,
        paymentStatus: updated?.paymentStatus ?? memExisting.paymentStatus,
        checkedInAt: updated?.checkedInAt ? updated.checkedInAt.toISOString() : null,
        meetingUrl: updated?.meetingUrl ?? null,
      })
    }

    // Case 2: Approve / Reject / Cancel / Complete / No-Show
    const targetStatus =
      action === 'approve'
        ? 'confirmed'
        : action === 'reject'
          ? 'rejected'
          : action === 'complete'
            ? 'completed'
            : action === 'no_show'
              ? 'no_show'
              : status || (action === 'cancel' ? 'cancelled' : null)

    if (!targetStatus) {
      return NextResponse.json(
        { error: 'وضعیت درخواستی پشتیبانی نمی‌شود.' },
        { status: 400 },
      )
    }

    if (dbReady) {
      const existing = await prisma.booking.findUnique({
        where: { id: params.id },
        include: { eventType: { select: { title: true, titleFa: true } } },
      })
      const isManager = existing
        ? await canManageBooking({
            bookingHostId: existing.userId,
            bookingBusinessId: existing.businessId,
            bookingBranchId: existing.branchId,
            bookingStaffMemberId: existing.staffMemberId,
            sessionUserId: session.id,
          })
        : false
      const isCustomerCancel =
        existing &&
        targetStatus === 'cancelled' &&
        isBookingCustomerOwner({
          bookingCustomerId: existing.customerId,
          bookingAttendeePhone: existing.attendeePhone,
          sessionUserId: session.id,
          sessionPhone: session.phoneNumber,
        })

      if (!existing || (!isManager && !isCustomerCancel)) {
        return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
      }
      if (
        (targetStatus === 'completed' || targetStatus === 'no_show') &&
        (existing.status === 'cancelled' || existing.status === 'rejected')
      ) {
        return NextResponse.json(
          { error: 'امکان تغییر وضعیت نوبت لغو یا ردشده وجود ندارد.' },
          { status: 400 },
        )
      }

      await prisma.booking.update({
        where: { id: params.id },
        data: {
          status: targetStatus,
          ...(rejectionReason ? { rejectionReason } : {}),
        },
      })

      if (
        (targetStatus === 'cancelled' || targetStatus === 'rejected') &&
        existing.status !== 'cancelled' &&
        existing.status !== 'rejected' &&
        existing.customerMembershipId
      ) {
        await refundMembershipCredit(existing.customerMembershipId)
      }

      const phone = normalizeDigits(existing.attendeePhone)
        .replace(/^0/, '+98 ')
        .replace(/\s/g, '')

      const eventTitle = existing.eventType?.titleFa || existing.eventType?.title || 'رویداد'
      const jDate = existing.jalaliDateFa || formatJalali(toJalaliDisplay(existing.startTime))
      const bookingCtx = {
        bookingId: params.id,
        businessId: existing.businessId ?? null,
        customerUserId: existing.customerId ?? null,
        customerPhone: phone,
        customerName: existing.attendeeName,
        eventTitle,
        jalaliDate: jDate,
        timeLabel: timeLabel(existing.startTime),
      }
      if (targetStatus === 'confirmed') {
        await notifyBookingConfirmed(bookingCtx)
      } else if (targetStatus === 'cancelled' || targetStatus === 'rejected') {
        await notifyBookingCancelled(bookingCtx)
      }

      if (existing.businessId) {
        const auditAction =
          targetStatus === 'confirmed'
            ? 'BOOKING_APPROVED'
            : targetStatus === 'rejected'
              ? 'BOOKING_REJECTED'
              : targetStatus === 'completed' || targetStatus === 'no_show'
                ? 'BOOKING_UPDATED'
                : 'BOOKING_CANCELLED'
        const label =
          targetStatus === 'confirmed'
            ? 'تایید'
            : targetStatus === 'rejected'
              ? 'رد'
              : targetStatus === 'completed'
                ? 'تکمیل'
                : targetStatus === 'no_show'
                  ? 'ثبت عدم حضور'
                  : 'لغو'
        await dispatchDomainEvent({
          businessId: existing.businessId,
          branchId: existing.branchId ?? null,
          actorUserId: session.id,
          actorName: session.name ?? existing.attendeeName,
          actorPhone: session.phoneNumber,
          actorRole: isManager ? undefined : 'CUSTOMER',
          action: auditAction,
          entityType: 'BOOKING',
          entityId: params.id,
          summaryFa: isManager
            ? `${label} نوبت «${existing.attendeeName}» برای «${eventTitle}» (${jDate})`
            : `لغو نوبت توسط مشتری «${existing.attendeeName}» برای «${eventTitle}» (${jDate})`,
          metadata: { businessId: existing.businessId, status: targetStatus, rejectionReason: rejectionReason ?? null },
          ipAddress: extractRequestIp(req),
        })
      }

      return NextResponse.json({
        success: true,
        status: targetStatus,
        rejectionReason: rejectionReason ?? null,
      })
    }

    const memExisting = getBookingByIdAnyHost(params.id)
    const isMemManager = memExisting
      ? await canManageBooking({
          bookingHostId: memExisting.hostId,
          bookingBusinessId: memExisting.businessId ?? null,
          bookingBranchId: memExisting.branchId ?? null,
          bookingStaffMemberId: memExisting.staffMemberId ?? null,
          sessionUserId: session.id,
        })
      : false
    const isMemCustomerCancel =
      memExisting &&
      targetStatus === 'cancelled' &&
      isBookingCustomerOwner({
        bookingCustomerId: memExisting.customerId,
        bookingAttendeePhone: memExisting.attendeePhone,
        sessionUserId: session.id,
        sessionPhone: session.phoneNumber,
      })

    if (!memExisting || (!isMemManager && !isMemCustomerCancel)) {
      return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
    }
    if (
      (targetStatus === 'completed' || targetStatus === 'no_show') &&
      (memExisting.status === 'cancelled' || memExisting.status === 'rejected')
    ) {
      return NextResponse.json(
        { error: 'امکان تغییر وضعیت نوبت لغو یا ردشده وجود ندارد.' },
        { status: 400 },
      )
    }

    updateBooking(
      params.id,
      memExisting.hostId,
      {
        status: targetStatus,
        ...(rejectionReason !== undefined ? { rejectionReason } : {}),
      },
      true,
    )

    if (
      (targetStatus === 'cancelled' || targetStatus === 'rejected') &&
      memExisting.status !== 'cancelled' &&
      memExisting.status !== 'rejected' &&
      memExisting.customerMembershipId
    ) {
      await refundMembershipCredit(memExisting.customerMembershipId)
    }

    const phone = normalizeDigits(memExisting.attendeePhone)
      .replace(/^0/, '+98 ')
      .replace(/\s/g, '')

    if (targetStatus === 'confirmed') {
      await notifyBookingConfirmed({
        bookingId: params.id,
        businessId: memExisting.businessId ?? null,
        customerUserId: memExisting.customerId ?? null,
        customerPhone: phone,
        customerName: memExisting.attendeeName,
        eventTitle: memExisting.eventTitle,
        jalaliDate: memExisting.jalaliDateFa,
        timeLabel: timeLabel(memExisting.startTime),
      })
    } else if (targetStatus === 'cancelled' || targetStatus === 'rejected') {
      await notifyBookingCancelled({
        bookingId: params.id,
        businessId: memExisting.businessId ?? null,
        customerUserId: memExisting.customerId ?? null,
        customerPhone: phone,
        customerName: memExisting.attendeeName,
        eventTitle: memExisting.eventTitle,
        jalaliDate: memExisting.jalaliDateFa,
        timeLabel: timeLabel(memExisting.startTime),
      })
    }

    if (memExisting.businessId) {
      const auditAction =
        targetStatus === 'confirmed'
          ? 'BOOKING_APPROVED'
          : targetStatus === 'rejected'
            ? 'BOOKING_REJECTED'
            : targetStatus === 'completed' || targetStatus === 'no_show'
              ? 'BOOKING_UPDATED'
              : 'BOOKING_CANCELLED'
      const label =
        targetStatus === 'confirmed'
          ? 'تایید'
          : targetStatus === 'rejected'
            ? 'رد'
            : targetStatus === 'completed'
              ? 'تکمیل'
              : targetStatus === 'no_show'
                ? 'ثبت عدم حضور'
                : 'لغو'
      await dispatchDomainEvent({
        businessId: memExisting.businessId,
        branchId: memExisting.branchId ?? null,
        actorUserId: session.id,
        actorName: session.name ?? memExisting.attendeeName,
        actorPhone: session.phoneNumber,
        actorRole: isMemManager ? undefined : 'CUSTOMER',
        action: auditAction,
        entityType: 'BOOKING',
        entityId: params.id,
        summaryFa: isMemManager
          ? `${label} نوبت «${memExisting.attendeeName}» برای «${memExisting.eventTitle}» (${memExisting.jalaliDateFa})`
          : `لغو نوبت توسط مشتری «${memExisting.attendeeName}» برای «${memExisting.eventTitle}» (${memExisting.jalaliDateFa})`,
        metadata: { businessId: memExisting.businessId, status: targetStatus, rejectionReason: rejectionReason ?? null },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({
      success: true,
      status: targetStatus,
      rejectionReason: rejectionReason ?? null,
    })
  } catch (err) {
    console.error('patch-booking error:', err)
    return NextResponse.json(
      { error: 'خطا در بروزرسانی نوبت.' },
      { status: 500 },
    )
  }
}
