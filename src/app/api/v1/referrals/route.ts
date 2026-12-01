// src/app/api/v1/referrals/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  applyReferralCode,
  getUserReferralSummary,
} from '@/lib/finance/repository'

const claimSchema = z.object({
  referralCode: z.string().trim().min(3, 'کد معرفی معتبر نیست.').max(24),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای مشاهده کد معرفی باید وارد شوید.' }, { status: 401 })
  }

  const summary = await getUserReferralSummary(session.id)
  return NextResponse.json(summary)
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای ثبت کد معرفی باید وارد شوید.' }, { status: 401 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = claimSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json({ error: 'کد معرفی معتبر نیست.' }, { status: 400 })
  }

  const res = await applyReferralCode({
    userId: session.id,
    referralCode: parsed.data.referralCode,
  })
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status || 400 })
  }

  const summary = await getUserReferralSummary(session.id)
  return NextResponse.json({ success: true, ...summary })
}
