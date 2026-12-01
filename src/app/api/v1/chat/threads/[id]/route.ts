// src/app/api/v1/chat/threads/[id]/route.ts
// GET /api/v1/chat/threads/:id?as=staff|customer&markRead=0
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getThreadDetail } from '@/lib/chat/repository'
import type { ChatViewerRole } from '@/lib/chat/types'

export const dynamic = 'force-dynamic'

function parseViewer(value: string | null): ChatViewerRole | undefined {
  if (value === 'staff') return 'STAFF'
  if (value === 'customer') return 'CUSTOMER'
  return undefined
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const result = await getThreadDetail({
    threadId: params.id,
    userId: session.id,
    as: parseViewer(req.nextUrl.searchParams.get('as')),
    markRead: req.nextUrl.searchParams.get('markRead') !== '0',
  })
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json(result.data)
}
