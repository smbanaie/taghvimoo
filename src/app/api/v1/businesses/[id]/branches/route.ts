// src/app/api/v1/businesses/[id]/branches/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createBranchForBusiness,
  listBranchesForBusiness,
  requireBusinessRole,
} from '@/lib/tenants/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const createBranchSchema = z.object({
  name: z.string().trim().min(2, 'نام شعبه الزامی است.').max(120),
  city: z.string().trim().min(1, 'نام شهر الزامی است.').max(60),
  neighborhood: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(25).optional(),
  isDefault: z.boolean().optional().default(false),
})

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const member = await requireBusinessRole(params.id, session.id)
  if (!member) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const branches = await listBranchesForBusiness(params.id)
  return NextResponse.json({ branches })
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
  const parsed = createBranchSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات شعبه نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await createBranchForBusiness(params.id, session.id, parsed.data)
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await recordBusinessAuditLog({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    action: 'BRANCH_CREATED',
    entityType: 'BRANCH',
    entityId: result.branch?.id ?? null,
    summaryFa: `افزودن شعبهٔ «${parsed.data.name}» در شهر ${parsed.data.city}`,
    metadata: { city: parsed.data.city, neighborhood: parsed.data.neighborhood ?? null },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, branch: result.branch }, { status: 201 })
}
