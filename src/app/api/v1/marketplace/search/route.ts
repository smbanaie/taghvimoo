// src/app/api/v1/marketplace/search/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { searchPublicBusinesses } from '@/lib/tenants/repository'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl
    const q = searchParams.get('q') || undefined
    const city = searchParams.get('city') || undefined
    const categoryId = searchParams.get('category') || searchParams.get('categoryId') || undefined
    const limitParam = parseInt(searchParams.get('limit') || '24', 10)
    const limit = Number.isFinite(limitParam) ? limitParam : 24

    const businesses = await searchPublicBusinesses({ q, city, categoryId, limit })
    return NextResponse.json({ businesses })
  } catch (err) {
    console.error('marketplace-search error:', err)
    return NextResponse.json(
      { error: 'خطا در جستجوی کسب‌وکارها.' },
      { status: 500 },
    )
  }
}
