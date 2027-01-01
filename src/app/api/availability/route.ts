// src/app/api/availability/route.ts
// GET  /api/availability  -> the signed-in host's weekly availability
// POST /api/availability  -> add a weekly range { weekday, startTime, endTime }
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isValidTime, isValidWeekday } from '@/lib/availability/store'
import {
  createAvailabilityForHost,
  listAvailabilityForHost,
  listAvailabilityForMember,
} from '@/lib/availability/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { listBusinessIdsForUser, requireBusinessRole } from '@/lib/tenants/repository'

export async function GET(req: NextRequest) {
  const session = getSession()
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    )
  }

  try {
    const businessId = req.nextUrl.searchParams.get('businessId')?.trim() || null
    const memberId = req.nextUrl.searchParams.get('memberId')?.trim() || null

    if (businessId) {
      const member = await requireBusinessRole(businessId, session.id)
      if (!member) {
        return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
      }
    }

    const availability = memberId
      ? await listAvailabilityForMember(memberId)
      : await listAvailabilityForHost(session.id)

    return NextResponse.json({ availability })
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
    const { weekday, startTime, endTime, businessId, branchId, memberId } = body ?? {}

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

    if (endTime <= startTime) {
      return NextResponse.json(
        { error: 'ساعت پایان باید بعد از ساعت شروع باشد.' },
        { status: 400 },
      )
    }

    if (businessId && typeof businessId === 'string') {
      const actor = await requireBusinessRole(businessId, session.id, [
        'OWNER',
        'ADMIN',
        'BRANCH_MANAGER',
        'STAFF',
      ])
      if (!actor) {
        return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
      }
      if (actor.role === 'STAFF' && memberId && memberId !== actor.id) {
        return NextResponse.json(
          { error: 'کارشناس فقط می‌تواند ساعت کاری خودش را تنظیم کند.' },
          { status: 403 },
        )
      }
    }

    const created = await createAvailabilityForHost(session.id, {
      weekday,
      startTime,
      endTime,
      businessId: typeof businessId === 'string' && businessId ? businessId : null,
      branchId: typeof branchId === 'string' && branchId ? branchId : null,
      memberId: typeof memberId === 'string' && memberId ? memberId : null,
    })

    const targetBizIds =
      typeof businessId === 'string' && businessId
        ? [businessId]
        : await listBusinessIdsForUser(session.id, ['OWNER', 'ADMIN', 'BRANCH_MANAGER'])

    for (const bizId of targetBizIds) {
      await dispatchDomainEvent({
        businessId: bizId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'AVAILABILITY_UPDATED',
        entityType: 'AVAILABILITY',
        entityId: created.id,
        summaryFa: `افزودن بازهٔ کاری (${startTime} تا ${endTime})`,
        metadata: {
          businessId: bizId,
          branchId: created.branchId ?? null,
          memberId: created.memberId ?? null,
          weekday,
          startTime,
          endTime,
        },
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
