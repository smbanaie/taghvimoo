// src/app/api/v1/payments/initiate/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  getPaymentTransactionByAuthority,
  initiateOnlinePayment,
} from '@/lib/finance/repository'

const schema = z.object({
  businessId: z.string().trim().min(1),
  bookingId: z.string().trim().optional(),
  membershipPlanId: z.string().trim().optional(),
  amountToman: z.number().int().min(100),
  gateway: z.enum(['ZARINPAL', 'IDPAY']).optional(),
  description: z.string().trim().max(240).optional(),
  customerPhone: z.string().trim().max(20).optional(),
})

export async function GET(req: NextRequest) {
  const authority = req.nextUrl.searchParams.get('authority')?.trim()
  if (!authority) {
    return NextResponse.json({ error: 'شناسه تراکنش الزامی است.' }, { status: 400 })
  }
  const found = await getPaymentTransactionByAuthority(authority)
  if (!found) {
    return NextResponse.json({ error: 'تراکنش یافت نشد.' }, { status: 404 })
  }
  return NextResponse.json(found)
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  const raw = await req.json().catch(() => null)
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات شروع پرداخت معتبر نیست.' }, { status: 400 })
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    `${req.nextUrl.protocol}//${req.nextUrl.host}`

  const res = await initiateOnlinePayment({
    businessId: parsed.data.businessId,
    bookingId: parsed.data.bookingId ?? null,
    membershipPlanId: parsed.data.membershipPlanId ?? null,
    customerId: session?.id ?? null,
    customerPhone: parsed.data.customerPhone ?? session?.phoneNumber ?? null,
    gateway: parsed.data.gateway,
    amountToman: parsed.data.amountToman,
    description: parsed.data.description || 'پرداخت آنلاین نوبت در time-table.ir',
    callbackUrl: `${origin}/api/v1/payments/verify`,
  })

  return NextResponse.json(
    {
      success: true,
      transaction: res.transaction,
      paymentUrl: res.paymentUrl,
      mode: res.mode,
    },
    { status: 201 },
  )
}
