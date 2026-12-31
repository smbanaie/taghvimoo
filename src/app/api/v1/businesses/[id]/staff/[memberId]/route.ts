// src/app/api/v1/businesses/[id]/staff/[memberId]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getRoleLabelFa, isBranchScopedMember } from '@/lib/auth/capabilities'
import { replaceMemberAvailability } from '@/lib/availability/repository'
import { isValidTime, isValidWeekday } from '@/lib/availability/store'
import {
  listStaffForBusiness,
  requireBusinessRole,
  updateStaffMemberInBusiness,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const patchStaffSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  specialtyTitle: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(600).optional(),
  branchId: z.string().trim().nullable().optional(),
  role: z.enum(['OWNER', 'ADMIN', 'BRANCH_MANAGER', 'OPERATOR', 'STAFF']).optional(),
  isBookable: z.boolean().optional(),
  isActive: z.boolean().optional(),
})

const availabilityRuleSchema = z.object({
  weekday: z.number().int().refine(isValidWeekday, 'روز هفته نامعتبر است.'),
  startTime: z.string().refine(isValidTime, 'ساعت شروع نامعتبر است.'),
  endTime: z.string().refine(isValidTime, 'ساعت پایان نامعتبر است.'),
  isActive: z.boolean().default(true),
})

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; memberId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = patchStaffSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات نامعتبر است.' }, { status: 400 })
  }

  const result = await updateStaffMemberInBusiness(
    params.id,
    params.memberId,
    session.id,
    parsed.data,
  )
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
        entityId: params.memberId,
        summaryFa: `رد تلاش غیرمجاز برای تغییر دسترسی یا وضعیت عضو تیم`,
        metadata: {
          memberId: params.memberId,
          attemptedRole: parsed.data.role ?? null,
          attemptedIsActive: parsed.data.isActive ?? null,
          reason: result.error,
        },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  const prev = result.previousMember
  const next = result.member
  const ipAddress = extractRequestIp(req)

  if (prev && next && prev.role !== next.role) {
    await dispatchDomainEvent({
      businessId: params.id,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: result.actorRole,
      action: 'STAFF_ROLE_CHANGED',
      entityType: 'STAFF',
      entityId: params.memberId,
      summaryFa: `تغییر نقش «${next.displayName}» از ${getRoleLabelFa(prev.role)} به ${getRoleLabelFa(next.role)}`,
      metadata: {
        memberId: params.memberId,
        previousRole: prev.role,
        nextRole: next.role,
      },
      ipAddress,
    })
  } else if (prev && next && prev.isActive && !next.isActive) {
    await dispatchDomainEvent({
      businessId: params.id,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: result.actorRole,
      action: 'STAFF_DEACTIVATED',
      entityType: 'STAFF',
      entityId: params.memberId,
      summaryFa: `غیرفعال‌سازی عضو تیم «${next.displayName}» (${getRoleLabelFa(next.role)})`,
      metadata: { memberId: params.memberId, role: next.role },
      ipAddress,
    })
  } else if (prev && next && !prev.isActive && next.isActive) {
    await dispatchDomainEvent({
      businessId: params.id,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: result.actorRole,
      action: 'STAFF_REACTIVATED',
      entityType: 'STAFF',
      entityId: params.memberId,
      summaryFa: `فعال‌سازی مجدد عضو تیم «${next.displayName}»`,
      metadata: { memberId: params.memberId, role: next.role },
      ipAddress,
    })
  } else {
    await dispatchDomainEvent({
      businessId: params.id,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      actorRole: result.actorRole,
      action: 'STAFF_UPDATED',
      entityType: 'STAFF',
      entityId: params.memberId,
      summaryFa: `بروزرسانی اطلاعات همکار «${next?.displayName || params.memberId}»`,
      metadata: {
        businessId: params.id,
        memberId: params.memberId,
        updatedFields: Object.keys(parsed.data),
      },
      ipAddress,
    })
  }

  return NextResponse.json({ success: true, member: next })
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string; memberId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const actor = await requireBusinessRole(params.id, session.id, [
    'OWNER',
    'ADMIN',
    'BRANCH_MANAGER',
  ])
  if (!actor) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  if (isBranchScopedMember(actor)) {
    const members = await listStaffForBusiness(params.id)
    const target = members.find((m) => m.id === params.memberId)
    if (!target || target.branchId !== actor.branchId) {
      return NextResponse.json(
        { error: 'شما فقط مجاز به ویرایش ساعات کاری اعضای شعبهٔ خود هستید.' },
        { status: 403 },
      )
    }
  }

  const raw = await req.json().catch(() => null)
  const parsed = z.object({ rules: z.array(availabilityRuleSchema) }).safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'ساعات کاری نامعتبر است.' },
      { status: 400 },
    )
  }

  const rules = await replaceMemberAvailability({
    hostId: session.id,
    businessId: params.id,
    memberId: params.memberId,
    rules: parsed.data.rules,
  })

  await dispatchDomainEvent({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    actorRole: actor.role,
    action: 'STAFF_AVAILABILITY_UPDATED',
    entityType: 'AVAILABILITY',
    entityId: params.memberId,
    summaryFa: `بروزرسانی برنامهٔ ساعت کاری همکار (${rules.length} بازه)`,
    metadata: { businessId: params.id, memberId: params.memberId, rulesCount: rules.length },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, availability: rules })
}
