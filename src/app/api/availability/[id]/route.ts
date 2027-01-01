// src/app/api/availability/[id]/route.ts
// PATCH  /api/availability/:id  -> toggle or edit one of the host's ranges
// DELETE /api/availability/:id  -> remove one of the host's ranges
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isValidTime } from '@/lib/availability/store'
import {
  deleteAvailabilityForHost,
  updateAvailabilityForHost,
} from '@/lib/availability/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { listBusinessIdsForUser } from '@/lib/tenants/repository'

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  )
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSession()
  if (!session) return unauthorized()

  try {
    const body = await req.json()
    const { isActive, startTime, endTime } = body ?? {}

    const patch: {
      isActive?: boolean
      startTime?: string
      endTime?: string
    } = {}

    if (typeof isActive === 'boolean') patch.isActive = isActive

    if (startTime !== undefined) {
      if (typeof startTime !== 'string' || !isValidTime(startTime)) {
        return NextResponse.json(
          { error: 'ساعت شروع معتبر نیست (قالب HH:MM).' },
          { status: 400 },
        )
      }
      patch.startTime = startTime
    }

    if (endTime !== undefined) {
      if (typeof endTime !== 'string' || !isValidTime(endTime)) {
        return NextResponse.json(
          { error: 'ساعت پایان معتبر نیست (قالب HH:MM).' },
          { status: 400 },
        )
      }
      patch.endTime = endTime
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { error: 'هیچ تغییری ارسال نشده است.' },
        { status: 400 },
      )
    }

    if (
      patch.startTime !== undefined &&
      patch.endTime !== undefined &&
      patch.endTime <= patch.startTime
    ) {
      return NextResponse.json(
        { error: 'ساعت پایان باید بعد از ساعت شروع باشد.' },
        { status: 400 },
      )
    }

    const authorizedBusinessIds = await listBusinessIdsForUser(session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])
    const updated = await updateAvailabilityForHost(
      session.id,
      params.id,
      patch,
      authorizedBusinessIds,
    )

    if (!updated) {
      return NextResponse.json(
        { error: 'بازه زمانی یافت نشد.' },
        { status: 404 },
      )
    }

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
        entityId: params.id,
        summaryFa: 'ویرایش بازهٔ ساعت کاری',
        metadata: { businessId: bizId, updatedFields: Object.keys(patch) },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({ success: true, availability: updated })
  } catch (err) {
    console.error('update-availability error:', err)
    return NextResponse.json(
      { error: 'خطا در بروزرسانی ساعت کاری.' },
      { status: 500 },
    )
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSession()
  if (!session) return unauthorized()

  try {
    const authorizedBusinessIds = await listBusinessIdsForUser(session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])
    const removed = await deleteAvailabilityForHost(
      session.id,
      params.id,
      authorizedBusinessIds,
    )
    if (!removed) {
      return NextResponse.json(
        { error: 'بازه زمانی یافت نشد.' },
        { status: 404 },
      )
    }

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
        entityId: params.id,
        summaryFa: 'حذف بازهٔ ساعت کاری',
        metadata: { businessId: bizId },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('delete-availability error:', err)
    return NextResponse.json(
      { error: 'خطا در حذف ساعت کاری.' },
      { status: 500 },
    )
  }
}
