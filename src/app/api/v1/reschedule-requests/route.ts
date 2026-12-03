// src/app/api/v1/reschedule-requests/route.ts
// POST /api/v1/reschedule-requests -> customer requests a booking time change
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  addRescheduleRequestInMemory,
  getBookingByIdAnyHost,
} from '@/lib/bookings/store'

import { normalizeIranianPhone } from '@/lib/phone'

const schema = z.object({
  bookingId: z.string().trim().min(1),
  attendeePhone: z.string().trim().min(8).max(20).optional(),
  proposedStartTime: z.string().min(1),
  proposedEndTime: z.string().optional(),
  reason: z.string().trim().max(400).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req)
    const raw = await req.json()
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'اطلاعات درخواست معتبر نیست.' }, { status: 400 })
    }

    const { bookingId, attendeePhone, proposedStartTime, proposedEndTime, reason } =
      parsed.data

    const nextStart = new Date(proposedStartTime)
    if (isNaN(nextStart.getTime())) {
      return NextResponse.json({ error: 'زمان پیشنهادی معتبر نیست.' }, { status: 400 })
    }

    const dbReady = await isDatabaseReady()
    if (dbReady) {
      const booking = await prisma.booking.findUnique({ where: { id: bookingId } })
      if (!booking) {
        return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
      }
      const phoneToCompare = attendeePhone || session?.phoneNumber || ''
      const phoneMatches =
        Boolean(phoneToCompare) &&
        normalizeIranianPhone(phoneToCompare) === normalizeIranianPhone(booking.attendeePhone)
      const userMatches = Boolean(session && booking.customerId === session.id)
      if (!phoneMatches && !userMatches) {
        return NextResponse.json({ error: 'شماره همراه با نوبت ثبت‌شده تطابق ندارد.' }, { status: 403 })
      }

      const durationMs = booking.endTime.getTime() - booking.startTime.getTime() || 30 * 60000
      const nextEnd = proposedEndTime
        ? new Date(proposedEndTime)
        : new Date(nextStart.getTime() + durationMs)

      const created = await prisma.rescheduleRequest.create({
        data: {
          bookingId: booking.id,
          requestedByUserId: session?.id ?? null,
          proposedStartTime: nextStart,
          proposedEndTime: nextEnd,
          reason: reason || null,
          status: 'PENDING',
        },
      })

      return NextResponse.json({ success: true, request: created }, { status: 201 })
    }

    const memBooking = getBookingByIdAnyHost(bookingId)
    if (!memBooking) {
      return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
    }

    const phoneToCompare = attendeePhone || session?.phoneNumber || ''
    const phoneMatches =
      Boolean(phoneToCompare) &&
      normalizeIranianPhone(phoneToCompare) === normalizeIranianPhone(memBooking.attendeePhone)
    const userMatches = Boolean(session && memBooking.customerId === session.id)
    if (!phoneMatches && !userMatches) {
      return NextResponse.json(
        { error: 'شماره همراه با نوبت ثبت‌شده تطابق ندارد.' },
        { status: 403 },
      )
    }

    const durationMs =
      memBooking.endTime.getTime() - memBooking.startTime.getTime() || 30 * 60000
    const nextEnd = proposedEndTime
      ? new Date(proposedEndTime)
      : new Date(nextStart.getTime() + durationMs)

    const record = addRescheduleRequestInMemory({
      id: crypto.randomUUID(),
      bookingId: memBooking.id,
      requestedByPhone: attendeePhone,
      requestedByUserId: session?.id ?? null,
      proposedStartTime: nextStart,
      proposedEndTime: nextEnd,
      reason: reason || '',
      status: 'PENDING',
      createdAt: new Date(),
    })

    return NextResponse.json({ success: true, request: record }, { status: 201 })
  } catch (err) {
    console.error('reschedule-request error:', err)
    return NextResponse.json(
      { error: 'خطا در ثبت درخواست تغییر زمان.' },
      { status: 500 },
    )
  }
}
