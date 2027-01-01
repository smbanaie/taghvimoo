// src/app/api/v1/payments/initiate/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getBookingByIdAnyHost } from '@/lib/bookings/store'
import { getFinanceMemState } from '@/lib/finance/store'
import {
  getPaymentTransactionByAuthority,
  initiateOnlinePayment,
} from '@/lib/finance/repository'
import { normalizeIranianPhone } from '@/lib/phone'

const schema = z.object({
  businessId: z.string().trim().min(1),
  bookingId: z.string().trim().min(1).optional(),
  membershipPlanId: z.string().trim().min(1).optional(),
  gateway: z.enum(['ZARINPAL', 'IDPAY']).optional(),
  description: z.string().trim().max(240).optional(),
  customerPhone: z.string().trim().max(20).optional(),
})

function computeChargeableBookingAmount(netAmountToman: number, depositPercent?: number | null): number {
  const net = Math.max(0, Math.round(netAmountToman))
  if (net <= 0) return 0
  const dep = typeof depositPercent === 'number' && Number.isFinite(depositPercent) ? depositPercent : 0
  if (dep > 0 && dep < 100) {
    return Math.min(net, Math.max(100, Math.round((net * dep) / 100)))
  }
  return net
}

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

  const { businessId, bookingId, membershipPlanId, gateway, description, customerPhone } =
    parsed.data

  if ((!bookingId && !membershipPlanId) || (bookingId && membershipPlanId)) {
    return NextResponse.json(
      { error: 'باید دقیقاً یکی از شناسهٔ نوبت یا پلن عضویت ارسال شود.' },
      { status: 400 },
    )
  }

  const dbReady = await isDatabaseReady()
  let authoritativeAmountToman = 0
  let resolvedPhone: string | null = customerPhone ?? session?.phoneNumber ?? null
  let resolvedDescription = description || 'پرداخت آنلاین در time-table.ir'

  if (bookingId) {
    if (dbReady) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { eventType: { select: { titleFa: true, title: true, depositPercent: true } } },
      })
      if (!booking || booking.businessId !== businessId) {
        return NextResponse.json({ error: 'نوبت مورد نظر یافت نشد.' }, { status: 404 })
      }
      if (booking.status === 'cancelled' || booking.status === 'rejected') {
        return NextResponse.json({ error: 'امکان پرداخت نوبت لغو یا ردشده وجود ندارد.' }, { status: 400 })
      }
      if (booking.paymentStatus === 'PAID' || booking.paymentStatus === 'SETTLED_CASH') {
        return NextResponse.json({ error: 'این نوبت قبلاً پرداخت شده است.' }, { status: 409 })
      }
      const phoneInput = customerPhone || session?.phoneNumber || ''
      const phoneMatches =
        Boolean(phoneInput) &&
        normalizeIranianPhone(phoneInput) === normalizeIranianPhone(booking.attendeePhone)
      const ownerMatches = Boolean(
        session && (booking.customerId === session.id || booking.userId === session.id),
      )
      if (!ownerMatches && !phoneMatches) {
        return NextResponse.json({ error: 'دسترسی به پرداخت این نوبت مجاز نیست.' }, { status: 403 })
      }
      authoritativeAmountToman = computeChargeableBookingAmount(
        booking.netAmountToman,
        booking.eventType?.depositPercent,
      )
      resolvedPhone = booking.attendeePhone
      resolvedDescription =
        description || `رزرو ${booking.eventType?.titleFa || booking.eventType?.title || 'نوبت'}`
    } else {
      const booking = getBookingByIdAnyHost(bookingId)
      if (!booking || booking.businessId !== businessId) {
        return NextResponse.json({ error: 'نوبت مورد نظر یافت نشد.' }, { status: 404 })
      }
      if (booking.status === 'cancelled' || booking.status === 'rejected') {
        return NextResponse.json({ error: 'امکان پرداخت نوبت لغو یا ردشده وجود ندارد.' }, { status: 400 })
      }
      if (booking.paymentStatus === 'PAID' || booking.paymentStatus === 'SETTLED_CASH') {
        return NextResponse.json({ error: 'این نوبت قبلاً پرداخت شده است.' }, { status: 409 })
      }
      const phoneInput = customerPhone || session?.phoneNumber || ''
      const phoneMatches =
        Boolean(phoneInput) &&
        normalizeIranianPhone(phoneInput) === normalizeIranianPhone(booking.attendeePhone)
      const ownerMatches = Boolean(
        session && (booking.customerId === session.id || booking.hostId === session.id),
      )
      if (!ownerMatches && !phoneMatches) {
        return NextResponse.json({ error: 'دسترسی به پرداخت این نوبت مجاز نیست.' }, { status: 403 })
      }
      authoritativeAmountToman = computeChargeableBookingAmount(booking.netAmountToman ?? 0, 0)
      resolvedPhone = booking.attendeePhone
      resolvedDescription = description || `رزرو ${booking.eventTitle}`
    }
  } else if (membershipPlanId) {
    if (!session) {
      return NextResponse.json(
        { error: 'برای خرید اشتراک باشگاه باید وارد حساب کاربری شوید.' },
        { status: 401 },
      )
    }
    if (dbReady) {
      const plan = await prisma.membershipPlan.findUnique({
        where: { id: membershipPlanId },
      })
      if (!plan || plan.businessId !== businessId || !plan.isActive) {
        return NextResponse.json({ error: 'پلن عضویت فعال یافت نشد.' }, { status: 404 })
      }
      authoritativeAmountToman = Math.max(0, Math.round(plan.priceToman))
      resolvedDescription = description || `خرید اشتراک «${plan.nameFa}»`
    } else {
      const plan = getFinanceMemState().membershipPlans.get(membershipPlanId)
      if (!plan || plan.businessId !== businessId || !plan.isActive) {
        return NextResponse.json({ error: 'پلن عضویت فعال یافت نشد.' }, { status: 404 })
      }
      authoritativeAmountToman = Math.max(0, Math.round(plan.priceToman))
      resolvedDescription = description || `خرید اشتراک «${plan.nameFa}»`
    }
    resolvedPhone = session.phoneNumber
  }

  if (authoritativeAmountToman < 100) {
    return NextResponse.json(
      { error: 'مبلغ قابل پرداخت برای شروع تراکنش آنلاین معتبر نیست.' },
      { status: 400 },
    )
  }

  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    `${req.nextUrl.protocol}//${req.nextUrl.host}`

  const res = await initiateOnlinePayment({
    businessId,
    bookingId: bookingId ?? null,
    membershipPlanId: membershipPlanId ?? null,
    customerId: session?.id ?? null,
    customerPhone: resolvedPhone,
    gateway,
    amountToman: authoritativeAmountToman,
    description: resolvedDescription,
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
