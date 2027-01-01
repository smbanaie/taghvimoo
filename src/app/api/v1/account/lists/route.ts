// src/app/api/v1/account/lists/route.ts
// Authenticated customer favorite business lists endpoint.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  createCustomBusinessList,
  listUserBusinessLists,
} from '@/lib/customer/lists'

export const dynamic = 'force-dynamic'

const createListSchema = z.object({
  name: z.string().trim().min(1, 'نام لیست الزامی است.').max(48, 'حداکثر ۴۸ نویسه مجاز است.'),
  description: z.string().trim().max(180).optional().nullable(),
  colorTag: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'کد رنگ نامعتبر است.')
    .optional()
    .nullable(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const lists = await listUserBusinessLists(session.id)
    return NextResponse.json({ lists }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('account/lists GET error:', err)
    return NextResponse.json({ error: 'خطا در دریافت لیست‌ها.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const raw = await req.json().catch(() => null)
    const parsed = createListSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات لیست نامعتبر است.' },
        { status: 400 },
      )
    }
    const list = await createCustomBusinessList({
      userId: session.id,
      name: parsed.data.name,
      description: parsed.data.description,
      colorTag: parsed.data.colorTag,
    })
    return NextResponse.json({ list }, { status: 201 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در ایجاد لیست جدید.'
    const status = msg.includes('از قبل وجود دارد') ? 409 : 400
    return NextResponse.json({ error: msg }, { status })
  }
}
