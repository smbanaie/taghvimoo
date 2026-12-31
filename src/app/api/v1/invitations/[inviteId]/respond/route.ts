// src/app/api/v1/invitations/[inviteId]/respond/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa } from '@/lib/auth/capabilities'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { respondToInvitation } from '@/lib/tenants/invitations'

const respondSchema = z.object({
  decision: z.enum(['ACCEPT', 'DECLINE']),
  inviteToken: z.string().trim().min(16).max(128).optional(),
})

export async function POST(
  req: NextRequest,
  { params }: { params: { inviteId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = respondSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'پاسخ دعوت‌نامه نامعتبر است.' }, { status: 400 })
  }

  const result = await respondToInvitation({
    inviteId: params.inviteId,
    userId: session.id,
    userPhone: session.phoneNumber,
    userName: session.name,
    inviteToken: parsed.data.inviteToken,
    decision: parsed.data.decision,
  })

  if (result.error || !result.invitation) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await dispatchDomainEvent({
    businessId: result.invitation.businessId,
    actorUserId: session.id,
    actorName: session.name ?? result.invitation.displayName,
    actorPhone: session.phoneNumber,
    actorRole: result.member?.role ?? result.invitation.role,
    action:
      parsed.data.decision === 'ACCEPT' ? 'INVITATION_ACCEPTED' : 'INVITATION_DECLINED',
    entityType: 'INVITATION',
    entityId: result.invitation.id,
    summaryFa:
      parsed.data.decision === 'ACCEPT'
        ? `پذیرش دعوت‌نامه توسط «${session.name || result.invitation.displayName}» با نقش ${getRoleLabelFa(result.invitation.role)}`
        : `رد دعوت‌نامه توسط «${session.name || result.invitation.displayName}»`,
    metadata: {
      role: result.invitation.role,
      branchId: result.invitation.branchId,
      decision: parsed.data.decision,
    },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({
    success: true,
    invitation: result.invitation,
    member: result.member ?? null,
  })
}
