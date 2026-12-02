// src/app/api/v1/coupons/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { updateCouponForBusiness } from '@/lib/finance/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const patchSchema = z.object({
  isActive: z.boolean().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
})

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = patchSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات بروزرسانی نامعتبر است.' }, { status: 400 })
  }

  const result = await updateCouponForBusiness(params.id, session.id, parsed.data)
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.coupon) {
    await recordBusinessAuditLog({
      businessId: result.coupon.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'COUPON_UPDATED',
      entityType: 'COUPON',
      entityId: result.coupon.id,
      summaryFa: `بروزرسانی وضعیت کد تخفیف «${result.coupon.code}» (${result.coupon.isActive ? 'فعال' : 'غیرفعال'})`,
      metadata: { isActive: result.coupon.isActive, maxUses: result.coupon.maxUses },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, coupon: result.coupon })
}
