// src/app/api/v1/account/lists/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  deleteCustomBusinessList,
  updateCustomBusinessList,
} from '@/lib/customer/lists'

export const dynamic = 'force-dynamic'

const updateListSchema = z.object({
  name: z.string().trim().min(1, 'نام لیست الزامی است.').max(48).optional(),
  description: z.string().trim().max(180).optional().nullable(),
  colorTag: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'کد رنگ نامعتبر است.')
    .optional()
    .nullable(),
})

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const raw = await req.json().catch(() => null)
    const parsed = updateListSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات نامعتبر است.' },
        { status: 400 },
      )
    }
    const updated = await updateCustomBusinessList({
      userId: session.id,
      listId: context.params.id,
      ...parsed.data,
    })
    if (!updated) {
      return NextResponse.json({ error: 'لیست یافت نشد.' }, { status: 404 })
    }
    return NextResponse.json({ list: updated })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'خطا در ویرایش لیست.'
    return NextResponse.json({ error: msg }, { status: msg.includes('از قبل') ? 409 : 400 })
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const res = await deleteCustomBusinessList({
      userId: session.id,
      listId: context.params.id,
    })
    if (!res.deleted) {
      const status = res.reason?.includes('پیش‌فرض') ? 400 : 404
      return NextResponse.json({ error: res.reason || 'حذف لیست انجام نشد.' }, { status })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('account/lists/[id] DELETE error:', err)
    return NextResponse.json({ error: 'خطا در حذف لیست.' }, { status: 500 })
  }
}
