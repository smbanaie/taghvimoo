// src/app/api/availability/overrides/route.ts
// GET    /api/availability/overrides?businessId=&branchId=&memberId=
// POST   /api/availability/overrides -> create a holiday / leave / partial busy block
// DELETE /api/availability/overrides?id=... -> remove a block
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createBusyTime,
  deleteBusyTime,
  listBusyTimes,
} from '@/lib/availability/busy-times'
import { tehranWallClockToUtc } from '@/lib/scheduling/slots'
import { listBusinessIdsForUser, requireBusinessRole } from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const createOverrideSchema = z.object({
  businessId: z.string().trim().nullable().optional(),
  branchId: z.string().trim().nullable().optional(),
  memberId: z.string().trim().nullable().optional(),
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.'),
  isFullDay: z.boolean().default(true),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  reason: z.string().trim().max(200).optional(),
})

function parseHhmm(value: string): number {
  const [h, m] = value.split(':').map((n) => parseInt(n, 10))
  return h * 60 + m
}

function isValidCalendarDate(dateIso: string): boolean {
  const [y, m, d] = dateIso.split('-').map((n) => parseInt(n, 10))
  const probe = new Date(Date.UTC(y, m - 1, d))
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  )
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim() || null
  const branchId = req.nextUrl.searchParams.get('branchId')?.trim() || null
  const memberId = req.nextUrl.searchParams.get('memberId')?.trim() || null

  if (businessId) {
    const member = await requireBusinessRole(businessId, session.id)
    if (!member) {
      return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
    }
  }

  const overrides = await listBusyTimes({
    businessId,
    userId: businessId ? null : session.id,
    branchId,
    memberId,
  })

  return NextResponse.json({
    overrides: overrides.map((o) => ({
      ...o,
      startAt: o.startAt.toISOString(),
      endAt: o.endAt.toISOString(),
    })),
  })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = createOverrideSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'ورودی نامعتبر است.' },
      { status: 400 },
    )
  }

  const { businessId, branchId, memberId, dateIso, isFullDay, startTime, endTime, reason } =
    parsed.data

  if (!isValidCalendarDate(dateIso)) {
    return NextResponse.json({ error: 'تاریخ انتخاب‌شده معتبر نیست.' }, { status: 400 })
  }

  if (businessId) {
    const member = await requireBusinessRole(businessId, session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
      'STAFF',
    ])
    if (!member) {
      return NextResponse.json({ error: 'دسترسی ثبت مرخصی یا تعطیلی را ندارید.' }, { status: 403 })
    }
    if (member.role === 'STAFF' && memberId && memberId !== member.id) {
      return NextResponse.json(
        { error: 'کارشناس فقط می‌تواند برای خودش مرخصی ثبت کند.' },
        { status: 403 },
      )
    }
  }

  let startAt: Date
  let endAt: Date
  if (isFullDay) {
    startAt = tehranWallClockToUtc(dateIso, 0)
    endAt = tehranWallClockToUtc(dateIso, 24 * 60)
  } else {
    if (!startTime || !endTime || endTime <= startTime) {
      return NextResponse.json(
        { error: 'ساعت پایان باید بعد از ساعت شروع باشد.' },
        { status: 400 },
      )
    }
    startAt = tehranWallClockToUtc(dateIso, parseHhmm(startTime))
    endAt = tehranWallClockToUtc(dateIso, parseHhmm(endTime))
  }

  const created = await createBusyTime({
    userId: session.id,
    businessId: businessId ?? null,
    branchId: branchId ?? null,
    memberId: memberId ?? null,
    startAt,
    endAt,
    reason: reason || (isFullDay ? 'تعطیلی / مرخصی روزانه' : 'عدم حضور موقت'),
    isFullDay,
  })

  if (businessId) {
    await dispatchDomainEvent({
      businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'AVAILABILITY_UPDATED',
      entityType: 'AVAILABILITY',
      entityId: created.id,
      summaryFa: `ثبت تعطیلی/مرخصی در تاریخ ${dateIso}${reason ? ` (${reason})` : ''}`,
      metadata: { businessId, branchId: branchId ?? null, memberId: memberId ?? null, dateIso, isFullDay },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({
    success: true,
    override: {
      ...created,
      startAt: created.startAt.toISOString(),
      endAt: created.endAt.toISOString(),
    },
  })
}

export async function DELETE(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const id = req.nextUrl.searchParams.get('id')?.trim()
  if (!id) {
    return NextResponse.json({ error: 'شناسهٔ رکورد الزامی است.' }, { status: 400 })
  }

  const authorizedBusinessIds = await listBusinessIdsForUser(session.id, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])

  const deleted = await deleteBusyTime({
    id,
    userId: session.id,
    authorizedBusinessIds,
  })

  if (!deleted) {
    return NextResponse.json({ error: 'رکورد یافت نشد یا دسترسی ندارید.' }, { status: 404 })
  }

  return NextResponse.json({ success: true })
}
