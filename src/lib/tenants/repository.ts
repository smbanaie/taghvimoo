// src/lib/tenants/repository.ts
// Multi-tenant persistence layer supporting both Prisma PostgreSQL and globalThis in-memory fallback.
// Enforces server-side RBAC on every business/branch/staff/intake mutation and public visibility rules.

import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { seedAvailabilityInMemory } from '@/lib/availability/store'
import {
  listServicesForHost,
  listServicesForHostAndBusinesses,
} from '@/lib/event-types/repository'
import { registerSeededServiceInMemory } from '@/lib/event-types/store'
import { getCategoryById, isValidBusinessSlug, normalizeSlug, resolveHeaderVisual } from './presets'
import { normalizeIranianPhone } from '@/lib/phone'
import { getTenantMemState } from './store'
import type {
  BranchRecord,
  BusinessMemberRecord,
  BusinessMemberRoleValue,
  BusinessRecord,
  BusinessStatusValue,
  HeaderTypeValue,
  IntakeFieldRecord,
  IntakeFieldTypeValue,
  PublicBusinessCard,
} from './types'

import {
  ALL_BUSINESS_ROLES,
  canActorGrantRole,
  canActorManageMember,
  getCapabilitiesForRole,
  getRoleLabelFa,
  type BusinessCapability,
} from '@/lib/auth/capabilities'

const STAFF_WRITE_ROLES = new Set<BusinessMemberRoleValue>(['OWNER', 'ADMIN', 'BRANCH_MANAGER'])
const ADMIN_ROLES = new Set<BusinessMemberRoleValue>(['OWNER', 'ADMIN'])

export async function getMemberRoleInBusiness(
  businessId: string,
  userId: string,
): Promise<BusinessMemberRecord | null> {
  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const business = state.businesses.get(businessId)
    if (!business) return null
    const found = Array.from(state.members.values()).find(
      (m) => m.businessId === businessId && m.userId === userId && m.isActive,
    )
    if (found) return found
    if (business.ownerId === userId) {
      return {
        id: `implicit-owner-${businessId}`,
        businessId,
        branchId: null,
        userId,
        role: 'OWNER',
        displayName: business.name,
        specialtyTitle: 'مالک کسب‌وکار',
        bio: '',
        avatarUrl: null,
        isBookable: true,
        isActive: true,
        createdAt: business.createdAt,
      }
    }
    return null
  }

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, ownerId: true, name: true, createdAt: true },
  })
  if (!business) return null

  const member = await prisma.businessMember.findFirst({
    where: { businessId, userId, isActive: true },
  })
  if (member) {
    return {
      id: member.id,
      businessId: member.businessId,
      branchId: member.branchId,
      userId: member.userId,
      role: member.role as BusinessMemberRoleValue,
      displayName: member.displayName,
      specialtyTitle: member.specialtyTitle || '',
      bio: member.bio || '',
      avatarUrl: member.avatarUrl,
      isBookable: member.isBookable,
      isActive: member.isActive,
      createdAt: member.createdAt,
    }
  }
  if (business.ownerId === userId) {
    return {
      id: `implicit-owner-${businessId}`,
      businessId,
      branchId: null,
      userId,
      role: 'OWNER',
      displayName: business.name,
      specialtyTitle: 'مالک کسب‌وکار',
      bio: '',
      avatarUrl: null,
      isBookable: true,
      isActive: true,
      createdAt: business.createdAt,
    }
  }
  return null
}

export async function requireBusinessRole(
  businessId: string,
  userId: string,
  allowedRoles: readonly BusinessMemberRoleValue[] = ALL_BUSINESS_ROLES,
): Promise<BusinessMemberRecord | null> {
  const member = await getMemberRoleInBusiness(businessId, userId)
  if (!member) return null
  if (!allowedRoles.includes(member.role)) return null
  return member
}

export async function listBusinessIdsForUser(
  userId: string,
  roles?: BusinessMemberRoleValue[],
): Promise<string[]> {
  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const ids = new Set<string>()
    for (const b of Array.from(state.businesses.values())) {
      if (b.ownerId === userId && (!roles || roles.includes('OWNER'))) {
        ids.add(b.id)
      }
    }
    for (const m of Array.from(state.members.values())) {
      if (m.userId === userId && m.isActive && (!roles || roles.includes(m.role))) {
        ids.add(m.businessId)
      }
    }
    return Array.from(ids)
  }

  const [owned, memberships] = await Promise.all([
    prisma.business.findMany({
      where: { ownerId: userId },
      select: { id: true },
    }),
    prisma.businessMember.findMany({
      where: {
        userId,
        isActive: true,
        ...(roles ? { role: { in: roles } } : {}),
      },
      select: { businessId: true },
    }),
  ])

  const ids = new Set<string>()
  if (!roles || roles.includes('OWNER')) {
    for (const b of owned) ids.add(b.id)
  }
  for (const m of memberships) ids.add(m.businessId)
  return Array.from(ids)
}

export interface UserBusinessSummary extends BusinessRecord {
  myRole: BusinessMemberRoleValue
  roleLabelFa: string
  myBranchId: string | null
  myBranchName: string | null
  myMemberId: string | null
  capabilities: BusinessCapability[]
}

