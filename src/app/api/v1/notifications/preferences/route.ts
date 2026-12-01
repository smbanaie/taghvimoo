// src/app/api/v1/notifications/preferences/route.ts
// GET  -> full event × channel matrix for the signed-in user
// PUT  -> upsert the cells the user changed
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { listPreferenceMatrix, setPreferences } from '@/lib/notifications/preferences'
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENT_TYPES,
} from '@/lib/notifications/types'

export const dynamic = 'force-dynamic'

const preferenceSchema = z.object({
  preferences: z
    .array(
      z.object({
        eventType: z.enum(
          NOTIFICATION_EVENT_TYPES as [string, ...string[]],
        ),
        channel: z.enum(NOTIFICATION_CHANNELS as [string, ...string[]]),
        isEnabled: z.boolean(),
      }),
    )
    .min(1)
    .max(200),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  const cells = await listPreferenceMatrix(session.id)
  return NextResponse.json({ cells })
}

export async function PUT(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = preferenceSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'تنظیمات نامعتبر است.' },
      { status: 400 },
    )
  }

  const cells = await setPreferences(
    session.id,
    parsed.data.preferences.map((entry) => ({
      eventType: entry.eventType as (typeof NOTIFICATION_EVENT_TYPES)[number],
      channel: entry.channel as (typeof NOTIFICATION_CHANNELS)[number],
      isEnabled: entry.isEnabled,
    })),
  )
  return NextResponse.json({ cells })
}
