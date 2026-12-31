// src/app/api/v1/reschedule-requests/[id]/route.ts
// PATCH /api/v1/reschedule-requests/:id -> business admin/staff approves or declines customer reschedule request
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { formatJalali, normalizeDigits, toJalaliDisplay } from '@/lib/jalali/adapter'
import {
  getBookingByIdAnyHost,
  getRescheduleRequestInMemory,
  hasOverlap,
  updateBooking,
  updateRescheduleRequestInMemory,
} from '@/lib/bookings/store'
import { notifyBookingRescheduled } from '@/lib/notifications/booking-events'
import { isBranchScopedMember } from '@/lib/auth/capabilities'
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
    const branchAllowed =
      member &&
      (!isBranchScopedMember(member) ||
        !reqRow.booking.branchId ||
        reqRow.booking.branchId === member.branchId)
    const authorized = reqRow.booking.userId === session.id || Boolean(branchAllowed)

    if (!authorized) {
      return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
    }

    if (decision === 'DECLINE') {
      await prisma.rescheduleRequest.update({
        where: { id: params.id },
        data: { status: 'DECLINED' },
      })
      if (reqRow.booking.businessId) {
        await dispatchDomainEvent({
          businessId: reqRow.booking.businessId,
          actorUserId: session.id,
          actorName: session.name ?? null,
          actorPhone: session.phoneNumber,
          action: 'RESCHEDULE_DECLINED',
          entityType: 'RESCHEDULE_REQUEST',
          entityId: params.id,
          summaryFa: `رد درخواست جابه‌جایی زمان نوبت «${reqRow.booking.attendeeName}»`,
          metadata: { bookingId: reqRow.bookingId },
          ipAddress: extractRequestIp(req),
        })
      }
      return NextResponse.json({ success: true, status: 'DECLINED' })
    }

    const conflict = await prisma.booking.findFirst({
      where: {
        id: { not: reqRow.bookingId },
        ...(reqRow.booking.staffMemberId
          ? { staffMemberId: reqRow.booking.staffMemberId }
          : { eventTypeId: reqRow.booking.eventTypeId }),
        status: { notIn: ['cancelled', 'rejected'] },
        startTime: { lt: reqRow.proposedEndTime },
        endTime: { gt: reqRow.proposedStartTime },
      },
      select: { id: true },
    })
    if (conflict) {
      return NextResponse.json(
        { error: 'ساعت پیشنهادی هم‌اکنون پر شده است.' },
        { status: 409 },
      )
    }

    const nextJalali = formatJalali(toJalaliDisplay(reqRow.proposedStartTime))
    await prisma.$transaction([
      prisma.rescheduleRequest.update({
        where: { id: params.id },
        data: { status: 'APPROVED' },
      }),
      prisma.booking.update({
        where: { id: reqRow.bookingId },
        data: {
          startTime: reqRow.proposedStartTime,
          endTime: reqRow.proposedEndTime,
          jalaliDateFa: nextJalali,
          status: 'confirmed',
        },
      }),
    ])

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
      timeLabel: timeLabel(reqRow.proposedStartTime),
      previousJalaliDate: reqRow.booking.jalaliDateFa || '',
      previousTimeLabel: timeLabel(reqRow.booking.startTime),
    })

    if (reqRow.booking.businessId) {
      await dispatchDomainEvent({
        businessId: reqRow.booking.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'RESCHEDULE_APPROVED',
        entityType: 'RESCHEDULE_REQUEST',
        entityId: params.id,
        summaryFa: `تایید درخواست جابه‌جایی زمان نوبت «${reqRow.booking.attendeeName}» به ${nextJalali}`,
        metadata: { bookingId: reqRow.bookingId, nextJalaliDate: nextJalali },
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
  const memBranchAllowed =
    memActor &&
    (!isBranchScopedMember(memActor) ||
      !booking.branchId ||
      booking.branchId === memActor.branchId)
  const authorized = booking.hostId === session.id || Boolean(memBranchAllowed)
  if (!authorized) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  if (decision === 'DECLINE') {
    updateRescheduleRequestInMemory(params.id, { status: 'DECLINED' })
    if (booking.businessId) {
      await dispatchDomainEvent({
        businessId: booking.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'RESCHEDULE_DECLINED',
        entityType: 'RESCHEDULE_REQUEST',
        entityId: params.id,
        summaryFa: `رد درخواست جابه‌جایی زمان نوبت «${booking.attendeeName}»`,
        metadata: { bookingId: booking.id },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ success: true, status: 'DECLINED' })
  }

  if (
    hasOverlap(
      booking.hostId,
      booking.eventTypeId,
      memReq.proposedStartTime,
      memReq.proposedEndTime,
      booking.id,
      booking.staffMemberId,
    )
  ) {
    return NextResponse.json(
      { error: 'ساعت پیشنهادی هم‌اکنون پر شده است.' },
      { status: 409 },
    )
  }

  const nextJalali = formatJalali(toJalaliDisplay(memReq.proposedStartTime))
  updateRescheduleRequestInMemory(params.id, { status: 'APPROVED' })
  updateBooking(
    booking.id,
    booking.hostId,
    {
      startTime: memReq.proposedStartTime,
      endTime: memReq.proposedEndTime,
      jalaliDateFa: nextJalali,
      status: 'confirmed',
    },
    true,
  )

  if (booking.businessId) {
    await dispatchDomainEvent({
      businessId: booking.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'RESCHEDULE_APPROVED',
      entityType: 'RESCHEDULE_REQUEST',
      entityId: params.id,
      summaryFa: `تایید درخواست جابه‌جایی زمان نوبت «${booking.attendeeName}» به ${nextJalali}`,
      metadata: { bookingId: booking.id, nextJalaliDate: nextJalali },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, status: 'APPROVED' })
}