export async function listBusinessesForUser(
  userId: string,
): Promise<UserBusinessSummary[]> {
  const ids = await listBusinessIdsForUser(userId)
  if (ids.length === 0) return []

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const result: UserBusinessSummary[] = []
    for (const id of ids) {
      const b = state.businesses.get(id)
      if (!b) continue
      const member = Array.from(state.members.values()).find(
        (m) => m.businessId === id && m.userId === userId && m.isActive,
      )
      if (!member && b.ownerId !== userId) continue
      const myRole: BusinessMemberRoleValue = member?.role ?? 'OWNER'
      const branch = member?.branchId ? state.branches.get(member.branchId) ?? null : null
      result.push({
        ...b,
        myRole,
        roleLabelFa: getRoleLabelFa(myRole),
        myBranchId: member?.branchId ?? null,
        myBranchName: branch?.name ?? null,
        myMemberId: member?.id ?? null,
        capabilities: getCapabilitiesForRole(myRole),
      })
    }
    return result.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  }

  const rows = await prisma.business.findMany({
    where: { id: { in: ids } },
    include: {
      members: {
        where: { userId, isActive: true },
        select: { id: true, role: true, branchId: true, branch: { select: { name: true } } },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  return rows
    .filter((r) => Boolean(r.members[0]) || r.ownerId === userId)
    .map((r) => {
      const mem = r.members[0]
      const myRole = (mem?.role as BusinessMemberRoleValue) || 'OWNER'
      return {
      id: r.id,
      ownerId: r.ownerId,
      name: r.name,
      slug: r.slug,
      categoryId: r.categoryId || 'salon',
      description: r.description || '',
      headerType: (r.headerType as HeaderTypeValue) || 'PRESET',
      headerImageUrl: r.headerImageUrl,
      presetThemeId: r.presetThemeId || 'consulting-glass',
      logoUrl: r.logoUrl,
      isPublic: r.isPublic,
      status: (r.status as BusinessStatusValue) || 'ACTIVE',
      requiresApprovalDefault: r.requiresApprovalDefault,
      allowCashPayment: r.allowCashPayment,
      allowOnlinePayment: r.allowOnlinePayment,
      platformFeeRateBps: r.platformFeeRateBps,
      platformFeeExpiresAt: r.platformFeeExpiresAt,
      platformFeeNote: r.platformFeeNote,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      myRole,
      roleLabelFa: getRoleLabelFa(myRole),
      myBranchId: mem?.branchId ?? null,
      myBranchName: mem?.branch?.name ?? null,
      myMemberId: mem?.id ?? null,
      capabilities: getCapabilitiesForRole(myRole),
    }
  })
}

export async function getBusinessBySlug(slug: string): Promise<BusinessRecord | null> {
  const normalized = normalizeSlug(slug)
  if (!normalized) return null

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    return (
      Array.from(state.businesses.values()).find(
        (b) => b.slug.toLowerCase() === normalized,
      ) ?? null
    )
  }

  const row = await prisma.business.findUnique({ where: { slug: normalized } })
  if (!row) return null
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    slug: row.slug,
    categoryId: row.categoryId || 'salon',
    description: row.description || '',
    headerType: (row.headerType as HeaderTypeValue) || 'PRESET',
    headerImageUrl: row.headerImageUrl,
    presetThemeId: row.presetThemeId || 'consulting-glass',
    logoUrl: row.logoUrl,
    isPublic: row.isPublic,
    status: (row.status as BusinessStatusValue) || 'ACTIVE',
    requiresApprovalDefault: row.requiresApprovalDefault,
    allowCashPayment: row.allowCashPayment,
    allowOnlinePayment: row.allowOnlinePayment,
    platformFeeRateBps: row.platformFeeRateBps,
    platformFeeExpiresAt: row.platformFeeExpiresAt,
    platformFeeNote: row.platformFeeNote,
    accessPasscodeHash: row.accessPasscodeHash,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function getBusinessById(id: string): Promise<BusinessRecord | null> {
  if (!(await isDatabaseReady())) {
    return getTenantMemState().businesses.get(id) ?? null
  }

  const row = await prisma.business.findUnique({ where: { id } })
  if (!row) return null
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    slug: row.slug,
    categoryId: row.categoryId || 'salon',
    description: row.description || '',
    headerType: (row.headerType as HeaderTypeValue) || 'PRESET',
    headerImageUrl: row.headerImageUrl,
    presetThemeId: row.presetThemeId || 'consulting-glass',
    logoUrl: row.logoUrl,
    isPublic: row.isPublic,
    status: (row.status as BusinessStatusValue) || 'ACTIVE',
    requiresApprovalDefault: row.requiresApprovalDefault,
    allowCashPayment: row.allowCashPayment,
    allowOnlinePayment: row.allowOnlinePayment,
    platformFeeRateBps: row.platformFeeRateBps,
    platformFeeExpiresAt: row.platformFeeExpiresAt,
    platformFeeNote: row.platformFeeNote,
    accessPasscodeHash: row.accessPasscodeHash,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function createBusinessWithDefaults(
  ownerId: string,
  ownerPhone: string,
  ownerName: string | undefined,
  input: {
    name: string
    slug: string
    categoryId: string
    description?: string
    isPublic?: boolean
    headerType?: HeaderTypeValue
    headerImageUrl?: string | null
    presetThemeId?: string
    requiresApprovalDefault?: boolean
    allowCashPayment?: boolean
    allowOnlinePayment?: boolean
    branchName?: string
    city: string
    neighborhood?: string
    address?: string
    branchPhone?: string
  },
): Promise<{ business?: BusinessRecord; error?: string; status?: number }> {
  const cleanSlug = normalizeSlug(input.slug)
  if (!isValidBusinessSlug(cleanSlug)) {
    return {
      error: 'نشانی اختصاصی (Slug) باید ۳ تا ۴۰ کاراکتر انگلیسی، عدد یا خط تیره باشد و رزرو شده نباشد.',
      status: 400,
    }
  }

  const existingBySlug = await getBusinessBySlug(cleanSlug)
  if (existingBySlug) {
    return { error: 'این آدرس اختصاصی قبلاً ثبت شده است. نشانی دیگری انتخاب کنید.', status: 409 }
  }

  const category = getCategoryById(input.categoryId)
  const presetThemeId =
    input.presetThemeId || category?.defaultPresetThemeId || 'consulting-glass'

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const now = new Date()
    const businessId = crypto.randomUUID()
    const business: BusinessRecord = {
      id: businessId,
      ownerId,
      name: input.name,
      slug: cleanSlug,
      categoryId: input.categoryId,
      description: input.description || '',
      headerType: input.headerType || 'PRESET',
      headerImageUrl: input.headerImageUrl ?? null,
      presetThemeId,
      logoUrl: null,
      isPublic: input.isPublic ?? true,
      status: 'ACTIVE',
      requiresApprovalDefault: input.requiresApprovalDefault ?? false,
      allowCashPayment: input.allowCashPayment ?? true,
      allowOnlinePayment: input.allowOnlinePayment ?? true,
      platformFeeRateBps: 300,
      platformFeeExpiresAt: null,
      platformFeeNote: null,
      createdAt: now,
      updatedAt: now,
    }
    state.businesses.set(businessId, business)

    const branchId = crypto.randomUUID()
    state.branches.set(branchId, {
      id: branchId,
      businessId,
      name: input.branchName || 'شعبهٔ مرکزی',
      city: input.city,
      neighborhood: input.neighborhood || '',
      address: input.address || '',
      phone: input.branchPhone || ownerPhone,
      isDefault: true,
      isActive: true,
      createdAt: now,
    })

    const memberId = crypto.randomUUID()
    state.members.set(memberId, {
      id: memberId,
      businessId,
      branchId,
      userId: ownerId,
      phoneNumber: ownerPhone,
      role: 'OWNER',
      displayName: ownerName || input.name,
      specialtyTitle: 'مدیر و متخصص اصلی',
      bio: '',
      avatarUrl: null,
      isBookable: true,
      isActive: true,
      createdAt: now,
    })

    // Seed Sat-Thu 09:00-17:00 for the initial staff member
    for (let wd = 0; wd <= 5; wd++) {
      seedAvailabilityInMemory({
        id: crypto.randomUUID(),
        hostId: ownerId,
        businessId,
        branchId,
        memberId,
        weekday: wd,
        startTime: '09:00',
        endTime: '17:00',
        isActive: true,
      })
    }

    // Seed 1 default service linked to this business & staff member
    const serviceId = crypto.randomUUID()
    registerSeededServiceInMemory({
      id: serviceId,
      hostId: ownerId,
      businessId,
      branchId,
      serviceKind: input.categoryId === 'fitness_club' ? 'GROUP_CLASS' : 'APPOINTMENT',
      title: 'Initial Consultation',
      titleFa: 'نوبت اصلی و مشاوره',
      description: 'رزرو آنلاین وقت در ' + input.name,
      duration: 30,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
      capacity: input.categoryId === 'fitness_club' ? 10 : 1,
      priceToman: 0,
      requiresApproval: input.requiresApprovalDefault ?? false,
      allowCash: input.allowCashPayment ?? true,
      allowOnline: input.allowOnlinePayment ?? true,
      isActive: true,
      bookingMinLead: 60,
      createdAt: now,
    })
    state.serviceStaff.set(serviceId, [memberId])

    return { business }
  }

  const created = await prisma.$transaction(async (tx) => {
    const biz = await tx.business.create({
      data: {
        ownerId,
        name: input.name,
        slug: cleanSlug,
        categoryId: input.categoryId,
        description: input.description || '',
        headerType: input.headerType || 'PRESET',
        headerImageUrl: input.headerImageUrl ?? null,
        presetThemeId,
        isPublic: input.isPublic ?? true,
        status: 'ACTIVE',
        requiresApprovalDefault: input.requiresApprovalDefault ?? false,
        allowCashPayment: input.allowCashPayment ?? true,
        allowOnlinePayment: input.allowOnlinePayment ?? true,
      },
    })

    const branch = await tx.branch.create({
      data: {
        businessId: biz.id,
        name: input.branchName || 'شعبهٔ مرکزی',
        city: input.city,
        neighborhood: input.neighborhood || null,
        address: input.address || null,
        phone: input.branchPhone || ownerPhone,
        isDefault: true,
        isActive: true,
      },
    })

    const member = await tx.businessMember.create({
      data: {
        businessId: biz.id,
        branchId: branch.id,
        userId: ownerId,
        role: 'OWNER',
        displayName: ownerName || input.name,
        specialtyTitle: 'مدیر و متخصص اصلی',
        isBookable: true,
        isActive: true,
      },
    })

    await tx.availability.createMany({
      data: [0, 1, 2, 3, 4, 5].map((wd) => ({
        userId: ownerId,
        businessId: biz.id,
        branchId: branch.id,
        memberId: member.id,
        weekday: wd,
        startTime: '09:00',
        endTime: '17:00',
        isActive: true,
      })),
    })

    const svc = await tx.eventType.create({
      data: {
        userId: ownerId,
        businessId: biz.id,
        branchId: branch.id,
        serviceKind: input.categoryId === 'fitness_club' ? 'GROUP_CLASS' : 'APPOINTMENT',
        title: 'Initial Consultation',
        titleFa: 'نوبت اصلی و مشاوره',
        descriptionFa: 'رزرو آنلاین وقت در ' + input.name,
        duration: 30,
        capacity: input.categoryId === 'fitness_club' ? 10 : 1,
        requiresApproval: input.requiresApprovalDefault ?? false,
        allowCash: input.allowCashPayment ?? true,
        allowOnline: input.allowOnlinePayment ?? true,
        isActive: true,
      },
    })

    await tx.serviceStaff.create({
      data: { serviceId: svc.id, memberId: member.id },
    })

    return biz
  })

  return {
    business: {
      id: created.id,
      ownerId: created.ownerId,
      name: created.name,
      slug: created.slug,
      categoryId: created.categoryId || 'salon',
      description: created.description || '',
      headerType: created.headerType as HeaderTypeValue,
      headerImageUrl: created.headerImageUrl,
      presetThemeId: created.presetThemeId || 'consulting-glass',
      logoUrl: created.logoUrl,
      isPublic: created.isPublic,
      status: created.status as BusinessStatusValue,
      requiresApprovalDefault: created.requiresApprovalDefault,
      allowCashPayment: created.allowCashPayment,
      allowOnlinePayment: created.allowOnlinePayment,
      platformFeeRateBps: created.platformFeeRateBps,
      platformFeeExpiresAt: created.platformFeeExpiresAt,
      platformFeeNote: created.platformFeeNote,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    },
  }
}

export async function updateBusinessForAdmin(
  businessId: string,
  userId: string,
  patch: Partial<{
    name: string
    slug: string
    categoryId: string
    description: string
    headerType: HeaderTypeValue
    headerImageUrl: string | null
    presetThemeId: string
    isPublic: boolean
    requiresApprovalDefault: boolean
    allowCashPayment: boolean
    allowOnlinePayment: boolean
    accessPasscodeHash: string | null
  }>,
  bypassRbac = false,
): Promise<{ business?: BusinessRecord; error?: string; status?: number }> {
  if (!bypassRbac) {
    const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
    if (!member) {
      return { error: 'شما مجوز ویرایش این کسب‌وکار را ندارید.', status: 403 }
    }
  }

  let nextSlug: string | undefined
  if (patch.slug !== undefined) {
    nextSlug = normalizeSlug(patch.slug)
    if (!isValidBusinessSlug(nextSlug)) {
      return { error: 'نشانی اختصاصی (Slug) معتبر نیست.', status: 400 }
    }
    const existing = await getBusinessBySlug(nextSlug)
    if (existing && existing.id !== businessId) {
      return { error: 'این نشانی اختصاصی قبلاً استفاده شده است.', status: 409 }
    }
  }

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const existing = state.businesses.get(businessId)
    if (!existing) return { error: 'کسب‌وکار یافت نشد.', status: 404 }
    const updated: BusinessRecord = {
      ...existing,
      ...patch,
      ...(nextSlug ? { slug: nextSlug } : {}),
      updatedAt: new Date(),
    }
    state.businesses.set(businessId, updated)
    return { business: updated }
  }

  const row = await prisma.business.update({
    where: { id: businessId },
    data: {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
      ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.headerType !== undefined ? { headerType: patch.headerType } : {}),
      ...(patch.headerImageUrl !== undefined
        ? { headerImageUrl: patch.headerImageUrl }
        : {}),
      ...(patch.presetThemeId !== undefined ? { presetThemeId: patch.presetThemeId } : {}),
      ...(patch.isPublic !== undefined ? { isPublic: patch.isPublic } : {}),
      ...(patch.requiresApprovalDefault !== undefined
        ? { requiresApprovalDefault: patch.requiresApprovalDefault }
        : {}),
      ...(patch.allowCashPayment !== undefined
        ? { allowCashPayment: patch.allowCashPayment }
        : {}),
      ...(patch.allowOnlinePayment !== undefined
        ? { allowOnlinePayment: patch.allowOnlinePayment }
        : {}),
      ...(patch.accessPasscodeHash !== undefined
        ? { accessPasscodeHash: patch.accessPasscodeHash }
        : {}),
    },
  })

  return {
    business: {
      id: row.id,
      ownerId: row.ownerId,
      name: row.name,
      slug: row.slug,
      categoryId: row.categoryId || 'salon',
      description: row.description || '',
      headerType: row.headerType as HeaderTypeValue,
      headerImageUrl: row.headerImageUrl,
      presetThemeId: row.presetThemeId || 'consulting-glass',
      logoUrl: row.logoUrl,
      isPublic: row.isPublic,
      status: row.status as BusinessStatusValue,
      requiresApprovalDefault: row.requiresApprovalDefault,
      allowCashPayment: row.allowCashPayment,
      allowOnlinePayment: row.allowOnlinePayment,
      platformFeeRateBps: row.platformFeeRateBps,
      platformFeeExpiresAt: row.platformFeeExpiresAt,
      platformFeeNote: row.platformFeeNote,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function listBranchesForBusiness(businessId: string): Promise<BranchRecord[]> {
  if (!(await isDatabaseReady())) {
    return Array.from(getTenantMemState().branches.values())
      .filter((b) => b.businessId === businessId)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
  }

  const rows = await prisma.branch.findMany({
    where: { businessId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  })
  return rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    name: r.name,
    city: r.city,
    neighborhood: r.neighborhood || '',
    address: r.address || '',
    phone: r.phone || '',
    isDefault: r.isDefault,
    isActive: r.isActive,
    createdAt: r.createdAt,
  }))
}

export async function createBranchForBusiness(
  businessId: string,
  userId: string,
  input: {
    name: string
    city: string
    neighborhood?: string
    address?: string
    phone?: string
    isDefault?: boolean
  },
): Promise<{ branch?: BranchRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) {
    return { error: 'دسترسی غیرمجاز برای مدیریت شعبه‌ها.', status: 403 }
  }

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    if (input.isDefault) {
      for (const b of Array.from(state.branches.values())) {
        if (b.businessId === businessId) b.isDefault = false
      }
    }
    const branch: BranchRecord = {
      id: crypto.randomUUID(),
      businessId,
      name: input.name,
      city: input.city,
      neighborhood: input.neighborhood || '',
      address: input.address || '',
      phone: input.phone || '',
      isDefault: input.isDefault ?? false,
      isActive: true,
      createdAt: new Date(),
    }
    state.branches.set(branch.id, branch)
    return { branch }
  }

  const row = await prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.branch.updateMany({ where: { businessId }, data: { isDefault: false } })
    }
    return tx.branch.create({
      data: {
        businessId,
        name: input.name,
        city: input.city,
        neighborhood: input.neighborhood || null,
        address: input.address || null,
        phone: input.phone || null,
        isDefault: input.isDefault ?? false,
        isActive: true,
      },
    })
  })

  return {
    branch: {
      id: row.id,
      businessId: row.businessId,
      name: row.name,
      city: row.city,
      neighborhood: row.neighborhood || '',
      address: row.address || '',
      phone: row.phone || '',
      isDefault: row.isDefault,
      isActive: row.isActive,
      createdAt: row.createdAt,
    },
  }
}

