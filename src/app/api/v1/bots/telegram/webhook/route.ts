// src/app/api/v1/bots/telegram/webhook/route.ts
// POST /api/v1/bots/telegram/webhook -> Telegram Bot API webhook endpoint (P4-1)
import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  dispatchTelegramReplyIfConfigured,
  handleTelegramUpdate,
  type TelegramUpdate,
} from '@/lib/bots/telegram'
import { extractRequestIp } from '@/lib/events/dispatcher'

export const dynamic = 'force-dynamic'

function verifyTelegramSecret(req: NextRequest): boolean {
  const configured = process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!configured) {
    return process.env.NODE_ENV !== 'production'
  }
  const provided = req.headers.get('x-telegram-bot-api-secret-token') || ''
  const expectedBuf = Buffer.from(configured)
  const providedBuf = Buffer.from(provided)
  if (expectedBuf.length !== providedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

export async function POST(req: NextRequest) {
  if (!verifyTelegramSecret(req)) {
    return NextResponse.json({ error: 'توکن وب‌هوک تلگرام نامعتبر است.' }, { status: 403 })
  }

  try {
    const update = (await req.json().catch(() => null)) as TelegramUpdate | null
    if (!update || typeof update !== 'object') {
      return NextResponse.json({ error: 'بدنهٔ پیام نامعتبر است.' }, { status: 400 })
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      `${req.nextUrl.protocol}//${req.nextUrl.host}`

    const ipAddress = extractRequestIp(req)
    const reply = await handleTelegramUpdate(update, origin, { ipAddress })
    await dispatchTelegramReplyIfConfigured(reply)

    return NextResponse.json({ ok: true, reply })
  } catch (err) {
    console.error('telegram webhook error:', err)
    return NextResponse.json({ error: 'خطا در پردازش پیام تلگرام.' }, { status: 500 })
  }
}
