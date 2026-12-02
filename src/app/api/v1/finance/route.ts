// src/app/api/v1/finance/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createPayoutRequest,
  getBusinessFinanceSummary,
} from '@/lib/finance/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const payoutSchema = z.object({
  businessId: z.string().trim().min(1),
  amountToman: z.number().int().min(10000),
  shebaNumber: z.string().trim().min(20).max(32),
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

  const result = await getBusinessFinanceSummary(businessId, session.id)
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json(result)
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = payoutSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات درخواست تسویه نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await createPayoutRequest({
    businessId: parsed.data.businessId,
    userId: session.id,
    amountToman: parsed.data.amountToman,
    shebaNumber: parsed.data.shebaNumber,
  })

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.payout) {
    await recordBusinessAuditLog({
      businessId: parsed.data.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'PAYOUT_REQUESTED',
      entityType: 'PAYOUT',
      entityId: result.payout.id,
      summaryFa: `ثبت درخواست تسویه شبا به مبلغ ${result.payout.amountToman} تومان`,
      metadata: {
        amountToman: result.payout.amountToman,
        shebaPrefix: result.payout.shebaNumber.slice(0, 8),
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, payout: result.payout }, { status: 201 })
}
