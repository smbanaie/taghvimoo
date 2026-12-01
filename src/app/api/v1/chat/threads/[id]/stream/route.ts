// src/app/api/v1/chat/threads/[id]/stream/route.ts
// Server-Sent Events stream for a chat thread. The client subscribes with
// EventSource; every new message/unread-count change is pushed within ~3s.
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getThreadDetail } from '@/lib/chat/repository'
import type { ChatViewerRole } from '@/lib/chat/types'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const POLL_INTERVAL_MS = 3000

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

  const as = parseViewer(req.nextUrl.searchParams.get('as'))
  const initial = await getThreadDetail({
    threadId: params.id,
    userId: session.id,
    as,
    markRead: false,
  })
  if ('error' in initial) {
    return NextResponse.json({ error: initial.error }, { status: initial.status })
  }

  const encoder = new TextEncoder()
  let cursor = initial.data.messages.at(-1)?.createdAt ?? new Date(0)

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      const send = (payload: unknown) => {
        if (closed) return
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }

      send({ type: 'ready', threadId: params.id })

      const tick = async () => {
        if (closed) return
        try {
          const detail = await getThreadDetail({
            threadId: params.id,
            userId: session.id,
            as,
            markRead: false,
          })
          if ('error' in detail) return
          const fresh = detail.data.messages.filter((m) => m.createdAt > cursor)
          if (fresh.length > 0) {
            cursor = fresh[fresh.length - 1].createdAt
            send({ type: 'messages', messages: fresh })
          }
          send({
            type: 'state',
            unreadCount: detail.data.thread.unreadCount,
            lastMessageAt: detail.data.thread.lastMessageAt,
          })
        } catch {
          // Keep the stream open; the next tick retries.
        }
      }

      const interval = setInterval(tick, POLL_INTERVAL_MS)
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(': ping\n\n'))
      }, 15000)

      const close = () => {
        if (closed) return
        closed = true
        clearInterval(interval)
        clearInterval(heartbeat)
        try {
          controller.close()
        } catch {
          // already closed
        }
      }
      req.signal.addEventListener('abort', close)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
