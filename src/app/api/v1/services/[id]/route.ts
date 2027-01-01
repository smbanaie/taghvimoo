// src/app/api/v1/services/[id]/route.ts
// PATCH  /api/v1/services/:id -> update host or business service + staff assignment
// DELETE /api/v1/services/:id -> delete host or business service
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  deleteServiceForHost,
  resolveEventType,
  updateServiceForHost,
} from '@/lib/event-types/repository'
import {
  getStaffIdsForService,
  listBusinessIdsForUser,
  listIntakeFieldsForService,
  setStaffIdsForService,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const updateServiceSchema = z.object({
  businessId: z.string().trim().nullable().optional(),
  branchId: z.string().trim().nullable().optional(),
  serviceKind: z.enum(['APPOINTMENT', 'GROUP_CLASS', 'GYM_PASS']).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  titleFa: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  duration: z.coerce.number().int().min(5).max(480).optional(),
  bufferBeforeMin: z.coerce.number().int().min(0).max(180).optional(),
  bufferAfterMin: z.coerce.number().int().min(0).max(180).optional(),
  capacity: z.coerce.number().int().min(1).max(200).optional(),
  priceToman: z.coerce.number().int().min(0).max(500_000_000).optional(),
  requiresApproval: z.boolean().optional(),
  allowCash: z.boolean().optional(),
  allowOnline: z.boolean().optional(),
  bookingMinLead: z.coerce.number().int().min(0).max(43200).optional(),
  meetingUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (v) => v === '' || /^https?:\/\//i.test(v),
      'لینک جلسه باید با http:// یا https:// شروع شود.',
    )
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v)),
  depositPercent: z.coerce.number().int().min(0).max(99).optional(),
  isActive: z.boolean().optional(),
  staffMemberIds: z.array(z.string().trim()).optional(),
})

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  )
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const raw = await req.json()
    const parsed = updateServiceSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات ورودی نامعتبر است.' },
        { status: 400 },
      )
    }

    const authorizedBizIds = await listBusinessIdsForUser(session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])

    const updated = await updateServiceForHost(
      session.id,
      params.id,
      parsed.data,
      authorizedBizIds,
    )
    if (!updated) {
      return NextResponse.json({ error: 'خدمت یافت نشد یا دسترسی غیرمجاز است.' }, { status: 404 })
    }

    const staffMemberIds =
      parsed.data.staffMemberIds !== undefined
        ? await setStaffIdsForService(params.id, parsed.data.staffMemberIds)
        : await getStaffIdsForService(params.id)

    const intakeFields = await listIntakeFieldsForService(params.id)

    if (updated.businessId) {
      await dispatchDomainEvent({
        businessId: updated.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'SERVICE_UPDATED',
        entityType: 'SERVICE',
        entityId: updated.id,
        summaryFa: `ویرایش خدمت «${updated.titleFa || updated.title}»`,
        metadata: { businessId: updated.businessId, serviceId: updated.id, updatedFields: Object.keys(parsed.data) },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json({
      success: true,
      service: { ...updated, staffMemberIds, intakeFields },
    })
  } catch (err) {
    console.error('update-service error:', err)
    return NextResponse.json(
      { error: 'خطا در بروزرسانی خدمت.' },
      { status: 500 },
    )
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const existingService = await resolveEventType(params.id, session.id)
    const authorizedBizIds = await listBusinessIdsForUser(session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])
    const deleted = await deleteServiceForHost(
      session.id,
      params.id,
      authorizedBizIds,
    )
    if (!deleted) {
      return NextResponse.json({ error: 'خدمت یافت نشد یا دسترسی غیرمجاز است.' }, { status: 404 })
    }
    if (existingService?.businessId) {
      await dispatchDomainEvent({
        businessId: existingService.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'SERVICE_DELETED',
        entityType: 'SERVICE',
        entityId: params.id,
        summaryFa: `حذف خدمت «${existingService.titleFa || existingService.title}»`,
        metadata: { businessId: existingService.businessId, serviceId: params.id },
        ipAddress: extractRequestIp(req),
      })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('delete-service error:', err)
    return NextResponse.json(
      { error: 'خطا در حذف خدمت.' },
      { status: 500 },
    )
  }
}
