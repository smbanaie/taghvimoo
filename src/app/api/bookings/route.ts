// src/app/api/bookings/route.ts
// GET  /api/bookings -> list the signed-in host's bookings + dashboard stats
// POST /api/bookings -> create a booking for the event type's host account,
//                      revalidate the slot at commit time, send the SMS
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendBookingConfirmation } from '@/lib/notifications/service';
import { hasDatabase } from '@/lib/auth/session-helpers';
import { getSession } from '@/lib/auth/session';
import { formatJalali, toJalaliDisplay } from '@/lib/jalali/adapter';
import {
  addBooking,
  hasOverlap,
  listBookings,
  type BookingRecord,
} from '@/lib/bookings/store';
import {
  DEMO_HOST_ID,
  countActiveCatalogEventTypes,
} from '@/lib/event-types/catalog';
import { resolveEventType } from '@/lib/event-types/repository';

function timeLabel(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes(),
  ).padStart(2, '0')}`;
}

function serializeBooking(booking: BookingRecord) {
  return {
    id: booking.id,
    eventTypeId: booking.eventTypeId,
    eventTitle: booking.eventTitle,
    attendeeName: booking.attendeeName,
    attendeePhone: booking.attendeePhone,
    startTime: booking.startTime.toISOString(),
    endTime: booking.endTime.toISOString(),
    status: booking.status,
    jalaliDate: booking.jalaliDateFa,
    timeLabel: timeLabel(booking.startTime),
    createdAt: booking.createdAt.toISOString(),
  };
}

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  );
}

async function loadBookings(hostId: string): Promise<BookingRecord[]> {
  if (!hasDatabase()) return listBookings(hostId);

  const rows = await prisma.booking.findMany({
    where: { userId: hostId },
    orderBy: { startTime: 'asc' },
    include: { eventType: { select: { title: true, titleFa: true } } },
  });

  return rows.map((row) => ({
    id: row.id,
    hostId,
    eventTypeId: row.eventTypeId,
    eventTitle: row.eventType?.titleFa || row.eventType?.title || 'رویداد',
    attendeeName: row.attendeeName,
    attendeePhone: row.attendeePhone,
    attendeeEmail: row.attendeeEmail ?? undefined,
    startTime: row.startTime,
    endTime: row.endTime,
    status: row.status,
    jalaliDateFa: row.jalaliDateFa || formatJalali(toJalaliDisplay(row.startTime)),
    createdAt: row.createdAt,
  }));
}

async function countActiveEventTypes(hostId: string): Promise<number> {
  if (!hasDatabase()) return countActiveCatalogEventTypes();
  return prisma.eventType.count({ where: { userId: hostId, isActive: true } });
}

export async function GET() {
  const session = getSession();
  if (!session) return unauthorized();

  try {
    const bookings = await loadBookings(session.id);
    const now = new Date();

    const stats = {
      upcoming: bookings.filter(
        (b) => b.status === 'confirmed' && b.startTime >= now,
      ).length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      activeEventTypes: await countActiveEventTypes(session.id),
    };

    return NextResponse.json({
      bookings: bookings.map(serializeBooking),
      stats,
    });
  } catch (err) {
    console.error('list-bookings error:', err);
    return NextResponse.json(
      { error: 'خطا در دریافت نوبت‌ها.' },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSession();
    const body = await req.json();
    const { eventTypeId, attendeeName, attendeePhone, attendeeEmail, startTime, endTime } = body;

    if (!eventTypeId || !attendeeName || !attendeePhone || !startTime) {
      return NextResponse.json(
        { error: 'تمام فیلدهای الزامی را پر کنید.' },
        { status: 400 },
      );
    }

    const start = new Date(startTime);
    if (isNaN(start.getTime())) {
      return NextResponse.json(
        { error: 'زمان شروع معتبر نیست.' },
        { status: 400 },
      );
    }

    // Lookup event type; its owner is the host account the booking belongs to.
    // Without a database the demo catalog has no persisted owner: a signed-in
    // visitor books against their own account (the demo page is their booking
    // page), otherwise the booking is attributed to the shared demo host.
    const eventType = await resolveEventType(
      eventTypeId,
      session?.id ?? DEMO_HOST_ID,
    );

    if (!eventType || !eventType.isActive) {
      return NextResponse.json(
        { error: 'رویداد مورد نظر موجود نیست یا غیرفعال است.' },
        { status: 404 },
      );
    }

    const hostId = eventType.hostId;
    const durationMinutes = eventType.durationMinutes;
    const end = endTime
      ? new Date(endTime)
      : new Date(start.getTime() + durationMinutes * 60000);

    if (isNaN(end.getTime()) || end <= start) {
      return NextResponse.json(
        { error: 'بازه زمانی رزرو معتبر نیست.' },
        { status: 400 },
      );
    }

    // Check for overlapping bookings of the same host
    if (hasDatabase()) {
      const conflicting = await prisma.booking.findFirst({
        where: {
          eventTypeId,
          status: { not: 'cancelled' },
          startTime: { lt: end },
          endTime: { gt: start },
        },
      });
      if (conflicting) {
        return NextResponse.json(
          { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
          { status: 409 },
        );
      }
    } else if (hasOverlap(hostId, eventTypeId, start, end)) {
      return NextResponse.json(
        { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
        { status: 409 },
      );
    }

    const id = crypto.randomUUID();
    const jalaliDate = formatJalali(toJalaliDisplay(start));
    const titleFa = eventType.titleFa || eventType.title;

    const booking: BookingRecord = {
      id,
      hostId,
      eventTypeId,
      eventTitle: titleFa,
      attendeeName,
      attendeePhone,
      attendeeEmail,
      startTime: start,
      endTime: end,
      status: 'confirmed',
      jalaliDateFa: jalaliDate,
      createdAt: new Date(),
    };

    if (hasDatabase()) {
      await prisma.booking.create({
        data: {
          id,
          eventTypeId,
          userId: hostId,
          attendeeName,
          attendeePhone,
          attendeeEmail,
          startTime: start,
          endTime: end,
          status: 'confirmed',
          jalaliDateFa: jalaliDate,
        },
      });
    }

    // The in-process store keeps the dashboard in sync without a database.
    addBooking(booking);

    // Send confirmation SMS asynchronously (don't block the response)
    const phone = attendeePhone.replace(/^0/, '+98 ').replace(/\s/g, '');

    sendBookingConfirmation({
      phone,
      eventTitle: titleFa,
      jalaliDate,
      startTime: timeLabel(start),
      attendeeName,
    }).catch((err) => {
      console.error('Confirmation SMS failed:', err);
    });

    return NextResponse.json({
      success: true,
      booking: serializeBooking(booking),
    });
  } catch (err) {
    console.error('create-booking error:', err);
    return NextResponse.json(
      { error: 'خطا در ایجاد رزرو.' },
      { status: 500 },
    );
  }
}
