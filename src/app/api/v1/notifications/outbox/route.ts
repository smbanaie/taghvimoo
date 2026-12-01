// src/app/api/v1/notifications/outbox/route.ts
// Support/diagnostics view of recent outbox rows (SUPER_ADMIN only).
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listRecentOutboxRows } from '@/lib/notifications/dispatcher'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session || session.platformRole !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'دسترسی مجاز نیست.' }, { status: 403 })
  }

  const statusParam = req.nextUrl.searchParams.get('status')
  const status =
    statusParam === 'PENDING' || statusParam === 'SENT' || statusParam === 'FAILED'
      ? statusParam
      : undefined
  const limitParam = parseInt(req.nextUrl.searchParams.get('limit') || '50', 10)

  const rows = await listRecentOutboxRows({
    status,
    limit: Number.isFinite(limitParam) ? limitParam : 50,
  })
  return NextResponse.json({ rows })
}
