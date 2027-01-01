// src/app/api/v1/memberships/plans/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createMembershipPlanForBusiness,
  deleteMembershipPlanForBusiness,
  listMembershipPlansForBusiness,
  updateMembershipPlanForBusiness,
} from '@/lib/finance/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const createPlanSchema = z.object({
  businessId: z.string().trim().min(1),
  branchId: z.string().trim().nullable().optional(),
  nameFa: z.string().trim().min(2, 'نام پلن الزامی است.').max(120),
  billingCycle: z.enum(['MONTHLY', 'QUARTERLY', 'SESSION_PACK']),
  durationDays: z.number().int().min(1).max(730),
  sessionCredits: z.number().int().min(1).max(500).nullable().optional(),
  priceToman: z.number().int().min(0).max(500000000),
})

const patchPlanSchema = z.object({
  planId: z.string().trim().min(1),
  isActive: z.boolean().optional(),
  priceToman: z.number().int().min(0).max(500000000).optional(),
})

export async function GET(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }
  const activeOnly = req.nextUrl.searchParams.get('activeOnly') === 'true'
  const plans = await listMembershipPlansForBusiness(businessId, activeOnly)
  return NextResponse.json({ plans })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = createPlanSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات پلن عضویت نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await createMembershipPlanForBusiness(
    parsed.data.businessId,
    session.id,
    {
      branchId: parsed.data.branchId,
      nameFa: parsed.data.nameFa,
      billingCycle: parsed.data.billingCycle,
      durationDays: parsed.data.durationDays,
      sessionCredits: parsed.data.sessionCredits,
      priceToman: parsed.data.priceToman,
    },
  )

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.plan) {
    await dispatchDomainEvent({
      businessId: result.plan.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'MEMBERSHIP_PLAN_CREATED',
      entityType: 'MEMBERSHIP_PLAN',
      entityId: result.plan.id,
      summaryFa: `ایجاد پلن عضویت «${result.plan.nameFa}» (${result.plan.priceToman} تومان)`,
      metadata: { billingCycle: result.plan.billingCycle, priceToman: result.plan.priceToman },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, plan: result.plan }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = patchPlanSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات بروزرسانی پلن نامعتبر است.' }, { status: 400 })
  }

  const result = await updateMembershipPlanForBusiness(
    parsed.data.planId,
    session.id,
    {
      isActive: parsed.data.isActive,
      priceToman: parsed.data.priceToman,
    },
  )
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.plan) {
    await dispatchDomainEvent({
      businessId: result.plan.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'MEMBERSHIP_PLAN_UPDATED',
      entityType: 'MEMBERSHIP_PLAN',
      entityId: result.plan.id,
      summaryFa: `ویرایش پلن عضویت «${result.plan.nameFa}» (${result.plan.isActive ? 'فعال' : 'غیرفعال'})`,
      metadata: { isActive: result.plan.isActive, priceToman: result.plan.priceToman },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, plan: result.plan })
}

export async function DELETE(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const planId = req.nextUrl.searchParams.get('planId')?.trim()
  if (!planId) {
    return NextResponse.json({ error: 'شناسهٔ پلن الزامی است.' }, { status: 400 })
  }

  const result = await deleteMembershipPlanForBusiness(planId, session.id)
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.businessId) {
    await dispatchDomainEvent({
      businessId: result.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'MEMBERSHIP_PLAN_UPDATED',
      entityType: 'MEMBERSHIP_PLAN',
      entityId: planId,
      summaryFa: `حذف پلن عضویت «${result.nameFa || planId}»`,
      metadata: { deleted: true },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true })
}
