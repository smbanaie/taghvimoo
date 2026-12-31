// src/app/api/v1/reschedule-requests/[id]/route.ts
// PATCH /api/v1/reschedule-requests/:id -> business admin/staff approves or declines customer reschedule request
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
  getRescheduleRequestInMemory,
  hasOverlap,
  updateBooking,
  updateRescheduleRequestInMemory,
  withBookingResourceLocks,
} from '@/lib/bookings/store'
import { resolveEventType } from '@/lib/event-types/repository'
import { validateBookingWindowAndAvailability } from '@/lib/scheduling/slots'
import { notifyBookingRescheduled } from '@/lib/notifications/booking-events'
import { strictBranchMatch } from '@/lib/auth/capabilities'
import { requireBusinessRole } from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const schema = z.object({
  decision: z.enum(['APPROVE', 'DECLINE']),
})

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'تصمیم نامعتبر است.' }, { status: 400 })
  }

  const { decision } = parsed.data
  const dbReady = await isDatabaseReady()

  if (dbReady) {
    const reqRow = await prisma.rescheduleRequest.findUnique({
      where: { id: params.id },
      include: { booking: { include: { eventType: true } } },
    })
    if (!reqRow) {
      return NextResponse.json({ error: 'درخواست یافت نشد.' }, { status: 404 })
    }

    const member = reqRow.booking.businessId
      ? await requireBusinessRole(reqRow.booking.businessId, session.id, [
          'OWNER',
          'ADMIN',
          'BRANCH_MANAGER',
          'OPERATOR',
          'STAFF',
        ])
      : null
    const memberAllowed =
      Boolean(member) &&
      strictBranchMatch(member!, reqRow.booking.branchId) &&
      (member!.role !== 'STAFF' || reqRow.booking.staffMemberId === member!.id)
    const authorized = reqRow.booking.userId === session.id || memberAllowed

    if (!authorized) {
      return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
    }

    if (reqRow.status !== 'PENDING') {
      return NextResponse.json(
        { error: 'این درخواست قبلاً تعیین تکلیف شده است.' },
        { status: 409 },
      )
    }

    if (decision === 'DECLINE') {
      const claim = await prisma.rescheduleRequest.updateMany({
        where: { id: params.id, status: 'PENDING' },
        data: { status: 'DECLINED' },
      })
      if (claim.count === 0) {
        return NextResponse.json(
          { error: 'این درخواست هم‌زمان تغییر وضعیت داده است.' },
          { status: 409 },
        )
      }
      if (reqRow.booking.businessId) {
        await dispatchDomainEvent({
          businessId: reqRow.booking.businessId,
          actorUserId: session.id,
          actorName: session.name ?? null,
          actorPhone: session.phoneNumber,
          actorRole: member?.role,
          action: 'RESCHEDULE_DECLINED',
          entityType: 'RESCHEDULE_REQUEST',
          entityId: params.id,
          summaryFa: `رد درخواست جابه‌جایی زمان نوبت «${reqRow.booking.attendeeName}»`,
          metadata: { bookingId: reqRow.bookingId, branchId: reqRow.booking.branchId },
          ipAddress: extractRequestIp(req),
        })
      }
      return NextResponse.json({ success: true, status: 'DECLINED' })
    }

    const durationMinutes = reqRow.booking.eventType?.duration ?? 30
    const ownerRow = reqRow.booking.userId
      ? await prisma.user.findUnique({
          where: { id: reqRow.booking.userId },
          select: { timezone: true },
        })
      : null

    const avail = await validateBookingWindowAndAvailability({
      hostId: reqRow.booking.userId || session.id,
      eventTypeId: reqRow.booking.eventTypeId,
      businessId: reqRow.booking.businessId,
      branchId: reqRow.booking.branchId,
      requestedStaffId: reqRow.booking.staffMemberId,
      start: reqRow.proposedStartTime,
      durationMinutes,
      skipLeadCheck: true,
      timeZone: ownerRow?.timezone,
    })
    if (!avail.ok) {
      return NextResponse.json({ error: avail.error }, { status: avail.status })
    }

    const nextStart = avail.start
    const nextEnd = avail.end
    const nextJalali = formatJalali(toJalaliDisplay(nextStart))
    const lockKeys = buildBookingResourceLockKeys({
      eventTypeId: reqRow.booking.eventTypeId,
      staffIds: [reqRow.booking.staffMemberId],
    })

    const txOutcome = await withBookingResourceLocks(lockKeys, () =>
      prisma.$transaction(async (tx) => {
        await acquirePgBookingLocks(tx, {
          eventTypeId: reqRow.booking.eventTypeId,
          staffIds: [reqRow.booking.staffMemberId],
        })

        const claim = await tx.rescheduleRequest.updateMany({
          where: { id: params.id, status: 'PENDING' },
          data: { status: 'APPROVED' },
        })
        if (claim.count === 0) {
          return { error: 'این درخواست قبلاً تعیین تکلیف شده است.', status: 409 as const }
        }

        const conflict = await tx.booking.findFirst({
          where: {
            id: { not: reqRow.bookingId },
            ...(reqRow.booking.staffMemberId
              ? { staffMemberId: reqRow.booking.staffMemberId }
              : { eventTypeId: reqRow.booking.eventTypeId }),
            status: { notIn: ['cancelled', 'rejected'] },
            startTime: { lt: nextEnd },
            endTime: { gt: nextStart },
          },
          select: { id: true },
        })
        if (conflict) {
          throw new Error('RESCHEDULE_CONFLICT')
        }

        await tx.booking.update({
          where: { id: reqRow.bookingId },
          data: {
            startTime: nextStart,
            endTime: nextEnd,
            jalaliDateFa: nextJalali,
            status: 'confirmed',
          },
        })

        return { ok: true as const }
      }),
    ).catch((err) => {
      if (err instanceof Error && err.message === 'RESCHEDULE_CONFLICT') {
        return { error: 'ساعت پیشنهادی هم‌اکنون پر شده است.', status: 409 as const }
      }
      throw err
    })

    if ('error' in txOutcome && txOutcome.error) {
      return NextResponse.json({ error: txOutcome.error }, { status: txOutcome.status })
    }

    const phone = normalizeDigits(reqRow.booking.attendeePhone)
      .replace(/^0/, '+98 ')
      .replace(/\s/g, '')

    await notifyBookingRescheduled({
      bookingId: reqRow.bookingId,
      businessId: reqRow.booking.businessId ?? null,
      customerUserId: reqRow.booking.customerId ?? null,
      customerPhone: phone,
      customerName: reqRow.booking.attendeeName,
      eventTitle: reqRow.booking.eventType?.titleFa || 'رویداد',
      jalaliDate: nextJalali,
      timeLabel: timeLabel(nextStart),
      previousJalaliDate: reqRow.booking.jalaliDateFa || '',
      previousTimeLabel: timeLabel(reqRow.booking.startTime),
    })

    if (reqRow.booking.businessId) {
      await dispatchDomainEvent({
        businessId: reqRow.booking.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: member?.role,
        action: 'RESCHEDULE_APPROVED',
        entityType: 'RESCHEDULE_REQUEST',
        entityId: params.id,
        summaryFa: `تایید درخواست جابه‌جایی زمان نوبت «${reqRow.booking.attendeeName}» به ${nextJalali}`,
        metadata: {
          bookingId: reqRow.bookingId,
          branchId: reqRow.booking.branchId,
          nextJalaliDate: nextJalali,
        },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({ success: true, status: 'APPROVED' })
  }

  const memReq = getRescheduleRequestInMemory(params.id)
  if (!memReq) {
    return NextResponse.json({ error: 'درخواست یافت نشد.' }, { status: 404 })
  }

  const booking = getBookingByIdAnyHost(memReq.bookingId)
  if (!booking) {
    return NextResponse.json({ error: 'نوبت مرتبط یافت نشد.' }, { status: 404 })
  }

  const memActor = booking.businessId
    ? await requireBusinessRole(booking.businessId, session.id, [
        'OWNER',
        'ADMIN',
        'BRANCH_MANAGER',
        'OPERATOR',
        'STAFF',
      ])
    : null
  const memAllowed =
    Boolean(memActor) &&
    strictBranchMatch(memActor!, booking.branchId) &&
    (memActor!.role !== 'STAFF' || booking.staffMemberId === memActor!.id)
  const authorized = booking.hostId === session.id || memAllowed
  if (!authorized) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  if (memReq.status !== 'PENDING') {
    return NextResponse.json(
      { error: 'این درخواست قبلاً تعیین تکلیف شده است.' },
      { status: 409 },
    )
  }

  if (decision === 'DECLINE') {
    updateRescheduleRequestInMemory(params.id, { status: 'DECLINED' })
    if (booking.businessId) {
      await dispatchDomainEvent({
        businessId: booking.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: memActor?.role,
        action: 'RESCHEDULE_DECLINED',
        entityType: 'RESCHEDULE_REQUEST',
        entityId: params.id,
        summaryFa: `رد درخواست جابه‌جایی زمان نوبت «${booking.attendeeName}»`,
        metadata: { bookingId: booking.id, branchId: booking.branchId ?? null },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ success: true, status: 'DECLINED' })
  }

  const evt = await resolveEventType(booking.eventTypeId, booking.hostId)
  const durationMinutes =
    evt?.durationMinutes ??
    (Math.round((booking.endTime.getTime() - booking.startTime.getTime()) / 60000) || 30)

  const avail = await validateBookingWindowAndAvailability({
    hostId: booking.hostId,
    eventTypeId: booking.eventTypeId,
    businessId: booking.businessId ?? null,
    branchId: booking.branchId ?? null,
    requestedStaffId: booking.staffMemberId ?? null,
    start: memReq.proposedStartTime,
    durationMinutes,
    skipLeadCheck: true,
  })
  if (!avail.ok) {
    return NextResponse.json({ error: avail.error }, { status: avail.status })
  }

  const lockKeys = buildBookingResourceLockKeys({
    eventTypeId: booking.eventTypeId,
    staffIds: [booking.staffMemberId],
  })

  const memOutcome = await withBookingResourceLocks(lockKeys, async () => {
    const latest = getRescheduleRequestInMemory(params.id)
    if (!latest || latest.status !== 'PENDING') {
      return { error: 'این درخواست قبلاً تعیین تکلیف شده است.', status: 409 as const }
    }
    if (
      hasOverlap(
        booking.hostId,
        booking.eventTypeId,
        avail.start,
        avail.end,
        booking.id,
        booking.staffMemberId,
      )
    ) {
      return { error: 'ساعت پیشنهادی هم‌اکنون پر شده است.', status: 409 as const }
    }
    const nextJalali = formatJalali(toJalaliDisplay(avail.start))
    updateRescheduleRequestInMemory(params.id, { status: 'APPROVED' })
    updateBooking(
      booking.id,
      booking.hostId,
      {
        startTime: avail.start,
        endTime: avail.end,
        jalaliDateFa: nextJalali,
        status: 'confirmed',
      },
      true,
    )
    return { nextJalali }
  })

  if ('error' in memOutcome && memOutcome.error) {
    return NextResponse.json({ error: memOutcome.error }, { status: memOutcome.status })
  }

  if (booking.businessId) {
    await dispatchDomainEvent({
      businessId: booking.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: memActor?.role,
      action: 'RESCHEDULE_APPROVED',
      entityType: 'RESCHEDULE_REQUEST',
      entityId: params.id,
      summaryFa: `تایید درخواست جابه‌جایی زمان نوبت «${booking.attendeeName}» به ${memOutcome.nextJalali}`,
      metadata: {
        bookingId: booking.id,
        branchId: booking.branchId ?? null,
        nextJalaliDate: memOutcome.nextJalali,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, status: 'APPROVED' })
}

