// src/app/api/v1/admin/businesses/route.ts
// Super Admin console API: list all businesses, inspect metrics, moderate visibility & status,
// and configure per-business or bulk early-cohort platform fee policies.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import { dispatchDomainEvent, extractRequestIp } from '@/lib/events/dispatcher'
import { toPersianDigits } from '@/lib/jalali/adapter'
import {
  DEFAULT_PLATFORM_FEE_BPS,
  MAX_PLATFORM_FEE_BPS,
  isPlatformFeeDiscountActive,
  resolveEffectivePlatformFeeBps,
} from '@/lib/ledger/fee'
import { BUSINESS_CATEGORIES, PRESET_HEADER_THEMES } from '@/lib/tenants/presets'
import {
  bulkUpdateEarlyBusinessFeePolicy,
  getBusinessById,
  listAllBusinessesForSuperAdmin,
  moderateBusinessBySuperAdmin,
} from '@/lib/tenants/repository'

const durationPresetEnum = z.enum(['1_YEAR', '5_YEARS', 'UNLIMITED', 'CUSTOM', 'RESET_STANDARD'])

const moderateSchema = z.object({
  businessId: z.string().trim().min(1),
  isPublic: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  platformFeeRateBps: z.number().int().min(0).max(MAX_PLATFORM_FEE_BPS).optional(),
  platformFeePercent: z.number().min(0).max(10).optional(),
  durationPreset: durationPresetEnum.optional(),
  platformFeeExpiresAt: z.string().nullable().optional(),
  platformFeeNote: z.string().trim().max(240).nullable().optional(),
})

const bulkFeeSchema = z.object({
  limit: z.number().int().min(1).max(500).default(50),
  platformFeeRateBps: z.number().int().min(0).max(MAX_PLATFORM_FEE_BPS).optional(),
  platformFeePercent: z.number().min(0).max(10).optional(),
  durationPreset: durationPresetEnum.default('5_YEARS'),
  platformFeeExpiresAt: z.string().nullable().optional(),
  platformFeeNote: z.string().trim().max(240).nullable().optional(),
})

function addUtcYears(base: Date, years: number): Date {
  const d = new Date(base.getTime())
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d
}

function formatPctFa(bps: number): string {
  const pct = Number((bps / 100).toFixed(2))
  return toPersianDigits(String(pct))
}

function resolveFeePolicyInput(input: {
  platformFeeRateBps?: number
  platformFeePercent?: number
  durationPreset?: z.infer<typeof durationPresetEnum>
  platformFeeExpiresAt?: string | null
  platformFeeNote?: string | null
}): {
  ok: true
  platformFeeRateBps?: number
  platformFeeExpiresAt?: Date | null
  platformFeeNote?: string | null
  hasFeeChange: boolean
} | { ok: false; error: string } {
  const hasFeeChange =
    input.platformFeeRateBps !== undefined ||
    input.platformFeePercent !== undefined ||
    input.durationPreset !== undefined ||
    input.platformFeeExpiresAt !== undefined ||
    input.platformFeeNote !== undefined

  if (!hasFeeChange) {
    return { ok: true, hasFeeChange: false }
  }

  if (input.durationPreset === 'RESET_STANDARD') {
    return {
      ok: true,
      hasFeeChange: true,
      platformFeeRateBps: DEFAULT_PLATFORM_FEE_BPS,
      platformFeeExpiresAt: null,
      platformFeeNote: input.platformFeeNote ?? null,
    }
  }

  let rateBps: number | undefined = input.platformFeeRateBps
  if (rateBps === undefined && input.platformFeePercent !== undefined) {
    rateBps = Math.min(MAX_PLATFORM_FEE_BPS, Math.max(0, Math.round(input.platformFeePercent * 100)))
  }

  const now = new Date()
  let expiresAt: Date | null | undefined = undefined

  if (input.durationPreset === '1_YEAR') {
    expiresAt = addUtcYears(now, 1)
  } else if (input.durationPreset === '5_YEARS') {
    expiresAt = addUtcYears(now, 5)
  } else if (input.durationPreset === 'UNLIMITED') {
    expiresAt = null
  } else if (input.platformFeeExpiresAt !== undefined) {
    if (input.platformFeeExpiresAt === null || input.platformFeeExpiresAt.trim() === '') {
      expiresAt = null
    } else {
      const parsedDate = new Date(input.platformFeeExpiresAt)
      if (Number.isNaN(parsedDate.getTime())) {
        return { ok: false, error: 'تاریخ انقضای کارمزد نامعتبر است.' }
      }
      expiresAt = parsedDate
    }
  }

  return {
    ok: true,
    hasFeeChange: true,
    ...(rateBps !== undefined ? { platformFeeRateBps: rateBps } : {}),
    ...(expiresAt !== undefined ? { platformFeeExpiresAt: expiresAt } : {}),
    ...(input.platformFeeNote !== undefined
      ? { platformFeeNote: input.platformFeeNote?.trim() || null }
      : {}),
  }
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json(
      { error: 'این بخش فقط برای مدیر ارشد پلتفرم در دسترس است.' },
      { status: 403 },
    )
  }

  const rawBusinesses = await listAllBusinessesForSuperAdmin()
  const businesses = rawBusinesses.map((b) => ({
    ...b,
    effectiveFeeBps: resolveEffectivePlatformFeeBps(b),
    isFeeWaiverActive: isPlatformFeeDiscountActive(b),
  }))

  const stats = {
    totalBusinesses: businesses.length,
    activeBusinesses: businesses.filter((b) => b.status === 'ACTIVE').length,
    publicBusinesses: businesses.filter((b) => b.isPublic && b.status === 'ACTIVE').length,
    suspendedBusinesses: businesses.filter((b) => b.status === 'SUSPENDED').length,
    feeDiscountedBusinesses: businesses.filter((b) => b.isFeeWaiverActive).length,
    totalBranches: businesses.reduce((sum, b) => sum + b.branchCount, 0),
    totalStaff: businesses.reduce((sum, b) => sum + b.staffCount, 0),
  }

  return NextResponse.json({
    businesses,
    stats,
    categories: BUSINESS_CATEGORIES,
    presets: PRESET_HEADER_THEMES,
  })
}

