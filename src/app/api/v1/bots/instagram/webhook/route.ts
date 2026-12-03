// src/app/api/v1/bots/instagram/webhook/route.ts
// GET  /api/v1/bots/instagram/webhook -> Meta Webhook verification handshake
// POST /api/v1/bots/instagram/webhook -> Instagram DM conversational booking receiver (P4-2)
import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  handleInstagramWebhook,
  type InstagramWebhookPayload,
} from '@/lib/bots/instagram'

export const dynamic = 'force-dynamic'

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.INSTAGRAM_APP_SECRET?.trim()
  if (!secret) {
    return process.env.NODE_ENV !== 'production'
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false
  }
  const provided = signatureHeader.slice(7).trim()
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(provided, 'hex')
  const b = Buffer.from(expected, 'hex')
  if (a.length !== b.length || a.length === 0) return false
  return crypto.timingSafeEqual(a, b)
}

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode')
  const token = req.nextUrl.searchParams.get('hub.verify_token') || ''
  const challenge = req.nextUrl.searchParams.get('hub.challenge') || ''

  const expectedToken =
    process.env.INSTAGRAM_VERIFY_TOKEN?.trim() ||
    (process.env.NODE_ENV !== 'production' ? 'tt-instagram-verify-dev' : '')

  if (mode === 'subscribe' && expectedToken && token === expectedToken) {
    return new NextResponse(challenge, { status: 200 })
  }

  return NextResponse.json({ error: 'توکن تایید وب‌هوک اینستاگرام نامعتبر است.' }, { status: 403 })
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const sig = req.headers.get('x-hub-signature-256')

  if (!verifyMetaSignature(rawBody, sig)) {
    return NextResponse.json({ error: 'امضای دیجیتال متا معتبر نیست.' }, { status: 403 })
  }

  try {
    const payload = JSON.parse(rawBody) as InstagramWebhookPayload
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      `${req.nextUrl.protocol}//${req.nextUrl.host}`

    const replies = await handleInstagramWebhook(payload, origin)
    return NextResponse.json({ ok: true, replies })
  } catch (err) {
    console.error('instagram webhook error:', err)
    return NextResponse.json(
      { error: 'خطا در پردازش پیام دایرکت اینستاگرام.' },
      { status: 500 },
    )
  }
}
