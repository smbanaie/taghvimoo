// src/app/api/bookings/[id]/route.ts
// PATCH /api/bookings/:id -> approve, reject, cancel, or reschedule a booking
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import {
  getBookingByIdAnyHost,
  hasOverlap,
  updateBooking,
} from '@/lib/bookings/store'
import {
  notifyBookingCancelled,
  notifyBookingConfirmed,
  notifyBookingRescheduled,
} from '@/lib/notifications/booking-events'
import { isBranchScopedMember } from '@/lib/auth/capabilities'
import { requireBusinessRole } from '@/lib/tenants/repository'
import { refundMembershipCredit } from '@/lib/finance/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { normalizeIranianPhone } from '@/lib/phone'

const patchBookingSchema = z.object({
  action: z.enum(['approve', 'reject', 'cancel', 'reschedule']).optional(),
  status: z.enum(['cancelled', 'confirmed', 'rejected']).optional(),
  rejectionReason: z.string().trim().max(400).optional(),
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
    if (
      isBranchScopedMember(member) &&
      params.bookingBranchId &&
      params.bookingBranchId !== member.branchId
    ) {
      return false
    }
    if (member.role === 'STAFF' && params.bookingStaffMemberId) {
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
          include: { eventType: { select: { title: true, titleFa: true, duration: true, capacity: true } } },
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

        const durationMs =
          existing.endTime.getTime() - existing.startTime.getTime() ||
          (existing.eventType?.duration ?? 30) * 60000
        const nextEnd = endTime
          ? new Date(endTime)
          : new Date(nextStart.getTime() + durationMs)

        if (isNaN(nextEnd.getTime()) || nextEnd <= nextStart) {
          return NextResponse.json(
            { error: 'بازه زمانی جدید معتبر نیست.' },
            { status: 400 },
          )
        }

        const conflict = await prisma.booking.findFirst({
          where: {
            id: { not: params.id },
            ...(existing.staffMemberId
              ? { staffMemberId: existing.staffMemberId }
              : { eventTypeId: existing.eventTypeId }),
            status: { notIn: ['cancelled', 'rejected'] },
            startTime: { lt: nextEnd },
            endTime: { gt: nextStart },
          },
          select: { id: true },
        })
        if (conflict) {
          return NextResponse.json(
            { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
            { status: 409 },
          )
        }

        const nextJalali = formatJalali(toJalaliDisplay(nextStart))
        const updatedRow = await prisma.booking.update({
          where: { id: params.id },
          data: {
            startTime: nextStart,
            endTime: nextEnd,
            jalaliDateFa: nextJalali,
            status: 'confirmed',
          },
        })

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

      const durationMs = existing.endTime.getTime() - existing.startTime.getTime() || 30 * 60000
      const nextEnd = endTime
        ? new Date(endTime)
        : new Date(nextStart.getTime() + durationMs)

      if (isNaN(nextEnd.getTime()) || nextEnd <= nextStart) {
        return NextResponse.json(
          { error: 'بازه زمانی جدید معتبر نیست.' },
          { status: 400 },
        )
      }

      if (
        hasOverlap(
          existing.hostId,
          existing.eventTypeId,
          nextStart,
          nextEnd,
          params.id,
          existing.staffMemberId,
        )
      ) {
        return NextResponse.json(
          { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
          { status: 409 },
        )
      }

      const nextJalali = formatJalali(toJalaliDisplay(nextStart))
      const updated = updateBooking(
        params.id,
        existing.hostId,
        {
          startTime: nextStart,
          endTime: nextEnd,
          jalaliDateFa: nextJalali,
          status: 'confirmed',
        },
        true,
      )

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
          status: 'confirmed',
        },
      })
    }

    // Case 2: Approve / Reject / Cancel
    const targetStatus =
      action === 'approve'
        ? 'confirmed'
        : action === 'reject'
          ? 'rejected'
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
      } else {
        await notifyBookingCancelled(bookingCtx)
      }

      if (existing.businessId) {
        const auditAction =
          targetStatus === 'confirmed'
            ? 'BOOKING_APPROVED'
            : targetStatus === 'rejected'
              ? 'BOOKING_REJECTED'
              : 'BOOKING_CANCELLED'
        const label =
          targetStatus === 'confirmed'
            ? 'تایید'
            : targetStatus === 'rejected'
              ? 'رد'
              : 'لغو'
        await dispatchDomainEvent({
          businessId: existing.businessId,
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
    } else {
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
            : 'BOOKING_CANCELLED'
      const label =
        targetStatus === 'confirmed'
          ? 'تایید'
          : targetStatus === 'rejected'
            ? 'رد'
            : 'لغو'
      await dispatchDomainEvent({
        businessId: memExisting.businessId,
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