export async function updateBranchForBusiness(
  businessId: string,
  branchId: string,
  userId: string,
  patch: Partial<Pick<BranchRecord, 'name' | 'city' | 'neighborhood' | 'address' | 'phone' | 'isActive' | 'isDefault'>>,
): Promise<{ branch?: BranchRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(businessId, userId, Array.from(ADMIN_ROLES))
  if (!member) {
    return { error: 'دسترسی غیرمجاز.', status: 403 }
  }

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const existing = state.branches.get(branchId)
    if (!existing || existing.businessId !== businessId) {
      return { error: 'شعبه یافت نشد.', status: 404 }
    }
    if (patch.isDefault) {
      for (const b of Array.from(state.branches.values())) {
        if (b.businessId === businessId) b.isDefault = false
      }
    }
    const updated: BranchRecord = { ...existing, ...patch }
    state.branches.set(branchId, updated)
    return { branch: updated }
  }

  const existing = await prisma.branch.findFirst({
    where: { id: branchId, businessId },
    select: { id: true },
  })
  if (!existing) return { error: 'شعبه یافت نشد.', status: 404 }

  const row = await prisma.branch.update({
    where: { id: branchId },
    data: patch,
  })
  return {
    branch: {
      id: row.id,
      businessId: row.businessId,
      name: row.name,
      city: row.city,
      neighborhood: row.neighborhood || '',
      address: row.address || '',
      phone: row.phone || '',
      isDefault: row.isDefault,
      isActive: row.isActive,
      createdAt: row.createdAt,
    },
  }
}

