// src/app/api/v1/businesses/[id]/staff/[memberId]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { replaceMemberAvailability } from '@/lib/availability/repository'
import { isValidTime, isValidWeekday } from '@/lib/availability/store'
import {
  requireBusinessRole,
  updateStaffMemberInBusiness,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const patchStaffSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  specialtyTitle: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(600).optional(),
  branchId: z.string().trim().nullable().optional(),
  role: z.enum(['OWNER', 'ADMIN', 'BRANCH_MANAGER', 'STAFF']).optional(),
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
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await dispatchDomainEvent({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    action: 'STAFF_UPDATED',
    entityType: 'STAFF',
    entityId: params.memberId,
    summaryFa: `بروزرسانی اطلاعات همکار «${result.member?.displayName || params.memberId}»`,
    metadata: { businessId: params.id, memberId: params.memberId, updatedFields: Object.keys(parsed.data) },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, member: result.member })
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
