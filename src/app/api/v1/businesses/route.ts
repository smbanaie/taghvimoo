// src/app/api/v1/businesses/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createBusinessWithDefaults,
  listBranchesForBusiness,
  listBusinessesForUser,
  listStaffForBusiness,
} from '@/lib/tenants/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const createBusinessSchema = z.object({
  name: z.string().trim().min(2, 'نام کسب‌وکار باید حداقل ۲ کاراکتر باشد.').max(120),
  slug: z.string().trim().min(3, 'آدرس اختصاصی الزامی است.').max(45),
  categoryId: z.string().trim().min(1, 'انتخاب دسته‌بندی الزامی است.'),
  description: z.string().trim().max(1000).optional(),
  isPublic: z.boolean().optional().default(true),
  headerType: z.enum(['CUSTOM', 'PRESET']).optional().default('PRESET'),
  headerImageUrl: z.string().trim().max(500).nullable().optional(),
  presetThemeId: z.string().trim().max(60).optional(),
  requiresApprovalDefault: z.boolean().optional().default(false),
  allowCashPayment: z.boolean().optional().default(true),
  allowOnlinePayment: z.boolean().optional().default(true),
  branchName: z.string().trim().max(120).optional(),
  city: z.string().trim().min(1, 'نام شهر الزامی است.').max(60),
  neighborhood: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  branchPhone: z.string().trim().max(25).optional(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  try {
    const businesses = await listBusinessesForUser(session.id)
    return NextResponse.json({ businesses })
  } catch (err) {
    console.error('list-businesses error:', err)
    return NextResponse.json({ error: 'خطا در دریافت لیست کسب‌وکارها.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  try {
    const raw = await req.json()
    const parsed = createBusinessSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات ورودی نامعتبر است.' },
        { status: 400 },
      )
    }

    const result = await createBusinessWithDefaults(
      session.id,
      session.phoneNumber,
      session.name,
      parsed.data,
    )

    if (result.error || !result.business) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 })
    }

    const [branches, staffMembers] = await Promise.all([
      listBranchesForBusiness(result.business.id),
      listStaffForBusiness(result.business.id),
    ])

    await recordBusinessAuditLog({
      businessId: result.business.id,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: 'OWNER',
      action: 'BUSINESS_CREATED',
      entityType: 'BUSINESS',
      entityId: result.business.id,
      summaryFa: `ایجاد کسب‌وکار «${result.business.name}» با نشانی /${result.business.slug}`,
      metadata: {
        slug: result.business.slug,
        categoryId: result.business.categoryId,
        isPublic: result.business.isPublic,
      },
      ipAddress: extractRequestIp(req),
    })

    return NextResponse.json(
      {
        success: true,
        business: result.business,
        branches,
        staff: staffMembers[0] ?? null,
        staffMembers,
      },
      { status: 201 },
    )
  } catch (err) {
    console.error('create-business error:', err)
    return NextResponse.json({ error: 'خطا در ایجاد کسب‌وکار.' }, { status: 500 })
  }
}
