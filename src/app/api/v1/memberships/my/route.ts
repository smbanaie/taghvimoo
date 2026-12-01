// src/app/api/v1/memberships/my/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  activateMembershipFromPurchase,
  initiateOnlinePayment,
  listCustomerMemberships,
  listMembershipPlansForBusiness,
  recordCashFeeForMembership,
} from '@/lib/finance/repository'
import { prisma } from '@/lib/prisma'
import { normalizeDigits } from '@/lib/jalali/adapter'

const purchaseSchema = z.object({
  businessId: z.string().trim().min(1),
  planId: z.string().trim().min(1),
  paymentMethod: z.enum(['ONLINE', 'CASH']).default('ONLINE'),
  gateway: z.enum(['ZARINPAL', 'IDPAY']).optional(),
  customerPhone: z.string().trim().min(8).max(20).optional(),
})

function normalizePhone(phone: string): string {
  return normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '')
}

async function resolveCustomerUserId(
  sessionId: string | null,
  rawPhone?: string,
): Promise<{ userId: string | null; cleanPhone: string }> {
  const cleanPhone = rawPhone ? normalizePhone(rawPhone) : ''
  if (sessionId) return { userId: sessionId, cleanPhone }
  if (!cleanPhone || !(await isDatabaseReady())) {
    return { userId: null, cleanPhone }
  }
  const existing = await prisma.user.findUnique({ where: { phoneNumber: cleanPhone } })
  if (existing) return { userId: existing.id, cleanPhone }
  const created = await prisma.user.create({
    data: {
      phoneNumber: cleanPhone,
      phoneVerified: false,
      locale: 'fa',
      timezone: 'Asia/Tehran',
    },
  })
  return { userId: created.id, cleanPhone }
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  const businessId = req.nextUrl.searchParams.get('businessId')?.trim() || null
  const phone = req.nextUrl.searchParams.get('phone')?.trim() || null

  if (!session && (!phone || !businessId)) {
    return NextResponse.json({ memberships: [] })
  }

  const memberships = await listCustomerMemberships({
    customerId: session?.id ?? null,
    customerPhone: phone || session?.phoneNumber || null,
    businessId,
  })
  return NextResponse.json({ memberships })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  const raw = await req.json().catch(() => null)
  const parsed = purchaseSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'اطلاعات خرید اشتراک نامعتبر است.' }, { status: 400 })
  }

  const plans = await listMembershipPlansForBusiness(parsed.data.businessId, true)
  const plan = plans.find((p) => p.id === parsed.data.planId)
  if (!plan) {
    return NextResponse.json({ error: 'پلن اشتراک مورد نظر یافت نشد یا غیرفعال است.' }, { status: 404 })
  }

  const phoneInput = parsed.data.customerPhone || session?.phoneNumber || ''
  if (!session && !phoneInput) {
    return NextResponse.json(
      { error: 'برای خرید اشتراک، ورود به حساب یا وارد کردن شماره همراه الزامی است.' },
      { status: 400 },
    )
  }

  const resolved = await resolveCustomerUserId(session?.id ?? null, phoneInput)

  if (parsed.data.paymentMethod === 'CASH' || plan.priceToman <= 0) {
    const membership = await activateMembershipFromPurchase({
      planId: plan.id,
      businessId: plan.businessId,
      customerId: resolved.userId,
      customerPhone: resolved.cleanPhone,
    })

    if (membership && plan.priceToman > 0) {
      await recordCashFeeForMembership({
        membershipId: membership.id,
        membershipPlanId: plan.id,
        businessId: plan.businessId,
        amountToman: plan.priceToman,
        customerId: resolved.userId,
        customerPhone: resolved.cleanPhone,
      })
    }

    return NextResponse.json(
      {
        success: true,
        paymentRequired: false,
        membership,
      },
      { status: 201 },
    )
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    `${req.nextUrl.protocol}//${req.nextUrl.host}`

  const initiated = await initiateOnlinePayment({
    membershipPlanId: plan.id,
    businessId: plan.businessId,
    customerId: resolved.userId,
    customerPhone: resolved.cleanPhone,
    gateway: parsed.data.gateway,
    amountToman: plan.priceToman,
    description: `خرید اشتراک ${plan.nameFa}`,
    callbackUrl: `${origin}/api/v1/payments/verify`,
  })

  return NextResponse.json(
    {
      success: true,
      paymentRequired: true,
      paymentUrl: initiated.paymentUrl,
      authority: initiated.transaction.authority,
      mode: initiated.mode,
    },
    { status: 201 },
  )
}
