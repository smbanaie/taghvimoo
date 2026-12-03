// src/app/api/availability/route.ts
// GET  /api/availability  -> the signed-in host's weekly availability
// POST /api/availability  -> add a weekly range { weekday, startTime, endTime }
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isValidTime, isValidWeekday } from '@/lib/availability/store'
import {
  createAvailabilityForHost,
  listAvailabilityForHost,
} from '@/lib/availability/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { listBusinessIdsForUser } from '@/lib/tenants/repository'

export async function GET() {
  const session = getSession()
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    )
  }

  try {
    return NextResponse.json({
      availability: await listAvailabilityForHost(session.id),
    })
  } catch (err) {
    console.error('list-availability error:', err)
    return NextResponse.json(
      { error: 'خطا در دریافت ساعت‌های کاری.' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  const session = getSession()
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    )
  }

  try {
    const body = await req.json()
    const { weekday, startTime, endTime } = body ?? {}

    if (typeof weekday !== 'number' || !isValidWeekday(weekday)) {
      return NextResponse.json(
        { error: 'روز هفته معتبر نیست.' },
        { status: 400 },
      )
    }

    if (typeof startTime !== 'string' || !isValidTime(startTime)) {
      return NextResponse.json(
        { error: 'ساعت شروع معتبر نیست (قالب HH:MM).' },
        { status: 400 },
      )
    }

    if (typeof endTime !== 'string' || !isValidTime(endTime)) {
      return NextResponse.json(
        { error: 'ساعت پایان معتبر نیست (قالب HH:MM).' },
        { status: 400 },
      )
    }

    // HH:MM strings compare correctly as long as the format is validated.
    if (endTime <= startTime) {
      return NextResponse.json(
        { error: 'ساعت پایان باید بعد از ساعت شروع باشد.' },
        { status: 400 },
      )
    }

    const created = await createAvailabilityForHost(session.id, {
      weekday,
      startTime,
      endTime,
    })

    const bizIds = await listBusinessIdsForUser(session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])
    for (const bizId of bizIds) {
      await dispatchDomainEvent({
        businessId: bizId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'AVAILABILITY_UPDATED',
        entityType: 'AVAILABILITY',
        entityId: created.id,
        summaryFa: `افزودن بازهٔ کاری (${startTime} تا ${endTime})`,
        metadata: { businessId: bizId, weekday, startTime, endTime },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({ success: true, availability: created })
  } catch (err) {
    console.error('create-availability error:', err)
    return NextResponse.json(
      { error: 'خطا در ذخیره ساعت کاری.' },
      { status: 500 },
    )
  }
}
