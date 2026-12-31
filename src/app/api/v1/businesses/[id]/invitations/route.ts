// src/app/api/v1/businesses/[id]/invitations/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa } from '@/lib/auth/capabilities'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import {
  createBusinessInvitation,
  listInvitationsForBusiness,
} from '@/lib/tenants/invitations'

const createInvitationSchema = z.object({
  phoneNumber: z.string().trim().min(10, 'شماره همراه الزامی است.').max(25),
  displayName: z.string().trim().min(2, 'نام و نام خانوادگی الزامی است.').max(120),
  specialtyTitle: z.string().trim().max(120).optional(),
  branchId: z.string().trim().nullable().optional(),
  role: z.enum(['ADMIN', 'BRANCH_MANAGER', 'OPERATOR', 'STAFF']),
  isBookable: z.boolean().optional(),
})

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const result = await listInvitationsForBusiness(params.id, session.id)
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 403 })
  }

  return NextResponse.json({
    invitations: (result.invitations ?? []).map((inv) => ({
      ...inv,
      roleLabelFa: getRoleLabelFa(inv.role),
    })),
  })
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = createInvitationSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات دعوت‌نامه نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await createBusinessInvitation({
    businessId: params.id,
    actorUserId: session.id,
    ...parsed.data,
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
        summaryFa: `رد تلاش غیرمجاز برای ارسال دعوت‌نامه با نقش ${getRoleLabelFa(parsed.data.role)}`,
        metadata: {
          attemptedRole: parsed.data.role,
          branchId: parsed.data.branchId ?? null,
        },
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
    action: 'INVITATION_CREATED',
    entityType: 'INVITATION',
    entityId: result.invitation.id,
    summaryFa: `ارسال دعوت‌نامه به «${result.invitation.displayName}» برای نقش ${getRoleLabelFa(result.invitation.role)}`,
    metadata: {
      phoneNumber: result.invitation.phoneNumber,
      role: result.invitation.role,
      branchId: result.invitation.branchId,
      expiresAt: result.invitation.expiresAt.toISOString(),
    },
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
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  )
}