export async function listStaffForBusiness(businessId: string): Promise<BusinessMemberRecord[]> {
  if (!(await isDatabaseReady())) {
    return Array.from(getTenantMemState().members.values())
      .filter((m) => m.businessId === businessId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  }

  const rows = await prisma.businessMember.findMany({
    where: { businessId },
    include: { user: { select: { phoneNumber: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    branchId: r.branchId,
    userId: r.userId,
    phoneNumber: r.user.phoneNumber,
    role: r.role as BusinessMemberRoleValue,
    displayName: r.displayName,
    specialtyTitle: r.specialtyTitle || '',
    bio: r.bio || '',
    avatarUrl: r.avatarUrl,
    isBookable: r.isBookable,
    isActive: r.isActive,
    deactivatedAt: r.deactivatedAt,
    deactivatedByMemberId: r.deactivatedByMemberId,
    createdAt: r.createdAt,
  }))
}

export async function addStaffMemberToBusiness(
  businessId: string,
  actorUserId: string,
  input: {
    displayName: string
    phoneNumber?: string
    specialtyTitle?: string
    bio?: string
    branchId?: string | null
    role?: BusinessMemberRoleValue
    isBookable?: boolean
  },
): Promise<{
  member?: BusinessMemberRecord
  error?: string
  status?: number
  isEscalationAttempt?: boolean
  actorRole?: BusinessMemberRoleValue
}> {
  const actor = await requireBusinessRole(
    businessId,
    actorUserId,
    Array.from(STAFF_WRITE_ROLES),
  )
  if (!actor) {
    return {
      error: 'دسترسی غیرمجاز برای افزودن پرسنل.',
      status: 403,
      isEscalationAttempt: true,
    }
  }

  const targetRole: BusinessMemberRoleValue = input.role ?? 'STAFF'
  const grantCheck = canActorGrantRole({
    actor,
    targetRole,
    targetBranchId: input.branchId ?? null,
  })
  if (!grantCheck.allowed) {
    return {
      error: grantCheck.reason || 'شما مجوز تخصیص این سطح دسترسی را ندارید.',
      status: 403,
      isEscalationAttempt: true,
      actorRole: actor.role,
    }
  }

  const normalizedPhone = input.phoneNumber?.trim()
    ? normalizeIranianPhone(input.phoneNumber)
    : `+98999${Math.floor(1000000 + Math.random() * 8999999)}`

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const memberId = crypto.randomUUID()
    const syntheticUserId = `staff-user-${memberId}`
    const member: BusinessMemberRecord = {
      id: memberId,
      businessId,
      branchId: input.branchId ?? null,
      userId: syntheticUserId,
      phoneNumber: normalizedPhone,
      role: input.role ?? 'STAFF',
      displayName: input.displayName,
      specialtyTitle: input.specialtyTitle || '',
      bio: input.bio || '',
      avatarUrl: null,
      isBookable: input.isBookable ?? true,
      isActive: true,
      createdAt: new Date(),
    }
    state.members.set(memberId, member)

    // Seed default working hours Sat-Thu 09:00-18:00 so the specialist is immediately bookable
    for (let wd = 0; wd <= 5; wd++) {
      seedAvailabilityInMemory({
        id: crypto.randomUUID(),
        hostId: actorUserId,
        businessId,
        branchId: input.branchId ?? null,
        memberId,
        weekday: wd,
        startTime: '09:00',
        endTime: '18:00',
        isActive: true,
      })
    }

    return { member }
  }

  let targetUser = await prisma.user.findUnique({ where: { phoneNumber: normalizedPhone } })
  if (!targetUser) {
    targetUser = await prisma.user.create({
      data: {
        phoneNumber: normalizedPhone,
        name: input.displayName,
        phoneVerified: false,
      },
    })
  }

  const existingMember = await prisma.businessMember.findUnique({
    where: { businessId_userId: { businessId, userId: targetUser.id } },
  })
  if (existingMember) {
    return { error: 'این کاربر هم‌اکنون در لیست پرسنل کسب‌وکار وجود دارد.', status: 409 }
  }

  const row = await prisma.businessMember.create({
    data: {
      businessId,
      branchId: input.branchId ?? null,
      userId: targetUser.id,
      role: input.role ?? 'STAFF',
      displayName: input.displayName,
      specialtyTitle: input.specialtyTitle || null,
      bio: input.bio || null,
      isBookable: input.isBookable ?? true,
      isActive: true,
    },
  })

  await prisma.availability.createMany({
    data: [0, 1, 2, 3, 4, 5].map((wd) => ({
      userId: targetUser.id,
      businessId,
      branchId: input.branchId ?? null,
      memberId: row.id,
      weekday: wd,
      startTime: '09:00',
      endTime: '18:00',
      isActive: true,
    })),
  })

  return {
    member: {
      id: row.id,
      businessId: row.businessId,
      branchId: row.branchId,
      userId: row.userId,
      phoneNumber: targetUser.phoneNumber,
      role: row.role as BusinessMemberRoleValue,
      displayName: row.displayName,
      specialtyTitle: row.specialtyTitle || '',
      bio: row.bio || '',
      avatarUrl: row.avatarUrl,
      isBookable: row.isBookable,
      isActive: row.isActive,
      createdAt: row.createdAt,
    },
  }
}

export async function updateStaffMemberInBusiness(
  businessId: string,
  memberId: string,
  actorUserId: string,
  patch: Partial<
    Pick<
      BusinessMemberRecord,
      'displayName' | 'specialtyTitle' | 'bio' | 'branchId' | 'role' | 'isBookable' | 'isActive'
    >
  >,
): Promise<{
  member?: BusinessMemberRecord
  previousMember?: BusinessMemberRecord
  actorRole?: BusinessMemberRoleValue
  error?: string
  status?: number
  isEscalationAttempt?: boolean
}> {
  const actor = await requireBusinessRole(
    businessId,
    actorUserId,
    Array.from(STAFF_WRITE_ROLES),
  )
  if (!actor) {
    return {
      error: 'دسترسی غیرمجاز.',
      status: 403,
      isEscalationAttempt: true,
    }
  }

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const existing = state.members.get(memberId)
    if (!existing || existing.businessId !== businessId) {
      return { error: 'عضو یافت نشد.', status: 404 }
    }

    const perm = canActorManageMember({
      actor,
      target: existing,
      nextRole: patch.role,
      nextBranchId: patch.branchId,
      nextIsActive: patch.isActive,
    })
    if (!perm.allowed) {
      return {
        error: perm.reason || 'دسترسی غیرمجاز.',
        status: 403,
        isEscalationAttempt: Boolean(perm.isEscalationAttempt),
        actorRole: actor.role,
      }
    }

    // Last-owner protection
    const removesOwner =
      existing.role === 'OWNER' &&
      existing.isActive &&
      ((patch.role !== undefined && patch.role !== 'OWNER') || patch.isActive === false)
    if (removesOwner) {
      const activeOwners = Array.from(state.members.values()).filter(
        (m) => m.businessId === businessId && m.role === 'OWNER' && m.isActive,
      )
      if (activeOwners.length <= 1) {
        return {
          error:
            'این کاربر تنها مالک فعال کسب‌وکار است. ابتدا مالکیت را به یک مدیر فعال منتقل کنید.',
          status: 409,
        }
      }
    }

    const deactivationMeta =
      patch.isActive === false && existing.isActive
        ? { deactivatedAt: new Date(), deactivatedByMemberId: actor.id }
        : patch.isActive === true && !existing.isActive
          ? { deactivatedAt: null, deactivatedByMemberId: null }
          : {}

    const updated: BusinessMemberRecord = {
      ...existing,
      ...patch,
      ...deactivationMeta,
    }
    state.members.set(memberId, updated)
    if (removesOwner) {
      const biz = state.businesses.get(businessId)
      if (biz && biz.ownerId === existing.userId) {
        const replacementOwner = Array.from(state.members.values()).find(
          (m) =>
            m.businessId === businessId &&
            m.role === 'OWNER' &&
            m.isActive &&
            m.userId !== existing.userId,
        )
        if (replacementOwner) {
          state.businesses.set(businessId, { ...biz, ownerId: replacementOwner.userId })
        }
      }
    }
    return { member: updated, previousMember: existing, actorRole: actor.role }
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.businessMember.findFirst({
      where: { id: memberId, businessId },
      include: { user: { select: { phoneNumber: true } } },
    })
    if (!existing) return { error: 'عضو یافت نشد.', status: 404 }

    const prevRecord: BusinessMemberRecord = {
      id: existing.id,
      businessId: existing.businessId,
      branchId: existing.branchId,
      userId: existing.userId,
      phoneNumber: existing.user.phoneNumber,
      role: existing.role as BusinessMemberRoleValue,
      displayName: existing.displayName,
      specialtyTitle: existing.specialtyTitle || '',
      bio: existing.bio || '',
      avatarUrl: existing.avatarUrl,
      isBookable: existing.isBookable,
      isActive: existing.isActive,
      deactivatedAt: existing.deactivatedAt,
      deactivatedByMemberId: existing.deactivatedByMemberId,
      createdAt: existing.createdAt,
    }

    const perm = canActorManageMember({
      actor,
      target: prevRecord,
      nextRole: patch.role,
      nextBranchId: patch.branchId,
      nextIsActive: patch.isActive,
    })
    if (!perm.allowed) {
      return {
        error: perm.reason || 'دسترسی غیرمجاز.',
        status: 403,
        isEscalationAttempt: Boolean(perm.isEscalationAttempt),
        actorRole: actor.role,
      }
    }

    const removesOwner =
      prevRecord.role === 'OWNER' &&
      prevRecord.isActive &&
      ((patch.role !== undefined && patch.role !== 'OWNER') || patch.isActive === false)

    if (removesOwner) {
      const ownerCount = await tx.businessMember.count({
        where: { businessId, role: 'OWNER', isActive: true },
      })
      if (ownerCount <= 1) {
        return {
          error:
            'این کاربر تنها مالک فعال کسب‌وکار است. ابتدا مالکیت را به یک مدیر فعال منتقل کنید.',
          status: 409,
        }
      }
    }

    const deactivationData =
      patch.isActive === false && existing.isActive
        ? { deactivatedAt: new Date(), deactivatedByMemberId: actor.id }
        : patch.isActive === true && !existing.isActive
          ? { deactivatedAt: null, deactivatedByMemberId: null }
          : {}

    const row = await tx.businessMember.update({
      where: { id: memberId },
      data: { ...patch, ...deactivationData },
      include: { user: { select: { phoneNumber: true } } },
    })

    // Keep business.ownerId pointing to an active OWNER if the previous ownerId was demoted/deactivated
    if (removesOwner) {
      const nextOwner = await tx.businessMember.findFirst({
        where: { businessId, role: 'OWNER', isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { userId: true },
      })
      if (nextOwner) {
        await tx.business.update({
          where: { id: businessId },
          data: { ownerId: nextOwner.userId },
        })
      }
    }

    return {
      previousMember: prevRecord,
      actorRole: actor.role,
      member: {
        id: row.id,
        businessId: row.businessId,
        branchId: row.branchId,
        userId: row.userId,
        phoneNumber: row.user.phoneNumber,
        role: row.role as BusinessMemberRoleValue,
        displayName: row.displayName,
        specialtyTitle: row.specialtyTitle || '',
        bio: row.bio || '',
        avatarUrl: row.avatarUrl,
        isBookable: row.isBookable,
        isActive: row.isActive,
        deactivatedAt: row.deactivatedAt,
        deactivatedByMemberId: row.deactivatedByMemberId,
        createdAt: row.createdAt,
      },
    }
  })
}

export async function transferBusinessOwnership(params: {
  businessId: string
  actorUserId: string
  targetMemberId: string
  demotePreviousOwnerTo?: 'ADMIN' | 'OWNER'
}): Promise<{
  previousOwner?: BusinessMemberRecord
  newOwner?: BusinessMemberRecord
  error?: string
  status?: number
}> {
  const actor = await requireBusinessRole(params.businessId, params.actorUserId, ['OWNER'])
  if (!actor) {
    return { error: 'فقط مالک کسب‌وکار مجاز به انتقال مالکیت است.', status: 403 }
  }
  const demoteTo = params.demotePreviousOwnerTo ?? 'ADMIN'

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const biz = state.businesses.get(params.businessId)
    if (!biz) return { error: 'کسب‌وکار یافت نشد.', status: 404 }
    const target = state.members.get(params.targetMemberId)
    if (!target || target.businessId !== params.businessId || !target.isActive) {
      return { error: 'عضو مقصد فعال نیست یا به این کسب‌وکار تعلق ندارد.', status: 404 }
    }
    if (target.id === actor.id) {
      return { error: 'نمی‌توانید مالکیت را به خودتان منتقل کنید.', status: 400 }
    }
    if (target.role !== 'ADMIN' && target.role !== 'OWNER') {
      return { error: 'انتقال مالکیت فقط به یک مدیر (ادمین) فعال امکان‌پذیر است.', status: 400 }
    }

    const updatedTarget: BusinessMemberRecord = { ...target, role: 'OWNER' }
    state.members.set(target.id, updatedTarget)
    const actorMem = state.members.get(actor.id)
    let updatedActor = actor
    if (actorMem && demoteTo === 'ADMIN') {
      updatedActor = { ...actorMem, role: 'ADMIN' }
      state.members.set(actorMem.id, updatedActor)
    }
    state.businesses.set(params.businessId, {
      ...biz,
      ownerId: target.userId,
      updatedAt: new Date(),
    })
    return { previousOwner: updatedActor, newOwner: updatedTarget }
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.businessMember.findFirst({
      where: { id: params.targetMemberId, businessId: params.businessId, isActive: true },
      include: { user: { select: { phoneNumber: true } } },
    })
    if (!target) {
      return { error: 'عضو مقصد فعال نیست یا به این کسب‌وکار تعلق ندارد.', status: 404 }
    }
    if (target.userId === params.actorUserId) {
      return { error: 'نمی‌توانید مالکیت را به خودتان منتقل کنید.', status: 400 }
    }
    if (target.role !== 'ADMIN' && target.role !== 'OWNER') {
      return { error: 'انتقال مالکیت فقط به یک مدیر (ادمین) فعال امکان‌پذیر است.', status: 400 }
    }

    const updatedTarget = await tx.businessMember.update({
      where: { id: target.id },
      data: { role: 'OWNER' },
      include: { user: { select: { phoneNumber: true } } },
    })

    const actorRow = await tx.businessMember.findFirst({
      where: { businessId: params.businessId, userId: params.actorUserId, isActive: true },
      include: { user: { select: { phoneNumber: true } } },
    })

    let updatedActorRow = actorRow
    if (actorRow && demoteTo === 'ADMIN') {
      updatedActorRow = await tx.businessMember.update({
        where: { id: actorRow.id },
        data: { role: 'ADMIN' },
        include: { user: { select: { phoneNumber: true } } },
      })
    }

    await tx.business.update({
      where: { id: params.businessId },
      data: { ownerId: target.userId },
    })

    const mapMember = (r: typeof updatedTarget): BusinessMemberRecord => ({
      id: r.id,
      businessId: r.businessId,
      branchId: r.branchId,
      userId: r.userId,
      phoneNumber: r.user.phoneNumber,
      role: r.role as BusinessMemberRoleValue,
      displayName: r.displayName,
      specialtyTitle: r.specialtyTitle || '',
      bio: r.bio || '',
      avatarUrl: r.avatarUrl,
      isBookable: r.isBookable,
      isActive: r.isActive,
      deactivatedAt: r.deactivatedAt,
      deactivatedByMemberId: r.deactivatedByMemberId,
      createdAt: r.createdAt,
    })

    return {
      newOwner: mapMember(updatedTarget),
      previousOwner: updatedActorRow ? mapMember(updatedActorRow) : actor,
    }
  })
}

