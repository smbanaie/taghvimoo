// src/app/api/v1/notifications/read/route.ts
// Mark one, several, or all in-app notifications as read.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { markInAppNotificationsRead } from '@/lib/notifications/outbox'

export const dynamic = 'force-dynamic'

const readSchema = z.object({
  ids: z.array(z.string().trim().min(1)).max(100).optional(),
})

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => ({}))
  const parsed = readSchema.safeParse(raw ?? {})
  if (!parsed.success) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 })
  }

  const result = await markInAppNotificationsRead(session.id, parsed.data.ids)
  return NextResponse.json(result)
}
