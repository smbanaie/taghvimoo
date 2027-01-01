// src/app/api/v1/businesses/[id]/transfer-ownership/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { transferBusinessOwnership } from '@/lib/tenants/repository'

const transferSchema = z.object({
  targetMemberId: z.string().trim().min(1, 'انتخاب مدیر مقصد الزامی است.'),
  demotePreviousOwnerTo: z.enum(['ADMIN', 'OWNER']).optional().default('ADMIN'),
  confirmText: z.string().trim().min(1, 'برای انتقال مالکیت باید عبارت TRANSFER یا انتقال را وارد کنید.'),
})

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = transferSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات انتقال مالکیت نامعتبر است.' },
      { status: 400 },
    )
  }

  const normalizedConfirm = parsed.data.confirmText.trim().toUpperCase()
  if (normalizedConfirm !== 'TRANSFER' && normalizedConfirm !== 'انتقال') {
    return NextResponse.json(
      { error: 'عبارت تأیید انتقال مالکیت نامعتبر است. عبارت TRANSFER یا انتقال را وارد کنید.' },
      { status: 400 },
    )
  }

  const result = await transferBusinessOwnership({
    businessId: params.id,
    actorUserId: session.id,
    targetMemberId: parsed.data.targetMemberId,
    demotePreviousOwnerTo: parsed.data.demotePreviousOwnerTo,
  })

  if (result.error || !result.newOwner) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await dispatchDomainEvent({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    actorRole: 'OWNER',
    action: 'OWNERSHIP_TRANSFERRED',
    entityType: 'BUSINESS',
    entityId: params.id,
    summaryFa: `انتقال مالکیت کسب‌وکار به «${result.newOwner.displayName}»`,
    metadata: {
      previousOwnerUserId: session.id,
      previousOwnerNewRole: parsed.data.demotePreviousOwnerTo,
      newOwnerMemberId: result.newOwner.id,
      newOwnerUserId: result.newOwner.userId,
    },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({
    success: true,
    previousOwner: result.previousOwner ?? null,
    newOwner: result.newOwner,
  })
}
