// src/app/api/v1/account/bookings/route.ts
// Authenticated Customer Bookings endpoint ("نوبت‌های من").
// Matches bookings created while signed in (customerId === session.id) as well
// as bookings placed earlier with the same verified Iranian mobile number.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listAllBookingsInMemory, listRescheduleRequestsForBookingInMemory } from '@/lib/bookings/store'
import { formatJalali, toJalaliDisplay } from '@/lib/jalali/adapter'
import { normalizeIranianPhone } from '@/lib/phone'
import { getTenantMemState } from '@/lib/tenants/store'

export const dynamic = 'force-dynamic'

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: 'برای مشاهدهٔ نوبت‌های خود باید وارد شوید.' },
      { status: 401 },
    )
  }

  const sessionPhoneCanonical = normalizeIranianPhone(session.phoneNumber)

  try {
    if (!(await isDatabaseReady())) {
      const tenantMem = getTenantMemState()
      const all = listAllBookingsInMemory()
        .filter((b) => {
          if (b.customerId && b.customerId === session.id) return true
          return normalizeIranianPhone(b.attendeePhone) === sessionPhoneCanonical
        })
        .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())

      const bookings = all.map((b) => {
        const biz = b.businessId ? tenantMem.businesses.get(b.businessId) : undefined
        const br = b.branchId ? tenantMem.branches.get(b.branchId) : undefined
        const reqs = listRescheduleRequestsForBookingInMemory(b.id).map((r) => ({
          id: r.id,
          proposedStartTime: r.proposedStartTime.toISOString(),
          proposedTimeLabel: timeLabel(r.proposedStartTime),
          proposedJalaliDate: formatJalali(toJalaliDisplay(r.proposedStartTime)),
          reason: r.reason,
          status: r.status,
        }))
        return {
          id: b.id,
          eventTypeId: b.eventTypeId,
          eventTitle: b.eventTitle,
          businessId: b.businessId ?? null,
          businessName: biz?.name ?? 'صفحهٔ رزرو اختصاصی',
          businessSlug: biz?.slug ?? null,
          branchId: b.branchId ?? null,
          branchName: br?.name ?? null,
          branchCity: br?.city ?? null,
          staffMemberId: b.staffMemberId ?? null,
          staffName: b.staffName ?? null,
          attendeeName: b.attendeeName,
          attendeePhone: b.attendeePhone,
          startTime: b.startTime.toISOString(),
          endTime: b.endTime.toISOString(),
          status: b.status,
          paymentMethod: b.paymentMethod ?? 'FREE',
          paymentStatus: b.paymentStatus ?? 'PAID',
          netAmountToman: b.netAmountToman ?? 0,
          rejectionReason: b.rejectionReason ?? null,
          bookingOrigin: b.bookingOrigin ?? null,
          meetingUrl: b.meetingUrl ?? null,
          checkedInAt: b.checkedInAt ? b.checkedInAt.toISOString() : null,
          jalaliDate: b.jalaliDateFa,
          timeLabel: timeLabel(b.startTime),
          rescheduleRequests: reqs,
          createdAt: b.createdAt.toISOString(),
        }
      })

      return NextResponse.json({
        bookings,
        customer: {
          id: session.id,
          name: session.name ?? null,
          phoneNumber: session.phoneNumber,
        },
      })
    }

    const phoneLast10 = sessionPhoneCanonical.replace(/\D/g, '').slice(-10)
    const candidates = await prisma.booking.findMany({
      where: {
        OR: [
          { customerId: session.id },
          ...(phoneLast10.length >= 9 ? [{ attendeePhone: { contains: phoneLast10 } }] : []),
        ],
      },
      orderBy: { startTime: 'desc' },
      include: {
        eventType: { select: { title: true, titleFa: true } },
        business: { select: { id: true, name: true, slug: true } },
        branch: { select: { id: true, name: true, city: true } },
        staffMember: { select: { displayName: true } },
        rescheduleRequests: { orderBy: { createdAt: 'desc' } },
      },
      take: 300,
    })

    const mine = candidates.filter(
      (b) =>
        b.customerId === session.id ||
        normalizeIranianPhone(b.attendeePhone) === sessionPhoneCanonical,
    )

    const bookings = mine.map((row) => ({
      id: row.id,
      eventTypeId: row.eventTypeId,
      eventTitle: row.eventType?.titleFa || row.eventType?.title || 'رویداد',
      businessId: row.businessId ?? null,
      businessName: row.business?.name ?? 'صفحهٔ رزرو اختصاصی',
      businessSlug: row.business?.slug ?? null,
      branchId: row.branchId ?? null,
      branchName: row.branch?.name ?? null,
      branchCity: row.branch?.city ?? null,
      staffMemberId: row.staffMemberId ?? null,
      staffName: row.staffMember?.displayName ?? null,
      attendeeName: row.attendeeName,
      attendeePhone: row.attendeePhone,
      startTime: row.startTime.toISOString(),
      endTime: row.endTime.toISOString(),
      status: row.status,
      paymentMethod: row.paymentMethod,
      paymentStatus: row.paymentStatus,
      netAmountToman: row.netAmountToman,
      rejectionReason: row.rejectionReason ?? null,
      bookingOrigin: row.bookingOrigin ?? null,
      meetingUrl: row.meetingUrl ?? null,
      checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
      jalaliDate: row.jalaliDateFa || formatJalali(toJalaliDisplay(row.startTime)),
      timeLabel: timeLabel(row.startTime),
      rescheduleRequests: row.rescheduleRequests.map((r) => ({
        id: r.id,
        proposedStartTime: r.proposedStartTime.toISOString(),
        proposedTimeLabel: timeLabel(r.proposedStartTime),
        proposedJalaliDate: formatJalali(toJalaliDisplay(r.proposedStartTime)),
        reason: r.reason || '',
        status: r.status,
      })),
      createdAt: row.createdAt.toISOString(),
    }))

    return NextResponse.json({
      bookings,
      customer: {
        id: session.id,
        name: session.name ?? null,
        phoneNumber: session.phoneNumber,
      },
    })
  } catch (err) {
    console.error('account/bookings GET error:', err)
    return NextResponse.json({ error: 'خطا در دریافت لیست نوبت‌های شما.' }, { status: 500 })
  }
}
