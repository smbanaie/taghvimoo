// src/app/api/v1/coupons/validate/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { validateCouponCode } from '@/lib/finance/repository'

const validateSchema = z.object({
  businessId: z.string().trim().min(1),
  code: z.string().trim().min(1).max(40),
  grossAmountToman: z.number().int().min(0),
  customerPhone: z.string().trim().max(25).optional(),
})

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  const raw = await req.json().catch(() => null)
  const parsed = validateSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات بررسی کد تخفیف معتبر نیست.' }, { status: 400 })
  }

  const result = await validateCouponCode({
    businessId: parsed.data.businessId,
    code: parsed.data.code,
    grossAmountToman: parsed.data.grossAmountToman,
    customerId: session?.id ?? null,
    customerPhone: parsed.data.customerPhone ?? null,
  })

  if (!result.valid) {
    return NextResponse.json(
      { valid: false, error: result.error, breakdown: result.breakdown },
      { status: 400 },
    )
  }

  return NextResponse.json({
    valid: true,
    coupon: result.coupon
      ? {
          id: result.coupon.id,
          code: result.coupon.code,
          discountType: result.coupon.discountType,
          discountValue: result.coupon.discountValue,
        }
      : null,
    breakdown: result.breakdown,
  })
}
