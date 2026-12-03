// src/app/api/v1/admin/payouts/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import {
  listPayoutsAndStatsForAdmin,
  reviewPayoutForAdmin,
} from '@/lib/finance/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const reviewSchema = z.object({
  payoutId: z.string().trim().min(1),
  decision: z.enum(['PAID', 'REJECTED']),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json({ error: 'فقط مدیر ارشد سامانه مجاز به مشاهده است.' }, { status: 403 })
  }

  const data = await listPayoutsAndStatsForAdmin()
  return NextResponse.json(data)
}

export async function PATCH(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json({ error: 'فقط مدیر ارشد سامانه مجاز به تایید تسویه است.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = reviewSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات بررسی تسویه معتبر نیست.' }, { status: 400 })
  }

  const result = await reviewPayoutForAdmin({
    payoutId: parsed.data.payoutId,
    adminId: session.id,
    decision: parsed.data.decision,
  })
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.payout?.businessId) {
    const adminName = session.name ?? 'مدیر ارشد پلتفرم'
    await dispatchDomainEvent({
      businessId: result.payout.businessId,
      actorUserId: session.id,
      actorName: adminName,
      actorPhone: session.phoneNumber,
      actorRole: 'SUPER_ADMIN',
      action: parsed.data.decision === 'PAID' ? 'PAYOUT_APPROVED' : 'PAYOUT_REJECTED',
      entityType: 'FINANCE',
      entityId: result.payout.id,
      summaryFa:
        parsed.data.decision === 'PAID'
          ? `تایید و پرداخت درخواست تسویه ${result.payout.amountToman.toLocaleString('fa-IR')} تومان توسط ${adminName}`
          : `رد درخواست تسویه ${result.payout.amountToman.toLocaleString('fa-IR')} تومان توسط ${adminName}`,
      metadata: {
        businessId: result.payout.businessId,
        payoutId: result.payout.id,
        amountToman: result.payout.amountToman,
        decision: parsed.data.decision,
        adminUserId: session.id,
        adminName,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, payout: result.payout })
}
