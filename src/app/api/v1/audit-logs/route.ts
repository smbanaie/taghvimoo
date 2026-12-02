// src/app/api/v1/audit-logs/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listBusinessAuditLogs } from '@/lib/audit/repository'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: 'برای مشاهدهٔ تاریخچهٔ فعالیت‌ها باید وارد شوید.' },
      { status: 401 },
    )
  }

  const sp = req.nextUrl.searchParams
  const businessId = sp.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }

  const fromRaw = sp.get('from')?.trim()
  const toRaw = sp.get('to')?.trim()
  const fromDate = fromRaw ? new Date(fromRaw) : null
  const toDate = toRaw ? new Date(toRaw) : null

  if (fromDate && isNaN(fromDate.getTime())) {
    return NextResponse.json({ error: 'تاریخ شروع نامعتبر است.' }, { status: 400 })
  }
  if (toDate && isNaN(toDate.getTime())) {
    return NextResponse.json({ error: 'تاریخ پایان نامعتبر است.' }, { status: 400 })
  }

  const limitParam = parseInt(sp.get('limit') || '100', 10)
  const limit = Number.isFinite(limitParam) ? limitParam : 100

  const result = await listBusinessAuditLogs({
    businessId,
    userId: session.id,
    entityType: sp.get('entityType')?.trim() || null,
    action: sp.get('action')?.trim() || null,
    q: sp.get('q')?.trim() || null,
    fromDate,
    toDate,
    limit,
  })

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 403 })
  }

  return NextResponse.json({
    logs: (result.logs ?? []).map((log) => ({
      ...log,
      createdAt: log.createdAt.toISOString(),
    })),
    totalCount: result.totalCount ?? 0,
    myRole: result.myRole,
  })
}
