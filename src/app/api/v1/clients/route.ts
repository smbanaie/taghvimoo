// src/app/api/v1/clients/route.ts
// Business-dashboard only: list client dossiers for a business.
// Never exposes note bodies beyond the role-based visibility filter applied in
// the repository (AUTHOR_ONLY notes are only returned to their author).
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listClientsForBusiness } from '@/lib/notes/repository'

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }
  const search = req.nextUrl.searchParams.get('search')?.trim() || undefined

  const result = await listClientsForBusiness({
    businessId,
    userId: session.id,
    search,
  })
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }
  return NextResponse.json({ clients: result.clients ?? [] })
}
