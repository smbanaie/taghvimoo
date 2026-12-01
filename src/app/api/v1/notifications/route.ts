// src/app/api/v1/notifications/route.ts
// Phase P3-3 — the signed-in user's in-app notification inbox.
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listInAppNotifications } from '@/lib/notifications/outbox'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const limitParam = parseInt(req.nextUrl.searchParams.get('limit') || '30', 10)
  const result = await listInAppNotifications(session.id, {
    limit: Number.isFinite(limitParam) ? limitParam : 30,
    unreadOnly: req.nextUrl.searchParams.get('unread') === '1',
  })

  return NextResponse.json(result)
}
