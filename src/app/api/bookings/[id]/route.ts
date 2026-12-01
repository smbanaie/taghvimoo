// src/app/api/bookings/[id]/route.ts
// PATCH /api/bookings/:id -> cancel one of the signed-in host's bookings
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { hasDatabase } from '@/lib/auth/session-helpers'
import { getSession } from '@/lib/auth/session'
import { updateBooking } from '@/lib/bookings/store'

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSession()
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    )
  }

  try {
    const body = await req.json().catch(() => ({}))
    const status = body?.status ?? 'cancelled'

    if (status !== 'cancelled') {
      return NextResponse.json(
        { error: 'وضعیت درخواستی پشتیبانی نمی‌شود.' },
        { status: 400 },
      )
    }

    if (hasDatabase()) {
      const existing = await prisma.booking.findFirst({
        where: { id: params.id, userId: session.id },
        select: { id: true },
      })
      if (!existing) {
        return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
      }
      await prisma.booking.update({
        where: { id: params.id },
        data: { status },
      })
    }

    const updated = updateBooking(params.id, session.id, { status })

    if (!updated && !hasDatabase()) {
      return NextResponse.json({ error: 'نوبت یافت نشد.' }, { status: 404 })
    }

    return NextResponse.json({ success: true, status })
  } catch (err) {
    console.error('cancel-booking error:', err)
    return NextResponse.json(
      { error: 'خطا در لغو نوبت.' },
      { status: 500 },
    )
  }
}
