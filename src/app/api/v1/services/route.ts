// src/app/api/v1/services/route.ts
// GET  /api/v1/services -> list signed-in host/business services (enriched with staff & intake fields)
// POST /api/v1/services -> create a new service (optionally scoped to businessId/branchId)
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createServiceForHost,
  listServicesForHost,
  listServicesForHostAndBusinesses,
} from '@/lib/event-types/repository'
import {
  getStaffIdsForService,
  listBusinessIdsForUser,
  listIntakeFieldsForService,
  requireBusinessRole,
  setStaffIdsForService,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

const createServiceSchema = z.object({
  businessId: z.string().trim().nullable().optional(),
  branchId: z.string().trim().nullable().optional(),
  serviceKind: z.enum(['APPOINTMENT', 'GROUP_CLASS', 'GYM_PASS']).optional().default('APPOINTMENT'),
  title: z.string().trim().min(1, 'عنوان رویداد الزامی است.').max(200),
  titleFa: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  duration: z.coerce.number().int().min(5).max(480),
  bufferBeforeMin: z.coerce.number().int().min(0).max(180).optional().default(0),
  bufferAfterMin: z.coerce.number().int().min(0).max(180).optional().default(0),
  capacity: z.coerce.number().int().min(1).max(200).optional().default(1),
  priceToman: z.coerce.number().int().min(0).max(500_000_000).optional().default(0),
  requiresApproval: z.boolean().optional().default(false),
  allowCash: z.boolean().optional().default(true),
  allowOnline: z.boolean().optional().default(true),
  bookingMinLead: z.coerce.number().int().min(0).max(43200).default(60),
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
  depositPercent: z.coerce.number().int().min(0).max(99).optional().default(0),
  isActive: z.boolean().optional().default(true),
  staffMemberIds: z.array(z.string().trim()).optional(),
})

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  )
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const businessId = req.nextUrl.searchParams.get('businessId')?.trim() || null
    let rawServices

    if (businessId) {
      const member = await requireBusinessRole(businessId, session.id)
      if (!member) {
        return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
      }
      rawServices = await listServicesForHost(session.id, businessId)
    } else {
      const bizIds = await listBusinessIdsForUser(session.id)
      rawServices = await listServicesForHostAndBusinesses(session.id, bizIds)
    }

    const services = await Promise.all(
      rawServices.map(async (s) => ({
        ...s,
        staffMemberIds: await getStaffIdsForService(s.id),
        intakeFields: await listIntakeFieldsForService(s.id),
      })),
    )

    return NextResponse.json({ services })
  } catch (err) {
    console.error('list-services error:', err)
    return NextResponse.json(
      { error: 'خطا در دریافت لیست خدمات.' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const raw = await req.json()
    const parsed = createServiceSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات ورودی نامعتبر است.' },
        { status: 400 },
      )
    }

    if (parsed.data.businessId) {
      const member = await requireBusinessRole(parsed.data.businessId, session.id, [
        'OWNER',
        'ADMIN',
        'BRANCH_MANAGER',
      ])
      if (!member) {
        return NextResponse.json(
          { error: 'شما مجوز افزودن خدمت برای این کسب‌وکار را ندارید.' },
          { status: 403 },
        )
      }
    }

    const service = await createServiceForHost(session.id, parsed.data)
    let staffMemberIds: string[] = []
    if (parsed.data.staffMemberIds && parsed.data.staffMemberIds.length > 0) {
      staffMemberIds = await setStaffIdsForService(service.id, parsed.data.staffMemberIds)
    }

    if (service.businessId) {
      await dispatchDomainEvent({
        businessId: service.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'SERVICE_CREATED',
        entityType: 'SERVICE',
        entityId: service.id,
        summaryFa: `ایجاد خدمت «${service.titleFa || service.title}» (${service.duration} دقیقه)`,
        metadata: {
          businessId: service.businessId,
          serviceId: service.id,
          serviceKind: service.serviceKind,
          priceToman: service.priceToman,
          duration: service.duration,
        },
        ipAddress: extractRequestIp(req),
      })
    }

    return NextResponse.json(
      {
        success: true,
        service: {
          ...service,
          staffMemberIds,
          intakeFields: [],
        },
      },
      { status: 201 },
    )
  } catch (err) {
    console.error('create-service error:', err)
    return NextResponse.json(
      { error: 'خطا در ایجاد خدمت.' },
      { status: 500 },
    )
  }
}
