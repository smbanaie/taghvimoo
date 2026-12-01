// src/app/api/v1/chat/threads/route.ts
// Phase P3-2 — Unified inbox.
// GET  ?businessId=...  -> staff inbox for a business (membership required)
// GET  (no businessId)  -> the signed-in customer's threads
// POST { businessId, bookingId?, body? } -> start (or reuse) a customer thread
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  listThreadsForBusiness,
  listThreadsForCustomer,
  startThreadForCustomer,
} from '@/lib/chat/repository'

export const dynamic = 'force-dynamic'

const startThreadSchema = z.object({
  businessId: z.string().trim().min(1),
  bookingId: z.string().trim().min(1).nullable().optional(),
  body: z.string().trim().max(4000).optional(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  const search = req.nextUrl.searchParams.get('search')?.trim() || undefined

  if (businessId) {
    const result = await listThreadsForBusiness({
      businessId,
      userId: session.id,
      search,
    })
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json({ threads: result.data })
  }

  const result = await listThreadsForCustomer({ userId: session.id })
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ threads: result.data })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای شروع گفتگو باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = startThreadSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات گفتگو نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await startThreadForCustomer({
    businessId: parsed.data.businessId,
    userId: session.id,
    bookingId: parsed.data.bookingId ?? null,
    body: parsed.data.body,
  })
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ thread: result.data.thread, messages: result.data.messages }, { status: 201 })
}
