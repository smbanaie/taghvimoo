// src/app/api/v1/bots/telegram/link/route.ts
// POST   /api/v1/bots/telegram/link -> Issues a one-time linking code for the authenticated user (C1).
// DELETE /api/v1/bots/telegram/link -> Unlinks the authenticated user's own Telegram chat ID.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { updateUserInMemory } from '@/lib/auth/user-store'
import { issueTelegramLinkCode } from '@/lib/bots/telegram'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای اتصال تلگرام باید وارد شوید.' }, { status: 401 })
  }

  const { linkCode, expiresAt } = await issueTelegramLinkCode(session.id)
  return NextResponse.json(
    {
      success: true,
      linkCode,
      expiresAt: expiresAt.toISOString(),
      instructionFa: `دستور /link ${linkCode} را در ربات تلگرام ارسال کنید.`,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function DELETE(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای قطع اتصال تلگرام باید وارد شوید.' }, { status: 401 })
  }

  if (await isDatabaseReady()) {
    await prisma.user.update({
      where: { id: session.id },
      data: { telegramChatId: null },
    })
  } else {
    updateUserInMemory(session.id, { telegramChatId: null })
  }

  return NextResponse.json({ success: true })
}
