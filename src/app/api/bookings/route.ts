// src/app/api/bookings/route.ts
// POST /api/bookings
// Body: { eventTypeId, attendeeName, attendeePhone, attendeeEmail?, startTime, endTime? }
// Creates a booking, revalidates availability at commit time, sends confirmation SMS.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendBookingConfirmation } from '@/lib/notifications/service';
import { hasDatabase } from '@/lib/auth/session-helpers';

// In-memory booking store (fallback when DATABASE_URL is not configured)
const bookingStore = new Map<string, {
  id: string
  eventTypeId: string
  attendeeName: string
  attendeePhone: string
  attendeeEmail?: string
  startTime: Date
  endTime: Date
  status: string
}>();

function hasDb(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { eventTypeId, attendeeName, attendeePhone, attendeeEmail, startTime, endTime } = body;

    if (!eventTypeId || !attendeeName || !attendeePhone || !startTime) {
      return NextResponse.json(
        { error: 'تمام فیلدهای الزامی را پر کنید.' },
        { status: 400 },
      );
    }

    const start = new Date(startTime);
    const end = endTime ? new Date(endTime) : new Date(start.getTime() + 30 * 60000);

    // Lookup event type
    let eventType: { id: string; title: string; titleFa?: string; isActive: boolean } | null = null;

    if (hasDb()) {
      const found = await prisma.eventType.findUnique({ where: { id: eventTypeId } });
      eventType = found
        ? {
            id: found.id,
            title: found.title,
            titleFa: found.titleFa ?? undefined,
            isActive: found.isActive,
          }
        : null;
    } else {
      // In-memory default event types
      const defaultEvents: Record<string, { title: string; titleFa?: string; isActive: boolean }> = {
        consultation: { title: 'مشاوره', titleFa: 'مشاوره', isActive: true },
        followup: { title: 'پیگیری', titleFa: 'پیگیری', isActive: true },
      };
      const fallback = defaultEvents[eventTypeId];
      eventType = fallback ? { id: eventTypeId, ...fallback } : null;
    }

    if (!eventType || !eventType.isActive) {
      return NextResponse.json(
        { error: 'رویداد مورد نظر موجود نیست یا غیرفعال است.' },
        { status: 404 },
      );
    }

    // Check for overlapping bookings
    if (hasDb()) {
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
    } else {
      const conflicting = Array.from(bookingStore.values()).find(
        (b) =>
          b.eventTypeId === eventTypeId &&
          b.status !== 'cancelled' &&
          b.startTime < end &&
          b.endTime > start,
      );
      if (conflicting) {
        return NextResponse.json(
          { error: 'این زمان قبلاً رزرو شده است. لطفاً زمان دیگری انتخاب کنید.' },
          { status: 409 },
        );
      }
    }

    // Create booking
    const id = crypto.randomUUID();
    const booking = {
      id,
      eventTypeId,
      attendeeName,
      attendeePhone,
      attendeeEmail,
      startTime: start,
      endTime: end,
      status: 'confirmed',
    };

    if (hasDb()) {
      await prisma.booking.create({
        data: {
          id,
          eventTypeId,
          attendeeName,
          attendeePhone,
          attendeeEmail,
          startTime: start,
          endTime: end,
          status: 'confirmed',
          jalaliDateFa: start.toISOString().split('T')[0],
        },
      });
    } else {
      bookingStore.set(id, booking);
    }

    // Send confirmation SMS asynchronously (don't block the response)
    const phone = attendeePhone.replace(/^0/, '+98 ').replace(/\s/g, '');
    const titleFa = eventType.titleFa || eventType.title;
    const startTimeStr = start.toTimeString().slice(0, 5);
    const jalaliDate = start.toISOString().split('T')[0];

    sendBookingConfirmation({
      phone,
      eventTitle: titleFa,
      jalaliDate,
      startTime: startTimeStr,
      attendeeName,
    }).catch((err) => {
      console.error('Confirmation SMS failed:', err);
    });

    return NextResponse.json({
      success: true,
      booking: {
        id: booking.id,
        eventTypeId: booking.eventTypeId,
        attendeeName: booking.attendeeName,
        attendeePhone: booking.attendeePhone,
        startTime: booking.startTime,
        endTime: booking.endTime,
        status: booking.status,
      },
    });
  } catch (err) {
    console.error('create-booking error:', err);
    return NextResponse.json(
      { error: 'خطا در ایجاد رزرو.' },
      { status: 500 },
    );
  }
}
