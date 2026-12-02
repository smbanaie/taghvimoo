// src/app/api/v1/chat/threads/[id]/messages/route.ts
// POST /api/v1/chat/threads/:id/messages  { body, attachments?, as? }
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getThreadDetail, sendChatMessage } from '@/lib/chat/repository'
import type { ChatViewerRole } from '@/lib/chat/types'
import { extractRequestIp, recordBusinessAuditLog } from '@/lib/audit/repository'

export const dynamic = 'force-dynamic'

const sendSchema = z.object({
  body: z.string().trim().min(1, 'متن پیام الزامی است.').max(4000),
  attachments: z.array(z.string().trim().min(1).max(2000)).max(10).optional(),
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
    return NextResponse.json({ error: 'برای ارسال پیام باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = sendSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات پیام نامعتبر است.' },
      { status: 400 },
    )
  }

  const result = await sendChatMessage({
    threadId: params.id,
    userId: session.id,
    body: parsed.data.body,
    attachments: parsed.data.attachments,
    as: parseViewer(parsed.data.as),
  })
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  if (result.data.senderType === 'STAFF') {
    const detail = await getThreadDetail({
      threadId: params.id,
      userId: session.id,
      as: 'STAFF',
      markRead: false,
    })
    if ('data' in detail) {
      await recordBusinessAuditLog({
        businessId: detail.data.thread.businessId,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'CHAT_REPLY_SENT',
        entityType: 'CHAT_MESSAGE',
        entityId: result.data.id,
        summaryFa: `پاسخ به گفتگوی مشتری «${detail.data.thread.customerName}»`,
        metadata: { threadId: params.id },
        ipAddress: extractRequestIp(req),
      })
    }
  }

  return NextResponse.json({ message: result.data }, { status: 201 })
}
