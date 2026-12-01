// src/app/api/v1/payments/verify/route.ts
// Idempotent gateway verification callback supporting both GET redirect and POST JSON.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { verifyPaymentByAuthority } from '@/lib/finance/repository'

const verifySchema = z.object({
  authority: z.string().trim().min(1),
  status: z.string().trim().optional(),
})

export async function GET(req: NextRequest) {
  const authority =
    req.nextUrl.searchParams.get('Authority')?.trim() ||
    req.nextUrl.searchParams.get('authority')?.trim() ||
    ''
  const status =
    req.nextUrl.searchParams.get('Status')?.trim() ||
    req.nextUrl.searchParams.get('status')?.trim() ||
    'OK'

  if (!authority) {
    return NextResponse.json({ error: 'شناسه تراکنش ارسال نشده است.' }, { status: 400 })
  }

  const res = await verifyPaymentByAuthority({ authority, status })
  if (req.nextUrl.searchParams.get('format') === 'json') {
    return NextResponse.json(res, { status: res.httpStatus || (res.verified ? 200 : 400) })
  }

  return NextResponse.redirect(
    new URL(`/pay/${encodeURIComponent(authority)}?verified=${res.verified ? '1' : '0'}`, req.url),
  )
}

export async function POST(req: NextRequest) {
  const raw = await req.json().catch(() => null)
  const parsed = verifySchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'پارامترهای تایید پرداخت معتبر نیستند.' }, { status: 400 })
  }

  const res = await verifyPaymentByAuthority({
    authority: parsed.data.authority,
    status: parsed.data.status,
  })

  if (!res.verified) {
    return NextResponse.json(
      { verified: false, error: res.error || 'پرداخت تایید نشد.', transaction: res.transaction },
      { status: res.httpStatus || 400 },
    )
  }

  return NextResponse.json({
    verified: true,
    idempotentReplay: res.idempotentReplay,
    transaction: res.transaction,
    membership: res.membership ?? null,
  })
}