export async function getStaffIdsForService(serviceId: string): Promise<string[]> {
  if (!(await isDatabaseReady())) {
    return getTenantMemState().serviceStaff.get(serviceId) ?? []
  }

  const rows = await prisma.serviceStaff.findMany({
    where: { serviceId },
    select: { memberId: true },
  })
  return rows.map((r) => r.memberId)
}

export async function setStaffIdsForService(
  serviceId: string,
  memberIds: string[],
): Promise<string[]> {
  const unique = Array.from(new Set(memberIds.filter(Boolean)))
  if (!(await isDatabaseReady())) {
    getTenantMemState().serviceStaff.set(serviceId, unique)
    return unique
  }

  await prisma.$transaction(async (tx) => {
    await tx.serviceStaff.deleteMany({ where: { serviceId } })
    if (unique.length > 0) {
      await tx.serviceStaff.createMany({
        data: unique.map((memberId) => ({ serviceId, memberId })),
      })
    }
  })
  return unique
}

export async function listIntakeFieldsForService(
  serviceId: string,
): Promise<IntakeFieldRecord[]> {
  if (!(await isDatabaseReady())) {
    return (getTenantMemState().intakeFields.get(serviceId) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder,
    )
  }

  const rows = await prisma.intakeFormField.findMany({
    where: { serviceId },
    orderBy: { sortOrder: 'asc' },
  })
  return rows.map((r) => ({
    id: r.id,
    serviceId: r.serviceId,
    key: r.key,
    labelFa: r.labelFa,
    fieldType: r.fieldType as IntakeFieldTypeValue,
    options: Array.isArray(r.optionsJson) ? (r.optionsJson as string[]) : [],
    isRequired: r.isRequired,
    sortOrder: r.sortOrder,
  }))
}

