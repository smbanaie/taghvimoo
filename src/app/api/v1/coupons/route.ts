// src/app/api/v1/coupons/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createCouponForBusiness,
  listCouponsForBusiness,
} from '@/lib/finance/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const createCouponSchema = z.object({
  businessId: z.string().trim().min(1),
  code: z.string().trim().min(3).max(32),
  discountType: z.enum(['PERCENT', 'FIXED']),
  discountValue: z.number().int().min(1),
  maxUses: z.number().int().min(1).nullable().optional(),
  perUserLimit: z.number().int().min(1).max(100).optional(),
  minAmountToman: z.number().int().min(0).optional(),
  validFrom: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }

  const result = await listCouponsForBusiness(businessId, session.id)
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }
  return NextResponse.json({ coupons: result.coupons ?? [] })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = createCouponSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات کد تخفیف نامعتبر است.' },
      { status: 400 },
    )
  }

  const d = parsed.data
  const result = await createCouponForBusiness(d.businessId, session.id, {
    code: d.code,
    discountType: d.discountType,
    discountValue: d.discountValue,
    maxUses: d.maxUses ?? null,
    perUserLimit: d.perUserLimit ?? 1,
    minAmountToman: d.minAmountToman ?? 0,
    validFrom: d.validFrom ? new Date(d.validFrom) : null,
    validUntil: d.validUntil ? new Date(d.validUntil) : null,
  })

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.coupon) {
    await recordBusinessAuditLog({
      businessId: d.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'COUPON_CREATED',
      entityType: 'COUPON',
      entityId: result.coupon.id,
      summaryFa: `ایجاد کد تخفیف «${result.coupon.code}»`,
      metadata: {
        discountType: result.coupon.discountType,
        discountValue: result.coupon.discountValue,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, coupon: result.coupon }, { status: 201 })
}
