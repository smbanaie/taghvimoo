// src/app/api/v1/businesses/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest } from '@/lib/auth/session'
import {
  getBusinessById,
  listBranchesForBusiness,
  listStaffForBusiness,
  requireBusinessRole,
  updateBusinessForAdmin,
} from '@/lib/tenants/repository'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'

import { hashAccessPasscode } from '@/lib/tenants/passcode'

const updateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  slug: z.string().trim().min(3).max(45).optional(),
  categoryId: z.string().trim().min(1).optional(),
  description: z.string().trim().max(1000).optional(),
  headerType: z.enum(['CUSTOM', 'PRESET']).optional(),
  headerImageUrl: z.string().trim().max(500).nullable().optional(),
  presetThemeId: z.string().trim().max(60).optional(),
  isPublic: z.boolean().optional(),
  requiresApprovalDefault: z.boolean().optional(),
  allowCashPayment: z.boolean().optional(),
  allowOnlinePayment: z.boolean().optional(),
  accessPasscode: z.string().trim().max(40).nullable().optional(),
})

function sanitizeBusinessForAdmin<T extends { accessPasscodeHash?: string | null }>(biz: T) {
  const { accessPasscodeHash, ...rest } = biz
  return { ...rest, hasAccessPasscode: Boolean(accessPasscodeHash) }
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  const member = await requireBusinessRole(params.id, session.id)
  if (!member) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const [business, branches, staff] = await Promise.all([
    getBusinessById(params.id),
    listBranchesForBusiness(params.id),
    listStaffForBusiness(params.id),
  ])

  if (!business) {
    return NextResponse.json({ error: 'کسب‌وکار یافت نشد.' }, { status: 404 })
  }

  return NextResponse.json({
    business: sanitizeBusinessForAdmin(business),
    branches,
    staff,
    myRole: member.role,
  })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }

  try {
    const raw = await req.json()
    const parsed = updateBusinessSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات نامعتبر است.' },
        { status: 400 },
      )
    }

    const previousBusiness = await getBusinessById(params.id)
    const { accessPasscode, ...restPatch } = parsed.data
    const dbPatch: Parameters<typeof updateBusinessForAdmin>[2] = {
      ...restPatch,
      ...(accessPasscode !== undefined
        ? {
            accessPasscodeHash:
              accessPasscode && accessPasscode.length > 0
                ? hashAccessPasscode(accessPasscode)
                : null,
          }
        : {}),
    }

    const result = await updateBusinessForAdmin(params.id, session.id, dbPatch)
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 })
    }

    const updatedBiz = result.business
    const updatedKeys = Object.keys(parsed.data)
    const ipAddress = extractRequestIp(req)
    const bizName = updatedBiz?.name || previousBusiness?.name || params.id

    const hadHeaderImage = Boolean(previousBusiness?.headerImageUrl)
    const nextHeaderImage = updatedBiz?.headerImageUrl ?? null
    const headerAdded =
      Boolean(nextHeaderImage) &&
      (nextHeaderImage !== (previousBusiness?.headerImageUrl ?? null) ||
        (parsed.data.headerType === 'CUSTOM' && previousBusiness?.headerType !== 'CUSTOM'))
    const headerRemoved =
      hadHeaderImage &&
      (!nextHeaderImage ||
        parsed.data.headerImageUrl === null ||
        (parsed.data.headerType === 'PRESET' && previousBusiness?.headerType === 'CUSTOM'))

    if (headerAdded) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'HEADER_ADDED',
        entityType: 'MEDIA',
        entityId: params.id,
        summaryFa: `افزودن یا بروزرسانی تصویر هدر اختصاصی برای «${bizName}»`,
        metadata: {
          businessId: params.id,
          headerType: updatedBiz?.headerType ?? 'CUSTOM',
          headerImageUrl: nextHeaderImage,
        },
        ipAddress,
      })
    } else if (headerRemoved) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'HEADER_REMOVED',
        entityType: 'MEDIA',
        entityId: params.id,
        summaryFa: `حذف تصویر هدر اختصاصی کسب‌وکار «${bizName}»`,
        metadata: {
          businessId: params.id,
          previousHeaderImageUrl: previousBusiness?.headerImageUrl ?? null,
          headerType: updatedBiz?.headerType ?? 'PRESET',
        },
        ipAddress,
      })
    }

    const nonHeaderKeys = updatedKeys.filter(
      (k) => k !== 'headerType' && k !== 'headerImageUrl',
    )
    if (nonHeaderKeys.length > 0 || (!headerAdded && !headerRemoved)) {
      await dispatchDomainEvent({
        businessId: params.id,
        actorUserId: session.id,
        actorName: session.name ?? null,
        actorPhone: session.phoneNumber,
        action: 'BUSINESS_UPDATED',
        entityType: 'BUSINESS',
        entityId: params.id,
        summaryFa: `ویرایش تنظیمات کسب‌وکار «${bizName}»`,
        metadata: {
          businessId: params.id,
          updatedFields: updatedKeys,
        },
        ipAddress,
      })
    }

    return NextResponse.json({
      success: true,
      business: result.business ? sanitizeBusinessForAdmin(result.business) : undefined,
    })
  } catch (err) {
    console.error('update-business error:', err)
    return NextResponse.json({ error: 'خطا در بروزرسانی کسب‌وکار.' }, { status: 500 })
  }
}
