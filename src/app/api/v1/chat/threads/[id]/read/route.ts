// src/app/api/v1/chat/threads/[id]/read/route.ts
// POST /api/v1/chat/threads/:id/read  { as? }
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { markThreadRead } from '@/lib/chat/repository'
import type { ChatViewerRole } from '@/lib/chat/types'

export const dynamic = 'force-dynamic'

const readSchema = z.object({
  as: z.enum(['staff', 'customer']).optional(),
})

function parseViewer(value: string | undefined): ChatViewerRole | undefined {
  if (value === 'staff') return 'STAFF'
  if (value === 'customer') return 'CUSTOMER'
  return undefined
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => ({}))
  const parsed = readSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 })
  }

  const result = await markThreadRead({
    threadId: params.id,
    userId: session.id,
    as: parseViewer(parsed.data.as),
  })
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ success: true })
}
