// src/app/api/v1/notes/route.ts
// Private consultant / business notes (Phase P3-1).
// Notes are business-dashboard only and are never serialized to customers.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { createClientNote, listNotesForBusiness } from '@/lib/notes/repository'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

const checklistItemSchema = z.object({
  id: z.string().trim().max(80).optional(),
  text: z.string().trim().min(1).max(200),
  done: z.boolean().optional(),
})

const createNoteSchema = z.object({
  businessId: z.string().trim().min(1),
  clientKey: z.string().trim().min(3),
  title: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(8000),
  visibility: z.enum(['AUTHOR_ONLY', 'BUSINESS_STAFF']).optional(),
  bookingId: z.string().trim().nullable().optional(),
  colorTag: z.string().trim().max(20).nullable().optional(),
  checklist: z.array(checklistItemSchema).max(50).optional(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }
  const clientKey = req.nextUrl.searchParams.get('clientKey')?.trim() || null
  const visibilityParam = req.nextUrl.searchParams.get('visibility')
  const visibility =
    visibilityParam === 'AUTHOR_ONLY' || visibilityParam === 'BUSINESS_STAFF'
      ? visibilityParam
      : null

  const result = await listNotesForBusiness({
    businessId,
    userId: session.id,
    clientKey,
    visibility,
  })
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }
  return NextResponse.json({ notes: result.notes ?? [] })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای ثبت یادداشت باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = createNoteSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات یادداشت نامعتبر است.' },
      { status: 400 },
    )
  }

  const d = parsed.data
  const result = await createClientNote({
    businessId: d.businessId,
    userId: session.id,
    clientKey: d.clientKey,
    title: d.title,
    content: d.content,
    visibility: d.visibility,
    bookingId: d.bookingId ?? null,
    colorTag: d.colorTag ?? null,
    checklist: (d.checklist ?? []).map((item) => ({
      id: item.id || crypto.randomUUID(),
      text: item.text,
      done: item.done === true,
    })),
  })

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }

  if (result.note) {
    await recordBusinessAuditLog({
      businessId: d.businessId,
      actorUserId: session.id,
      actorName: session.name ?? null,
      actorPhone: session.phoneNumber,
      action: 'NOTE_CREATED',
      entityType: 'CLIENT_NOTE',
      entityId: result.note.id,
      // Keep note text/title private for AUTHOR_ONLY notes
      summaryFa:
        result.note.visibility === 'AUTHOR_ONLY'
          ? 'ثبت یادداشت خصوصی پروندهٔ مشتری'
          : `ثبت یادداشت پروندهٔ مشتری «${d.title.slice(0, 40)}»`,
      metadata: { visibility: result.note.visibility },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({ success: true, note: result.note }, { status: 201 })
}
