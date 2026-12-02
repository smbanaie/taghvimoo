// src/app/api/v1/businesses/[id]/branches/[branchId]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { updateBranchForBusiness } from '@/lib/tenants/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const patchBranchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(1).max(60).optional(),
  neighborhood: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(25).optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
})

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; branchId: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = patchBranchSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات نامعتبر است.' }, { status: 400 })
  }

  const result = await updateBranchForBusiness(
    params.id,
    params.branchId,
    session.id,
    parsed.data,
  )
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await recordBusinessAuditLog({
    businessId: params.id,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    action: 'BRANCH_UPDATED',
    entityType: 'BRANCH',
    entityId: params.branchId,
    summaryFa: `بروزرسانی اطلاعات شعبهٔ «${result.branch?.name || params.branchId}»`,
    metadata: { updatedFields: Object.keys(parsed.data) },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, branch: result.branch })
}