export async function replaceIntakeFieldsForService(
  serviceId: string,
  fields: Array<{
    key: string
    labelFa: string
    fieldType: IntakeFieldTypeValue
    options?: string[]
    isRequired: boolean
  }>,
): Promise<IntakeFieldRecord[]> {
  if (!(await isDatabaseReady())) {
    const records: IntakeFieldRecord[] = fields.map((f, idx) => ({
      id: crypto.randomUUID(),
      serviceId,
      key: f.key,
      labelFa: f.labelFa,
      fieldType: f.fieldType,
      options: f.options ?? [],
      isRequired: f.isRequired,
      sortOrder: idx,
    }))
    getTenantMemState().intakeFields.set(serviceId, records)
    return records
  }

  await prisma.$transaction(async (tx) => {
    await tx.intakeFormField.deleteMany({ where: { serviceId } })
    if (fields.length > 0) {
      await tx.intakeFormField.createMany({
        data: fields.map((f, idx) => ({
          serviceId,
          key: f.key,
          labelFa: f.labelFa,
          fieldType: f.fieldType,
          optionsJson: f.options ?? [],
          isRequired: f.isRequired,
          sortOrder: idx,
        })),
      })
    }
  })

  return listIntakeFieldsForService(serviceId)
}

/**
 * Public Marketplace Search — MUST strictly enforce isPublic = true AND status = 'ACTIVE'.
 */
