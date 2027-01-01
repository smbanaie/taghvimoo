// src/app/api/v1/analytics/events/route.ts
// Lightweight rate-limited endpoint capturing user searches, clicks, views, and booking starts.
import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { recordActivityEvent } from '@/lib/analytics/tracking'
import { getClientIp, rateLimitAsync } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'

const VISITOR_COOKIE = 'vm_vid'

const trackSchema = z.object({
  eventType: z.enum(['SEARCH', 'BUSINESS_CLICK', 'BUSINESS_VIEW', 'BOOKING_INITIATED']),
  businessId: z.string().trim().max(100).optional().nullable(),
  query: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(60).optional().nullable(),
  categoryId: z.string().trim().max(60).optional().nullable(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req)
    const rl = await rateLimitAsync(`analytics:${ip}`, { windowMs: 60_000, max: 120 })
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
    }

    const raw = await req.json().catch(() => null)
    const parsed = trackSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid analytics payload' }, { status: 400 })
    }

    const session = getSessionFromRequest(req)
    const existingVid = req.cookies.get(VISITOR_COOKIE)?.value
    const visitorId = existingVid && existingVid.length <= 80 ? existingVid : randomUUID()

    await recordActivityEvent({
      userId: session?.id ?? null,
      visitorId,
      eventType: parsed.data.eventType,
      businessId: parsed.data.businessId,
      query: parsed.data.query,
      city: parsed.data.city,
      categoryId: parsed.data.categoryId,
      metadata: parsed.data.metadata ?? null,
    })

    const res = NextResponse.json({ ok: true })
    if (!existingVid) {
      res.cookies.set(VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 180,
      })
    }
    return res
  } catch (err) {
    console.error('analytics/events POST error:', err)
    return NextResponse.json({ error: 'Failed to record event' }, { status: 500 })
  }
}
