// src/app/api/v1/notifications/dispatch/route.ts
// Phase P3-3 — drain the transactional outbox.
//
// Callers: the cron worker (`scripts/outbox-worker.mjs`) with the shared
// `OUTBOX_WORKER_TOKEN`, or a SUPER_ADMIN session (support / tests).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { dispatchOutbox } from '@/lib/notifications/dispatcher'

export const dynamic = 'force-dynamic'

const dispatchSchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
})

function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.OUTBOX_WORKER_TOKEN
  const provided = req.headers.get('x-outbox-token')
  if (expected && provided && provided === expected) return true

  const session = getSessionFromRequest(req)
  return session?.platformRole === 'SUPER_ADMIN'
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'دسترسی به اجرای صف اطلاع‌رسانی مجاز نیست.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => ({}))
  const parsed = dispatchSchema.safeParse(raw ?? {})
  if (!parsed.success) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 })
  }

  const summary = await dispatchOutbox({ limit: parsed.data.limit })
  return NextResponse.json({ summary })
}
