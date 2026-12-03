// src/app/api/v1/bots/telegram/link/route.ts
// POST /api/v1/bots/telegram/link -> Links authenticated user account with Telegram chat ID.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { updateUserInMemory } from '@/lib/auth/user-store'

const linkSchema = z.object({
  telegramChatId: z.string().trim().min(2).max(64),
})

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای اتصال تلگرام باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = linkSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'شناسه چت تلگرام معتبر نیست.' }, { status: 400 })
  }

  if (await isDatabaseReady()) {
    await prisma.user.update({
      where: { id: session.id },
      data: { telegramChatId: parsed.data.telegramChatId },
    })
  } else {
    updateUserInMemory(session.id, { telegramChatId: parsed.data.telegramChatId })
  }

  return NextResponse.json({
    success: true,
    telegramChatId: parsed.data.telegramChatId,
  })
}
