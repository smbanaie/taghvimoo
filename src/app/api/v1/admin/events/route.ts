// src/app/api/v1/admin/events/route.ts
// Super Admin Central Event Viewer API: query domain events across all businesses or per business.
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import { listAllEventsForSuperAdmin } from '@/lib/audit/repository'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json(
      { error: 'این بخش فقط برای مدیر ارشد پلتفرم در دسترس است.' },
      { status: 403 },
    )
  }

  const sp = req.nextUrl.searchParams
  const businessId = sp.get('businessId')?.trim() || null
  const entityType = sp.get('entityType')?.trim() || null
  const action = sp.get('action')?.trim() || null
  const q = sp.get('q')?.trim() || null
  const fromRaw = sp.get('from')?.trim()
  const toRaw = sp.get('to')?.trim()
  const limitRaw = sp.get('limit')?.trim()

  const fromDate = fromRaw ? new Date(fromRaw) : null
  const toDate = toRaw ? new Date(toRaw) : null
  const limit = limitRaw ? Math.min(300, Math.max(1, parseInt(limitRaw, 10) || 100)) : 120

  const result = await listAllEventsForSuperAdmin({
    businessId,
    entityType,
    action,
    q,
    fromDate: fromDate && !isNaN(fromDate.getTime()) ? fromDate : null,
    toDate: toDate && !isNaN(toDate.getTime()) ? toDate : null,
    limit,
  })

  return NextResponse.json(result)
}
