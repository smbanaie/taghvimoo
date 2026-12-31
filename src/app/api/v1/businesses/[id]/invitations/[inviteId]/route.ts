// src/app/api/v1/businesses/[id]/invitations/[inviteId]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa } from '@/lib/auth/capabilities'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import {
  resendBusinessInvitation,
  revokeBusinessInvitation,
} from '@/lib/tenants/invitations'

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; inviteId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const result = await resendBusinessInvitation({
    businessId: params.id,
    inviteId: params.inviteId,
    actorUserId: session.id,
  })
  if (result.error || !result.invitation) {
    if (result.isEscalationAttempt) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: result.actorRole,
        action: 'SECURITY_ROLE_ESCALATION_DENIED',
        entityType: 'INVITATION',
        entityId: params.inviteId,
        summaryFa: 'رد تلاش غیرمجاز برای ارسال مجدد دعوت‌نامه',
        metadata: { inviteId: params.inviteId },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await dispatchDomainEvent({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    actorRole: result.actorRole,
    action: 'INVITATION_RESENT',
    entityType: 'INVITATION',
    entityId: result.invitation.id,
    summaryFa: `ارسال مجدد دعوت‌نامه برای «${result.invitation.displayName}» (${getRoleLabelFa(result.invitation.role)})`,
    metadata: { expiresAt: result.invitation.expiresAt.toISOString() },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json(
    {
      success: true,
      inviteToken: result.inviteToken,
      invitation: {
        ...result.invitation,
        roleLabelFa: getRoleLabelFa(result.invitation.role),
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; inviteId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const result = await revokeBusinessInvitation({
    businessId: params.id,
    inviteId: params.inviteId,
    actorUserId: session.id,
  })
  if (result.error || !result.invitation) {
    if (result.isEscalationAttempt) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: result.actorRole,
        action: 'SECURITY_ROLE_ESCALATION_DENIED',
        entityType: 'INVITATION',
        entityId: params.inviteId,
        summaryFa: 'رد تلاش غیرمجاز برای لغو دعوت‌نامه',
        metadata: { inviteId: params.inviteId },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await dispatchDomainEvent({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    actorRole: result.actorRole,
    action: 'INVITATION_REVOKED',
    entityType: 'INVITATION',
    entityId: result.invitation.id,
    summaryFa: `لغو دعوت‌نامهٔ «${result.invitation.displayName}»`,
    metadata: { phoneNumber: result.invitation.phoneNumber, role: result.invitation.role },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, invitation: result.invitation })
}
