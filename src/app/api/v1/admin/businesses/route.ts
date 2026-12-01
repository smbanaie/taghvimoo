// src/app/api/v1/admin/businesses/route.ts
// Super Admin console API: list all businesses, inspect metrics, moderate visibility & status.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import { BUSINESS_CATEGORIES, PRESET_HEADER_THEMES } from '@/lib/tenants/presets'
import {
  listAllBusinessesForSuperAdmin,
  moderateBusinessBySuperAdmin,
} from '@/lib/tenants/repository'

const moderateSchema = z.object({
  businessId: z.string().trim().min(1),
  isPublic: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
})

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

  const businesses = await listAllBusinessesForSuperAdmin()
  const stats = {
    totalBusinesses: businesses.length,
    activeBusinesses: businesses.filter((b) => b.status === 'ACTIVE').length,
    publicBusinesses: businesses.filter((b) => b.isPublic && b.status === 'ACTIVE').length,
    suspendedBusinesses: businesses.filter((b) => b.status === 'SUSPENDED').length,
    totalBranches: businesses.reduce((sum, b) => sum + b.branchCount, 0),
    totalStaff: businesses.reduce((sum, b) => sum + b.staffCount, 0),
  }

  return NextResponse.json({
    businesses,
    stats,
    categories: BUSINESS_CATEGORIES,
    presets: PRESET_HEADER_THEMES,
  })
}

export async function PATCH(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = moderateSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات نامعتبر است.' }, { status: 400 })
  }

  const updated = await moderateBusinessBySuperAdmin(parsed.data.businessId, {
    ...(parsed.data.isPublic !== undefined ? { isPublic: parsed.data.isPublic } : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
  })

  if (!updated) {
    return NextResponse.json({ error: 'کسب‌وکار یافت نشد.' }, { status: 404 })
  }

  return NextResponse.json({ success: true, business: updated })
}
