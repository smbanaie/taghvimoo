// src/app/api/v1/account/insights/route.ts
// Returns recent searches, recently viewed businesses, and personalized recommendations.
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getCustomerInsights } from '@/lib/analytics/tracking'
import { listUserBusinessLists } from '@/lib/customer/lists'

export const dynamic = 'force-dynamic'

const VISITOR_COOKIE = 'vm_vid'

export async function GET(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req)
    const visitorId = req.cookies.get(VISITOR_COOKIE)?.value || null

    if (!session && !visitorId) {
      return NextResponse.json({
        recentSearches: [],
        recentlyViewed: [],
        recommended: [],
        stats: { searchesCount: 0, clicksCount: 0, viewsCount: 0 },
      })
    }

    let excludeBusinessIds: string[] = []
    if (session) {
      const lists = await listUserBusinessLists(session.id)
      excludeBusinessIds = lists.flatMap((l) => l.items.map((it) => it.businessId))
    }

    const insights = await getCustomerInsights({
      userId: session?.id ?? null,
      visitorId,
      excludeBusinessIds,
    })

    return NextResponse.json(insights, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('account/insights GET error:', err)
    return NextResponse.json({ error: 'خطا در دریافت پیشنهادها.' }, { status: 500 })
  }
}
