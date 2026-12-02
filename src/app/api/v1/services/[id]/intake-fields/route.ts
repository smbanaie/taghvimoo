// src/app/api/v1/services/[id]/intake-fields/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { resolveEventType } from '@/lib/event-types/repository'
import {
  listIntakeFieldsForService,
  replaceIntakeFieldsForService,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const fieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-zA-Z0-9_]+$/, 'کلید فیلد باید فقط حروف انگلیسی، عدد یا _ باشد.'),
  labelFa: z.string().trim().min(2, 'عنوان پرسش الزامی است.').max(200),
  fieldType: z.enum(['TEXT', 'TEXTAREA', 'NUMBER', 'SELECT', 'MULTI_SELECT', 'CHECKBOX']),
  options: z.array(z.string().trim().min(1)).optional().default([]),
  isRequired: z.boolean().optional().default(false),
})

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const fields = await listIntakeFieldsForService(params.id)
  return NextResponse.json({ fields })
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const service = await resolveEventType(params.id, session.id)
  if (!service) {
    return NextResponse.json({ error: 'خدمت یافت نشد.' }, { status: 404 })
  }

  let authorized = service.hostId === session.id
  if (!authorized && service.businessId) {
    const member = await requireBusinessRole(service.businessId, session.id, [
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
    ])
    authorized = Boolean(member)
  }

  if (!authorized) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = z.object({ fields: z.array(fieldSchema).max(20) }).safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات فرم نامعتبر است.' },
      { status: 400 },
    )
  }

  const fields = await replaceIntakeFieldsForService(params.id, parsed.data.fields)

  if (service.businessId) {
    await recordBusinessAuditLog({
      businessId: service.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'INTAKE_FIELDS_UPDATED',
      entityType: 'INTAKE_FORM',
      entityId: params.id,
      summaryFa: `بروزرسانی فرم اطلاعات پیش از رزرو خدمت «${service.titleFa || service.title}» (${fields.length} پرسش)`,
      metadata: { fieldsCount: fields.length },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, fields })
}
