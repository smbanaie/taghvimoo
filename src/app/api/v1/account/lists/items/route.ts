// src/app/api/v1/account/lists/items/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  addBusinessToList,
  getUserListIdsForBusiness,
  removeBusinessFromList,
} from '@/lib/customer/lists'
import { recordActivityEvent } from '@/lib/analytics/tracking'

export const dynamic = 'force-dynamic'

const addItemSchema = z.object({
  businessId: z.string().trim().min(1, 'شناسه کسب‌وکار الزامی است.'),
  listId: z.string().trim().min(1).optional(),
  note: z.string().trim().max(240).optional().nullable(),
  categoryId: z.string().trim().max(60).optional().nullable(),
})

const removeItemSchema = z.object({
  businessId: z.string().trim().min(1),
  listId: z.string().trim().min(1).optional(),
})

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ listIds: [] }, { status: 200 })
  }
  const businessId = req.nextUrl.searchParams.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسه کسب‌وکار الزامی است.' }, { status: 400 })
  }
  const listIds = await getUserListIdsForBusiness(session.id, businessId)
  return NextResponse.json({ listIds }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای ذخیره در لیست ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const raw = await req.json().catch(() => null)
    const parsed = addItemSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات نامعتبر است.' },
        { status: 400 },
      )
    }

    const item = await addBusinessToList({
      userId: session.id,
      businessId: parsed.data.businessId,
      listId: parsed.data.listId,
      note: parsed.data.note,
      source: 'MANUAL',
    })
    if (!item) {
      return NextResponse.json({ error: 'لیست یا کسب‌وکار یافت نشد.' }, { status: 404 })
    }

    await recordActivityEvent({
      userId: session.id,
      eventType: 'LIST_ADD',
      businessId: parsed.data.businessId,
      categoryId: parsed.data.categoryId ?? null,
    }).catch(() => {})

    const listIds = await getUserListIdsForBusiness(session.id, parsed.data.businessId)
    return NextResponse.json({ item, listIds }, { status: 201 })
  } catch (err) {
    console.error('account/lists/items POST error:', err)
    return NextResponse.json({ error: 'خطا در افزودن به لیست.' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'لطفاً ابتدا وارد شوید.' }, { status: 401 })
  }
  try {
    const raw = await req.json().catch(() => null)
    const parsed = removeItemSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'اطلاعات نامعتبر است.' }, { status: 400 })
    }
    const removed = await removeBusinessFromList({
      userId: session.id,
      businessId: parsed.data.businessId,
      listId: parsed.data.listId,
    })
    if (removed) {
      await recordActivityEvent({
        userId: session.id,
        eventType: 'LIST_REMOVE',
        businessId: parsed.data.businessId,
      }).catch(() => {})
    }
    const listIds = await getUserListIdsForBusiness(session.id, parsed.data.businessId)
    return NextResponse.json({ removed, listIds })
  } catch (err) {
    console.error('account/lists/items DELETE error:', err)
    return NextResponse.json({ error: 'خطا در حذف از لیست.' }, { status: 500 })
  }
}