export async function PATCH(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = moderateSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات نامعتبر است.' },
      { status: 400 },
    )
  }

  const feeResolved = resolveFeePolicyInput(parsed.data)
  if (!feeResolved.ok) {
    return NextResponse.json({ error: feeResolved.error }, { status: 400 })
  }

  const previous = await getBusinessById(parsed.data.businessId)
  if (!previous) {
    return NextResponse.json({ error: 'کسب‌وکار یافت نشد.' }, { status: 404 })
  }

  const previousEffectiveFeeBps = resolveEffectivePlatformFeeBps(previous)

  const updated = await moderateBusinessBySuperAdmin(parsed.data.businessId, {
    ...(parsed.data.isPublic !== undefined ? { isPublic: parsed.data.isPublic } : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(feeResolved.platformFeeRateBps !== undefined
      ? { platformFeeRateBps: feeResolved.platformFeeRateBps }
      : {}),
    ...(feeResolved.platformFeeExpiresAt !== undefined
      ? { platformFeeExpiresAt: feeResolved.platformFeeExpiresAt }
      : {}),
    ...(feeResolved.platformFeeNote !== undefined
      ? { platformFeeNote: feeResolved.platformFeeNote }
      : {}),
  })

  if (!updated) {
    return NextResponse.json({ error: 'کسب‌وکار یافت نشد.' }, { status: 404 })
  }

  const adminName = session.name ?? 'مدیر ارشد پلتفرم'

  if (feeResolved.hasFeeChange) {
    const previousFeePercent = Number((previousEffectiveFeeBps / 100).toFixed(2))
    const newFeePercent = Number((updated.platformFeeRateBps / 100).toFixed(2))
    const feeChangePercent = Number((newFeePercent - previousFeePercent).toFixed(2))
    const prevPctLabel = formatPctFa(previousEffectiveFeeBps)
    const nextPctLabel = formatPctFa(updated.platformFeeRateBps)

    await dispatchDomainEvent({
      businessId: updated.id,
      actorUserId: session.id,
      actorName: adminName,
      actorPhone: session.phoneNumber,
      actorRole: 'SUPER_ADMIN',
      action: 'PLATFORM_FEE_POLICY_UPDATED',
      entityType: 'BUSINESS',
      entityId: updated.id,
      summaryFa: `تغییر کارمزد پلتفرم از ${prevPctLabel}٪ به ${nextPctLabel}٪ توسط ${adminName} برای کسب‌وکار «${updated.name}»${
        updated.platformFeeNote ? ` (${updated.platformFeeNote})` : ''
      }`,
      metadata: {
        businessId: updated.id,
        businessName: updated.name,
        previousFeeBps: previousEffectiveFeeBps,
        newFeeBps: updated.platformFeeRateBps,
        previousFeePercent,
        newFeePercent,
        feeChangePercent,
        platformFeeRateBps: updated.platformFeeRateBps,
        platformFeeExpiresAt: updated.platformFeeExpiresAt
          ? updated.platformFeeExpiresAt.toISOString()
          : null,
        platformFeeNote: updated.platformFeeNote ?? null,
        adminUserId: session.id,
        adminName,
        adminPhone: session.phoneNumber,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  if (
    (parsed.data.isPublic !== undefined && parsed.data.isPublic !== previous.isPublic) ||
    (parsed.data.status !== undefined && parsed.data.status !== previous.status)
  ) {
    const statusLabel = updated.status === 'ACTIVE' ? 'فعال' : 'تعلیق'
    const visibilityLabel = updated.isPublic ? 'عمومی' : 'خصوصی'
    await dispatchDomainEvent({
      businessId: updated.id,
      actorUserId: session.id,
      actorName: adminName,
      actorPhone: session.phoneNumber,
      actorRole: 'SUPER_ADMIN',
      action: 'BUSINESS_MODERATED',
      entityType: 'BUSINESS',
      entityId: updated.id,
      summaryFa: `تغییر وضعیت مدیریتی «${updated.name}» (${statusLabel} · ${visibilityLabel}) توسط ${adminName}`,
      metadata: {
        businessId: updated.id,
        previousStatus: previous.status,
        newStatus: updated.status,
        previousIsPublic: previous.isPublic,
        newIsPublic: updated.isPublic,
        adminUserId: session.id,
        adminName,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({
    success: true,
    business: {
      ...updated,
      effectiveFeeBps: resolveEffectivePlatformFeeBps(updated),
      isFeeWaiverActive: isPlatformFeeDiscountActive(updated),
    },
  })
}

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json({ error: 'دسترسی غیرمجاز.' }, { status: 403 })
  }

  const raw = await req.json().catch(() => null)
  const parsed = bulkFeeSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'اطلاعات طرح تشویقی نامعتبر است.' },
      { status: 400 },
    )
  }

  const feeResolved = resolveFeePolicyInput({
    platformFeeRateBps: parsed.data.platformFeeRateBps,
    platformFeePercent: parsed.data.platformFeePercent,
    durationPreset: parsed.data.durationPreset,
    platformFeeExpiresAt: parsed.data.platformFeeExpiresAt,
    platformFeeNote: parsed.data.platformFeeNote,
  })
  if (!feeResolved.ok) {
    return NextResponse.json({ error: feeResolved.error }, { status: 400 })
  }

  const targetBps = feeResolved.platformFeeRateBps ?? 0
  const targetExpiresAt =
    feeResolved.platformFeeExpiresAt !== undefined ? feeResolved.platformFeeExpiresAt : null
  const defaultNote =
    parsed.data.durationPreset === 'RESET_STANDARD'
      ? null
      : `طرح تشویقی ${toPersianDigits(String(parsed.data.limit))} کسب‌وکار اول`
  const note = feeResolved.platformFeeNote ?? defaultNote

  const beforeMap = new Map(
    (await listAllBusinessesForSuperAdmin()).map((b) => [b.id, b]),
  )

  const result = await bulkUpdateEarlyBusinessFeePolicy({
    limit: parsed.data.limit,
    platformFeeRateBps: targetBps,
    platformFeeExpiresAt: targetExpiresAt,
    platformFeeNote: note,
  })

  const adminName = session.name ?? 'مدیر ارشد پلتفرم'
  const newFeePercent = Number((targetBps / 100).toFixed(2))
  const nextPctLabel = formatPctFa(targetBps)

  for (const bizId of result.businessIds) {
    const prevBiz = beforeMap.get(bizId)
    const prevBps = prevBiz ? resolveEffectivePlatformFeeBps(prevBiz) : DEFAULT_PLATFORM_FEE_BPS
    const previousFeePercent = Number((prevBps / 100).toFixed(2))
    const feeChangePercent = Number((newFeePercent - previousFeePercent).toFixed(2))
    const prevPctLabel = formatPctFa(prevBps)
    const bizName = prevBiz?.name || bizId

    await dispatchDomainEvent({
      businessId: bizId,
      actorUserId: session.id,
      actorName: adminName,
      actorPhone: session.phoneNumber,
      actorRole: 'SUPER_ADMIN',
      action: 'PLATFORM_FEE_POLICY_UPDATED',
      entityType: 'BUSINESS',
      entityId: bizId,
      summaryFa: `اعمال گروهی تغییر کارمزد پلتفرم از ${prevPctLabel}٪ به ${nextPctLabel}٪ توسط ${adminName} برای «${bizName}» (${note || 'تنظیم مدیر سیستم'})`,
      metadata: {
        businessId: bizId,
        businessName: bizName,
        previousFeeBps: prevBps,
        newFeeBps: targetBps,
        previousFeePercent,
        newFeePercent,
        feeChangePercent,
        platformFeeRateBps: targetBps,
        platformFeeExpiresAt: targetExpiresAt ? targetExpiresAt.toISOString() : null,
        platformFeeNote: note ?? null,
        campaignLimit: parsed.data.limit,
        adminUserId: session.id,
        adminName,
        adminPhone: session.phoneNumber,
      },
      ipAddress: extractRequestIp(req),
    })
  }

  return NextResponse.json({
    success: true,
    updatedCount: result.updatedCount,
    businessIds: result.businessIds,
    platformFeeRateBps: targetBps,
    platformFeeExpiresAt: targetExpiresAt ? targetExpiresAt.toISOString() : null,
    platformFeeNote: note,
  })
}