export async function searchPublicBusinesses(params: {
  q?: string
  city?: string
  categoryId?: string
  limit?: number
}): Promise<PublicBusinessCard[]> {
  const q = params.q?.trim().toLowerCase() || ''
  const city = params.city?.trim() || ''
  const categoryId = params.categoryId?.trim() || ''
  const limit = Math.min(50, Math.max(1, params.limit ?? 24))

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const allPublic = Array.from(state.businesses.values()).filter(
      (b) => b.isPublic === true && b.status === 'ACTIVE',
    )

    const cards: PublicBusinessCard[] = []
    for (const biz of allPublic) {
      if (categoryId && biz.categoryId !== categoryId) continue
      const branches = Array.from(state.branches.values()).filter(
        (br) => br.businessId === biz.id && br.isActive,
      )
      const cities = Array.from(new Set(branches.map((br) => br.city).filter(Boolean)))
      const neighborhoods = branches.map((br) => br.neighborhood).filter(Boolean)

      if (city && !cities.some((c) => c.includes(city))) continue

      if (q) {
        const haystack = [
          biz.name,
          biz.description,
          biz.slug,
          getCategoryById(biz.categoryId)?.nameFa || '',
          ...cities,
          ...neighborhoods,
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) continue
      }

      const staff = Array.from(state.members.values()).filter(
        (m) => m.businessId === biz.id && m.isActive && m.isBookable,
      )
      const services = (await listServicesForHost(biz.ownerId, biz.id)).filter(
        (s) => s.isActive,
      )
      const prices = services.map((s) => s.priceToman).filter((p) => p > 0)
      const visual = resolveHeaderVisual(biz)

      cards.push({
        id: biz.id,
        name: biz.name,
        slug: biz.slug,
        categoryId: biz.categoryId,
        categoryNameFa: getCategoryById(biz.categoryId)?.nameFa || 'خدمات',
        description: biz.description,
        headerImageUrl: visual.imageUrl,
        presetThemeId: biz.presetThemeId,
        cities,
        branchCount: branches.length,
        staffCount: staff.length,
        serviceCount: services.length,
        minPriceToman: prices.length > 0 ? Math.min(...prices) : 0,
        createdAt: biz.createdAt.toISOString(),
      })
    }

    return cards
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  }

  const rows = await prisma.business.findMany({
    where: {
      isPublic: true,
      status: 'ACTIVE',
      ...(categoryId ? { categoryId } : {}),
      ...(city ? { branches: { some: { isActive: true, city: { contains: city } } } } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { slug: { contains: q, mode: 'insensitive' } },
              {
                branches: {
                  some: {
                    OR: [
                      { city: { contains: q, mode: 'insensitive' } },
                      { neighborhood: { contains: q, mode: 'insensitive' } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    },
    include: {
      branches: { where: { isActive: true }, select: { city: true } },
      members: { where: { isActive: true, isBookable: true }, select: { id: true } },
      services: { where: { isActive: true }, select: { priceToman: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  })

  return rows.map((r) => {
    const visual = resolveHeaderVisual({
      headerType: r.headerType as HeaderTypeValue,
      headerImageUrl: r.headerImageUrl,
      presetThemeId: r.presetThemeId,
      categoryId: r.categoryId,
    })
    const prices = r.services.map((s) => s.priceToman).filter((p) => p > 0)
    return {
      id: r.id,
      name: r.name,
      slug: r.slug,
      categoryId: r.categoryId || 'salon',
      categoryNameFa: getCategoryById(r.categoryId)?.nameFa || 'خدمات',
      description: r.description || '',
      headerImageUrl: visual.imageUrl,
      presetThemeId: r.presetThemeId || 'consulting-glass',
      cities: Array.from(new Set(r.branches.map((b) => b.city).filter(Boolean))),
      branchCount: r.branches.length,
      staffCount: r.members.length,
      serviceCount: r.services.length,
      minPriceToman: prices.length > 0 ? Math.min(...prices) : 0,
      createdAt: r.createdAt.toISOString(),
    }
  })
}

export async function listAllBusinessesForSuperAdmin(): Promise<
  Array<
    BusinessRecord & {
      categoryNameFa: string
      branchCount: number
      staffCount: number
      serviceCount: number
    }
  >
> {
  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const list: Array<
      BusinessRecord & {
        categoryNameFa: string
        branchCount: number
        staffCount: number
        serviceCount: number
      }
    > = []

    for (const biz of Array.from(state.businesses.values())) {
      const branches = Array.from(state.branches.values()).filter((b) => b.businessId === biz.id)
      const staff = Array.from(state.members.values()).filter((m) => m.businessId === biz.id)
      const services = await listServicesForHostAndBusinesses(biz.ownerId, [biz.id])
      list.push({
        ...biz,
        categoryNameFa: getCategoryById(biz.categoryId)?.nameFa || 'سایر',
        branchCount: branches.length,
        staffCount: staff.length,
        serviceCount: services.filter((s) => s.businessId === biz.id).length,
      })
    }
    return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }

  const rows = await prisma.business.findMany({
    include: {
      _count: { select: { branches: true, members: true, services: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return rows.map((r) => ({
    id: r.id,
    ownerId: r.ownerId,
    name: r.name,
    slug: r.slug,
    categoryId: r.categoryId || 'salon',
    description: r.description || '',
    headerType: r.headerType as HeaderTypeValue,
    headerImageUrl: r.headerImageUrl,
    presetThemeId: r.presetThemeId || 'consulting-glass',
    logoUrl: r.logoUrl,
    isPublic: r.isPublic,
    status: r.status as BusinessStatusValue,
    requiresApprovalDefault: r.requiresApprovalDefault,
    allowCashPayment: r.allowCashPayment,
    allowOnlinePayment: r.allowOnlinePayment,
    platformFeeRateBps: r.platformFeeRateBps,
    platformFeeExpiresAt: r.platformFeeExpiresAt,
    platformFeeNote: r.platformFeeNote,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    categoryNameFa: getCategoryById(r.categoryId)?.nameFa || 'سایر',
    branchCount: r._count.branches,
    staffCount: r._count.members,
    serviceCount: r._count.services,
  }))
}

export async function moderateBusinessBySuperAdmin(
  businessId: string,
  patch: Partial<{
    isPublic: boolean
    status: BusinessStatusValue
    platformFeeRateBps: number
    platformFeeExpiresAt: Date | null
    platformFeeNote: string | null
  }>,
): Promise<BusinessRecord | null> {
  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const existing = state.businesses.get(businessId)
    if (!existing) return null
    const updated: BusinessRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    }
    state.businesses.set(businessId, updated)
    return updated
  }

  const row = await prisma.business.update({
    where: { id: businessId },
    data: patch,
  })
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    slug: row.slug,
    categoryId: row.categoryId || 'salon',
    description: row.description || '',
    headerType: row.headerType as HeaderTypeValue,
    headerImageUrl: row.headerImageUrl,
    presetThemeId: row.presetThemeId || 'consulting-glass',
    logoUrl: row.logoUrl,
    isPublic: row.isPublic,
    status: row.status as BusinessStatusValue,
    requiresApprovalDefault: row.requiresApprovalDefault,
    allowCashPayment: row.allowCashPayment,
    allowOnlinePayment: row.allowOnlinePayment,
    platformFeeRateBps: row.platformFeeRateBps,
    platformFeeExpiresAt: row.platformFeeExpiresAt,
    platformFeeNote: row.platformFeeNote,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function bulkUpdateEarlyBusinessFeePolicy(params: {
  limit: number
  platformFeeRateBps: number
  platformFeeExpiresAt: Date | null
  platformFeeNote?: string | null
}): Promise<{ updatedCount: number; businessIds: string[] }> {
  const maxCount = Math.min(Math.max(Math.round(params.limit), 1), 500)
  const cleanBps = Math.min(Math.max(Math.round(params.platformFeeRateBps), 0), 1000)
  const noteVal = params.platformFeeNote?.trim() || null

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const earliest = Array.from(state.businesses.values())
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, maxCount)
    const now = new Date()
    for (const biz of earliest) {
      state.businesses.set(biz.id, {
        ...biz,
        platformFeeRateBps: cleanBps,
        platformFeeExpiresAt: params.platformFeeExpiresAt,
        platformFeeNote: noteVal,
        updatedAt: now,
      })
    }
    return {
      updatedCount: earliest.length,
      businessIds: earliest.map((b) => b.id),
    }
  }

  const earliest = await prisma.business.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: maxCount,
    select: { id: true },
  })
  const ids = earliest.map((b) => b.id)
  if (ids.length === 0) return { updatedCount: 0, businessIds: [] }

  await prisma.business.updateMany({
    where: { id: { in: ids } },
    data: {
      platformFeeRateBps: cleanBps,
      platformFeeExpiresAt: params.platformFeeExpiresAt,
      platformFeeNote: noteVal,
    },
  })

  return { updatedCount: ids.length, businessIds: ids }
}

