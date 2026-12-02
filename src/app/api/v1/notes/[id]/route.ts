// src/app/api/v1/notes/[id]/route.ts
// Update / soft-delete a private business note. Only the author (or an
// OWNER/ADMIN for BUSINESS_STAFF notes) may mutate it.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { deleteClientNote, updateClientNote } from '@/lib/notes/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const checklistItemSchema = z.object({
  id: z.string().trim().max(80).optional(),
  text: z.string().trim().min(1).max(200),
  done: z.boolean().optional(),
})

const updateNoteSchema = z
  .object({
    businessId: z.string().trim().min(1),
    title: z.string().trim().min(1).max(160).optional(),
    content: z.string().trim().min(1).max(8000).optional(),
    visibility: z.enum(['AUTHOR_ONLY', 'BUSINESS_STAFF']).optional(),
    colorTag: z.string().trim().max(20).nullable().optional(),
    checklist: z.array(checklistItemSchema).max(50).optional(),
    isArchived: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.content !== undefined ||
      value.visibility !== undefined ||
      value.colorTag !== undefined ||
      value.checklist !== undefined ||
      value.isArchived !== undefined,
    { message: 'هیچ تغییری ارسال نشده است.' },
  )

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای ویرایش یادداشت باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = updateNoteSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات یادداشت نامعتبر است.' },
      { status: 400 },
    )
  }

  const { businessId, ...rest } = parsed.data
  const result = await updateClientNote({
    businessId,
    userId: session.id,
    noteId: params.id,
    ...rest,
    checklist: rest.checklist
      ? rest.checklist.map((item) => ({
          id: item.id || crypto.randomUUID(),
          text: item.text,
          done: item.done === true,
        }))
      : undefined,
  })

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await recordBusinessAuditLog({
    businessId,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    action: 'NOTE_UPDATED',
    entityType: 'CLIENT_NOTE',
    entityId: params.id,
    summaryFa: 'ویرایش یادداشت پروندهٔ مشتری',
    metadata: { visibility: result.note?.visibility ?? rest.visibility ?? null },
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true, note: result.note })
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای حذف یادداشت باید وارد شوید.' }, { status: 401 })
  }

  const businessId =
    req.nextUrl.searchParams.get('businessId')?.trim() ||
    (await req.json().catch(() => null))?.businessId

  if (!businessId || typeof businessId !== 'string') {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }

  const result = await deleteClientNote({
    businessId,
    userId: session.id,
    noteId: params.id,
  })
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  await recordBusinessAuditLog({
    businessId,
    actorUserId: session.id,
    actorName: session.name ?? null,
    actorPhone: session.phoneNumber,
    action: 'NOTE_DELETED',
    entityType: 'CLIENT_NOTE',
    entityId: params.id,
    summaryFa: 'حذف یادداشت پروندهٔ مشتری',
    ipAddress: extractRequestIp(req),
  })

  return NextResponse.json({ success: true })
}
