// src/app/api/v1/businesses/[id]/staff/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa, isBranchScopedMember } from '@/lib/auth/capabilities'
import { listAvailabilityForMember } from '@/lib/availability/repository'
import {
  addStaffMemberToBusiness,
  listStaffForBusiness,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const createStaffSchema = z.object({
  displayName: z.string().trim().min(2, 'نام متخصص الزامی است.').max(120),
  phoneNumber: z.string().trim().max(25).optional(),
  specialtyTitle: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(600).optional(),
  branchId: z.string().trim().nullable().optional(),
  role: z
    .enum(['ADMIN', 'BRANCH_MANAGER', 'OPERATOR', 'STAFF'])
    .optional()
    .default('STAFF'),
  isBookable: z.boolean().optional().default(true),
})

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const member = await requireBusinessRole(params.id, session.id, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!member) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const allStaff = await listStaffForBusiness(params.id)
  const scopedStaff = isBranchScopedMember(member)
    ? allStaff.filter((s) => s.branchId === member.branchId)
    : allStaff

  const enriched = await Promise.all(
    scopedStaff.map(async (s) => ({
      ...s,
      roleLabelFa: getRoleLabelFa(s.role),
      availability: await listAvailabilityForMember(s.id),
    })),
  )

  return NextResponse.json({ staff: enriched, myRole: member.role, myBranchId: member.branchId })
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const ownerMember = await requireBusinessRole(params.id, session.id, ['OWNER'])
  if (!ownerMember) {
    const anyMember = await requireBusinessRole(params.id, session.id, [
      'ADMIN',
      'BRANCH_MANAGER',
      'OPERATOR',
      'STAFF',
    ])
    if (anyMember) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: anyMember.role,
        action: 'SECURITY_ROLE_ESCALATION_DENIED',
        entityType: 'STAFF',
        summaryFa: 'رد تلاش غیرمجاز برای افزودن مستقیم عضو (باید از مسیر دعوت‌نامه استفاده شود)',
        metadata: { endpoint: 'legacy-staff-direct-add' },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json(
      {
        error:
          'افزودن مستقیم پرسنل فقط برای مالک کسب‌وکار مجاز است. لطفاً از بخش دعوت‌نامه‌ها استفاده کنید.',
      },
      { status: 403 },
    )
  }

  const raw = await req.json().catch(() => null)
  const parsed = createStaffSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات پرسنل نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await addStaffMemberToBusiness(params.id, session.id, parsed.data)
  if (result.error) {
    if (result.isEscalationAttempt) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        actorRole: result.actorRole,
        action: 'SECURITY_ROLE_ESCALATION_DENIED',
        entityType: 'STAFF',
        summaryFa: `رد تلاش غیرمجاز برای افزودن عضو با نقش ${getRoleLabelFa(parsed.data.role)}`,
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
    action: 'STAFF_ADDED',
    entityType: 'STAFF',
    entityId: result.member?.id ?? null,
    summaryFa: `افزودن همکار جدید «${parsed.data.displayName}» با نقش ${getRoleLabelFa(parsed.data.role)}`,
    metadata: { role: parsed.data.role, branchId: parsed.data.branchId ?? null },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, member: result.member }, { status: 201 })
}
