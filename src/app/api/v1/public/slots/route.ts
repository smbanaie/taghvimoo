// src/app/api/v1/public/slots/route.ts
// GET /api/v1/public/slots?eventTypeId=...&date=YYYY-MM-DD[&staffMemberId=...&branchId=...]
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { DEMO_HOST_ID } from '@/lib/event-types/catalog'
import { resolveEventType } from '@/lib/event-types/repository'
import { getAvailableSlotsForDate } from '@/lib/scheduling/slots'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const eventTypeId = searchParams.get('eventTypeId')?.trim()
  const dateIso = searchParams.get('date')?.trim()
  const hostIdParam = searchParams.get('hostId')?.trim()
  const staffMemberId = searchParams.get('staffMemberId')?.trim() || undefined
  const branchId = searchParams.get('branchId')?.trim() || undefined

  if (!eventTypeId || !dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return NextResponse.json(
      { error: 'شناسه خدمت و تاریخ معتبر الزامی است.' },
      { status: 400 },
    )
  }

  const session = getSessionFromRequest(req)
  const eventType = await resolveEventType(
    eventTypeId,
    hostIdParam || session?.id || DEMO_HOST_ID,
  )

  if (!eventType || !eventType.isActive) {
    return NextResponse.json({ error: 'خدمت یافت نشد.' }, { status: 404 })
  }

  const slots = await getAvailableSlotsForDate({
    hostId: eventType.hostId,
    eventTypeId: eventType.id,
    dateIso,
    durationMinutes: eventType.durationMinutes,
    businessId: eventType.businessId,
    branchId: branchId ?? eventType.branchId,
    staffMemberId,
    bufferBeforeMin: eventType.bufferBeforeMin,
    bufferAfterMin: eventType.bufferAfterMin,
    capacity: eventType.capacity,
  })

  return NextResponse.json({ slots, durationMinutes: eventType.durationMinutes })
}
