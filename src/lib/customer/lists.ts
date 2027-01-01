// src/lib/customer/lists.ts
// Dual PostgreSQL / globalThis in-memory repository for customer business lists
// (immutable default favorites list + custom user lists) with auto-add on booking.
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getTenantMemState } from '@/lib/tenants/store'
import { getCategoryById, resolveHeaderVisual } from '@/lib/tenants/presets'
import { listServicesForHost } from '@/lib/event-types/repository'
import type { HeaderTypeValue } from '@/lib/tenants/types'

export const DEFAULT_LIST_NAME = 'علاقه‌مندی‌های من'
export const DEFAULT_LIST_DESCRIPTION = 'کسب‌وکارهایی که رزرو کرده‌اید یا به‌صورت پیش‌فرض ذخیره کرده‌اید.'

export interface CustomerListRecord {
  id: string
  userId: string
  name: string
  isDefault: boolean
  description: string | null
  colorTag: string | null
  sortOrder: number
  createdAt: Date
  updatedAt: Date
}

export interface CustomerListItemRecord {
  id: string
  listId: string
  businessId: string
  note: string | null
  source: 'MANUAL' | 'AUTO_BOOKING'
  lastBookedAt: Date | null
  lastBookedServiceTitle: string | null
  bookingCount: number
  createdAt: Date
  updatedAt: Date
}

export interface HydratedListItem {
  id: string
  listId: string
  businessId: string
  note: string | null
  source: 'MANUAL' | 'AUTO_BOOKING'
  lastBookedAt: string | null
  lastBookedServiceTitle: string | null
  bookingCount: number
  createdAt: string
  business: {
    id: string
    name: string
    slug: string
    categoryId: string
    categoryNameFa: string
    description: string
    headerImageUrl: string | null
    cities: string[]
    branchCount: number
    staffCount: number
    serviceCount: number
    minPriceToman: number
    isPublic: boolean
  }
}

export interface HydratedCustomerList {
  id: string
  name: string
  isDefault: boolean
  description: string | null
  colorTag: string | null
  sortOrder: number
  itemCount: number
  createdAt: string
  updatedAt: string
  items: HydratedListItem[]
}

interface ListsMemState {
  lists: Map<string, CustomerListRecord>
  items: Map<string, CustomerListItemRecord>
  seededUsers: Set<string>
}

const g = globalThis as unknown as { __vaghtMeCustomerLists?: ListsMemState }

function getMemState(): ListsMemState {
  if (!g.__vaghtMeCustomerLists) {
    g.__vaghtMeCustomerLists = {
      lists: new Map(),
      items: new Map(),
      seededUsers: new Set(),
    }
  }
  return g.__vaghtMeCustomerLists
}

export function clearCustomerListsMemory(): void {
  g.__vaghtMeCustomerLists = {
    lists: new Map(),
    items: new Map(),
    seededUsers: new Set(),
  }
}

function seedDemoCustomerListsInMemory(userId: string): void {
  const mem = getMemState()
  if (mem.seededUsers.has(userId)) return
  mem.seededUsers.add(userId)

  // Only enrich demo customer Sara so her first login feels immediately useful.
  if (userId !== 'seed-customer-sara') return

  const tenantState = getTenantMemState()
  const now = new Date()
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000)

  const defaultId = `list-default-${userId}`
  if (!mem.lists.has(defaultId)) {
    mem.lists.set(defaultId, {
      id: defaultId,
      userId,
      name: DEFAULT_LIST_NAME,
      isDefault: true,
      description: DEFAULT_LIST_DESCRIPTION,
      colorTag: '#2563EB',
      sortOrder: 0,
      createdAt: daysAgo(30),
      updatedAt: daysAgo(1),
    })
  }

  const healthListId = `list-health-${userId}`
  const beautyListId = `list-beauty-${userId}`
  if (!mem.lists.has(healthListId)) {
    mem.lists.set(healthListId, {
      id: healthListId,
      userId,
      name: 'پزشکی و تندرستی',
      isDefault: false,
      description: 'کلینیک‌ها و کلاس‌های ورزشی هفتگی من',
      colorTag: '#059669',
      sortOrder: 1,
      createdAt: daysAgo(20),
      updatedAt: daysAgo(2),
    })
  }
  if (!mem.lists.has(beautyListId)) {
    mem.lists.set(beautyListId, {
      id: beautyListId,
      userId,
      name: 'زیبایی و مراقبت',
      isDefault: false,
      description: 'سالن‌های منتخب برای نوبت‌های ماهانه',
      colorTag: '#D97706',
      sortOrder: 2,
      createdAt: daysAgo(15),
      updatedAt: daysAgo(3),
    })
  }

  const seedItems: Array<{
    listId: string
    businessId: string
    source: 'MANUAL' | 'AUTO_BOOKING'
    lastBookedAt: Date | null
    lastBookedServiceTitle: string | null
    bookingCount: number
    note: string | null
  }> = [
    {
      listId: defaultId,
      businessId: 'biz-salon-fereshteh',
      source: 'AUTO_BOOKING',
      lastBookedAt: daysAgo(4),
      lastBookedServiceTitle: 'اصلاح کلاسیک و استایل',
      bookingCount: 3,
      note: 'نوبت آخر با آرش بسیار عالی بود.',
    },
    {
      listId: defaultId,
      businessId: 'biz-dental-rad',
      source: 'AUTO_BOOKING',
      lastBookedAt: daysAgo(12),
      lastBookedServiceTitle: 'چکاپ و جرم‌گیری تخصصی',
      bookingCount: 2,
      note: 'یادآوری چکاپ شش‌ماهه.',
    },
    {
      listId: defaultId,
      businessId: 'biz-gym-oxygen',
      source: 'AUTO_BOOKING',
      lastBookedAt: daysAgo(2),
      lastBookedServiceTitle: 'کلاس گروهی پیلاتس',
      bookingCount: 6,
      note: 'سانس عصر دوشنبه و چهارشنبه.',
    },
    {
      listId: defaultId,
      businessId: 'biz-salon-niavaran',
      source: 'MANUAL',
      lastBookedAt: null,
      lastBookedServiceTitle: null,
      bookingCount: 0,
      note: 'برای پکیج مراقبت ماه آینده.',
    },
    {
      listId: defaultId,
      businessId: 'biz-consulting-sepahram',
      source: 'MANUAL',
      lastBookedAt: null,
      lastBookedServiceTitle: null,
      bookingCount: 0,
      note: 'مشاورهٔ تیم داده.',
    },
    {
      listId: healthListId,
      businessId: 'biz-dental-rad',
      source: 'MANUAL',
      lastBookedAt: daysAgo(12),
      lastBookedServiceTitle: 'چکاپ و جرم‌گیری تخصصی',
      bookingCount: 2,
      note: null,
    },
    {
      listId: healthListId,
      businessId: 'biz-gym-oxygen',
      source: 'MANUAL',
      lastBookedAt: daysAgo(2),
      lastBookedServiceTitle: 'کلاس گروهی پیلاتس',
      bookingCount: 6,
      note: null,
    },
    {
      listId: beautyListId,
      businessId: 'biz-salon-fereshteh',
      source: 'MANUAL',
      lastBookedAt: daysAgo(4),
      lastBookedServiceTitle: 'اصلاح کلاسیک و استایل',
      bookingCount: 3,
      note: null,
    },
    {
      listId: beautyListId,
      businessId: 'biz-salon-niavaran',
      source: 'MANUAL',
      lastBookedAt: null,
      lastBookedServiceTitle: null,
      bookingCount: 0,
      note: null,
    },
  ]

  for (const s of seedItems) {
    if (!tenantState.businesses.has(s.businessId)) continue
    const id = `listitem-${s.listId}-${s.businessId}`
    mem.items.set(id, {
      id,
      listId: s.listId,
      businessId: s.businessId,
      note: s.note,
      source: s.source,
      lastBookedAt: s.lastBookedAt,
      lastBookedServiceTitle: s.lastBookedServiceTitle,
      bookingCount: s.bookingCount,
      createdAt: s.lastBookedAt ?? daysAgo(7),
      updatedAt: s.lastBookedAt ?? daysAgo(7),
    })
  }
}

export async function ensureDefaultUserList(userId: string): Promise<CustomerListRecord> {
  if (!(await isDatabaseReady())) {
    seedDemoCustomerListsInMemory(userId)
    const mem = getMemState()
    const existing = Array.from(mem.lists.values()).find(
      (l) => l.userId === userId && l.isDefault,
    )
    if (existing) return existing
    const now = new Date()
    const created: CustomerListRecord = {
      id: randomUUID(),
      userId,
      name: DEFAULT_LIST_NAME,
      isDefault: true,
      description: DEFAULT_LIST_DESCRIPTION,
      colorTag: '#2563EB',
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    }
    mem.lists.set(created.id, created)
    return created
  }

  const existing = await prisma.userBusinessList.findFirst({
    where: { userId, isDefault: true },
  })
  if (existing) return existing

  const byName = await prisma.userBusinessList.findUnique({
    where: { userId_name: { userId, name: DEFAULT_LIST_NAME } },
  })
  if (byName) {
    return prisma.userBusinessList.update({
      where: { id: byName.id },
      data: { isDefault: true },
    })
  }

  return prisma.userBusinessList.create({
    data: {
      userId,
      name: DEFAULT_LIST_NAME,
      isDefault: true,
      description: DEFAULT_LIST_DESCRIPTION,
      colorTag: '#2563EB',
      sortOrder: 0,
    },
  })
}

async function hydrateBusinessSummaryInMemory(
  businessId: string,
): Promise<HydratedListItem['business'] | null> {
  const state = getTenantMemState()
  const biz = state.businesses.get(businessId)
  if (!biz || biz.status !== 'ACTIVE') return null
  const branches = Array.from(state.branches.values()).filter(
    (br) => br.businessId === biz.id && br.isActive,
  )
  const cities = Array.from(new Set(branches.map((br) => br.city).filter(Boolean)))
  const staff = Array.from(state.members.values()).filter(
    (m) => m.businessId === biz.id && m.isActive && m.isBookable,
  )
  const services = (await listServicesForHost(biz.ownerId, biz.id)).filter((s) => s.isActive)
  const prices = services.map((s) => s.priceToman).filter((p) => p > 0)
  const visual = resolveHeaderVisual(biz)

  return {
    id: biz.id,
    name: biz.name,
    slug: biz.slug,
    categoryId: biz.categoryId,
    categoryNameFa: getCategoryById(biz.categoryId)?.nameFa || 'خدمات',
    description: biz.description,
    headerImageUrl: visual.imageUrl,
    cities,
    branchCount: branches.length,
    staffCount: staff.length,
    serviceCount: services.length,
    minPriceToman: prices.length > 0 ? Math.min(...prices) : 0,
    isPublic: biz.isPublic,
  }
}

export async function listUserBusinessLists(userId: string): Promise<HydratedCustomerList[]> {
  await ensureDefaultUserList(userId)

  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    const lists = Array.from(mem.lists.values())
      .filter((l) => l.userId === userId)
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
        return a.createdAt.getTime() - b.createdAt.getTime()
      })

    const result: HydratedCustomerList[] = []
    for (const list of lists) {
      const rawItems = Array.from(mem.items.values())
        .filter((it) => it.listId === list.id)
        .sort((a, b) => {
          const at = a.lastBookedAt?.getTime() ?? a.createdAt.getTime()
          const bt = b.lastBookedAt?.getTime() ?? b.createdAt.getTime()
          return bt - at
        })

      const items: HydratedListItem[] = []
      for (const it of rawItems) {
        const business = await hydrateBusinessSummaryInMemory(it.businessId)
        if (!business) continue
        items.push({
          id: it.id,
          listId: it.listId,
          businessId: it.businessId,
          note: it.note,
          source: it.source,
          lastBookedAt: it.lastBookedAt ? it.lastBookedAt.toISOString() : null,
          lastBookedServiceTitle: it.lastBookedServiceTitle,
          bookingCount: it.bookingCount,
          createdAt: it.createdAt.toISOString(),
          business,
        })
      }

      result.push({
        id: list.id,
        name: list.name,
        isDefault: list.isDefault,
        description: list.description,
        colorTag: list.colorTag,
        sortOrder: list.sortOrder,
        itemCount: items.length,
        createdAt: list.createdAt.toISOString(),
        updatedAt: list.updatedAt.toISOString(),
        items,
      })
    }
    return result
  }

  const rows = await prisma.userBusinessList.findMany({
    where: { userId },
    orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      items: {
        orderBy: [{ lastBookedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          business: {
            include: {
              branches: { where: { isActive: true }, select: { city: true } },
              members: { where: { isActive: true, isBookable: true }, select: { id: true } },
              services: { where: { isActive: true }, select: { priceToman: true } },
            },
          },
        },
      },
    },
  })

  return rows.map((row) => {
    const items: HydratedListItem[] = row.items
      .filter((it) => it.business && it.business.status === 'ACTIVE')
      .map((it) => {
        const b = it.business
        const visual = resolveHeaderVisual({
          headerType: b.headerType as HeaderTypeValue,
          headerImageUrl: b.headerImageUrl,
          presetThemeId: b.presetThemeId,
          categoryId: b.categoryId,
        })
        const prices = b.services.map((s) => s.priceToman).filter((p) => p > 0)
        return {
          id: it.id,
          listId: it.listId,
          businessId: it.businessId,
          note: it.note,
          source: (it.source === 'AUTO_BOOKING' ? 'AUTO_BOOKING' : 'MANUAL') as
            | 'MANUAL'
            | 'AUTO_BOOKING',
          lastBookedAt: it.lastBookedAt ? it.lastBookedAt.toISOString() : null,
          lastBookedServiceTitle: it.lastBookedServiceTitle,
          bookingCount: it.bookingCount,
          createdAt: it.createdAt.toISOString(),
          business: {
            id: b.id,
            name: b.name,
            slug: b.slug,
            categoryId: b.categoryId || 'salon',
            categoryNameFa: getCategoryById(b.categoryId)?.nameFa || 'خدمات',
            description: b.description || '',
            headerImageUrl: visual.imageUrl,
            cities: Array.from(new Set(b.branches.map((br) => br.city).filter(Boolean))),
            branchCount: b.branches.length,
            staffCount: b.members.length,
            serviceCount: b.services.length,
            minPriceToman: prices.length > 0 ? Math.min(...prices) : 0,
            isPublic: b.isPublic,
          },
        }
      })

    return {
      id: row.id,
      name: row.name,
      isDefault: row.isDefault,
      description: row.description,
      colorTag: row.colorTag,
      sortOrder: row.sortOrder,
      itemCount: items.length,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      items,
    }
  })
}

export async function createCustomBusinessList(params: {
  userId: string
  name: string
  description?: string | null
  colorTag?: string | null
}): Promise<CustomerListRecord> {
  const cleanName = params.name.trim()
  if (!cleanName) throw new Error('نام لیست الزامی است.')
  if (cleanName.length > 48) throw new Error('نام لیست نمی‌تواند بیشتر از ۴۸ نویسه باشد.')

  await ensureDefaultUserList(params.userId)

  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    const dup = Array.from(mem.lists.values()).find(
      (l) => l.userId === params.userId && l.name.toLowerCase() === cleanName.toLowerCase(),
    )
    if (dup) throw new Error('لیستی با این نام از قبل وجود دارد.')

    const count = Array.from(mem.lists.values()).filter((l) => l.userId === params.userId).length
    const now = new Date()
    const created: CustomerListRecord = {
      id: randomUUID(),
      userId: params.userId,
      name: cleanName,
      isDefault: false,
      description: params.description?.trim() || null,
      colorTag: params.colorTag?.trim() || '#2563EB',
      sortOrder: count,
      createdAt: now,
      updatedAt: now,
    }
    mem.lists.set(created.id, created)
    return created
  }

  const existing = await prisma.userBusinessList.findUnique({
    where: { userId_name: { userId: params.userId, name: cleanName } },
  })
  if (existing) throw new Error('لیستی با این نام از قبل وجود دارد.')

  const count = await prisma.userBusinessList.count({ where: { userId: params.userId } })
  return prisma.userBusinessList.create({
    data: {
      userId: params.userId,
      name: cleanName,
      isDefault: false,
      description: params.description?.trim() || null,
      colorTag: params.colorTag?.trim() || '#2563EB',
      sortOrder: count,
    },
  })
}

export async function updateCustomBusinessList(params: {
  userId: string
  listId: string
  name?: string
  description?: string | null
  colorTag?: string | null
}): Promise<CustomerListRecord | null> {
  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    const list = mem.lists.get(params.listId)
    if (!list || list.userId !== params.userId) return null
    if (params.name !== undefined) {
      const nextName = params.name.trim()
      if (!nextName) throw new Error('نام لیست الزامی است.')
      const dup = Array.from(mem.lists.values()).find(
        (l) =>
          l.id !== list.id &&
          l.userId === params.userId &&
          l.name.toLowerCase() === nextName.toLowerCase(),
      )
      if (dup) throw new Error('لیستی با این نام از قبل وجود دارد.')
      list.name = nextName
    }
    if (params.description !== undefined) list.description = params.description?.trim() || null
    if (params.colorTag !== undefined) list.colorTag = params.colorTag?.trim() || null
    list.updatedAt = new Date()
    return list
  }

  const existing = await prisma.userBusinessList.findFirst({
    where: { id: params.listId, userId: params.userId },
  })
  if (!existing) return null

  return prisma.userBusinessList.update({
    where: { id: existing.id },
    data: {
      ...(params.name !== undefined ? { name: params.name.trim() } : {}),
      ...(params.description !== undefined
        ? { description: params.description?.trim() || null }
        : {}),
      ...(params.colorTag !== undefined ? { colorTag: params.colorTag?.trim() || null } : {}),
    },
  })
}

export async function deleteCustomBusinessList(params: {
  userId: string
  listId: string
}): Promise<{ deleted: boolean; reason?: string }> {
  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    const list = mem.lists.get(params.listId)
    if (!list || list.userId !== params.userId) return { deleted: false, reason: 'لیست یافت نشد.' }
    if (list.isDefault) return { deleted: false, reason: 'لیست پیش‌فرض قابل حذف نیست.' }
    for (const [itemId, item] of Array.from(mem.items.entries())) {
      if (item.listId === list.id) mem.items.delete(itemId)
    }
    mem.lists.delete(list.id)
    return { deleted: true }
  }

  const existing = await prisma.userBusinessList.findFirst({
    where: { id: params.listId, userId: params.userId },
  })
  if (!existing) return { deleted: false, reason: 'لیست یافت نشد.' }
  if (existing.isDefault) return { deleted: false, reason: 'لیست پیش‌فرض قابل حذف نیست.' }

  await prisma.userBusinessList.delete({ where: { id: existing.id } })
  return { deleted: true }
}

export async function addBusinessToList(params: {
  userId: string
  businessId: string
  listId?: string
  note?: string | null
  source?: 'MANUAL' | 'AUTO_BOOKING'
  lastBookedAt?: Date | null
  lastBookedServiceTitle?: string | null
  incrementBookingCount?: boolean
}): Promise<CustomerListItemRecord | null> {
  const defaultList = await ensureDefaultUserList(params.userId)
  const targetListId = params.listId || defaultList.id

  if (!(await isDatabaseReady())) {
    const tenantState = getTenantMemState()
    if (!tenantState.businesses.has(params.businessId)) return null
    const mem = getMemState()
    const list = mem.lists.get(targetListId)
    if (!list || list.userId !== params.userId) return null

    const existing = Array.from(mem.items.values()).find(
      (it) => it.listId === targetListId && it.businessId === params.businessId,
    )
    const now = new Date()
    if (existing) {
      if (params.note !== undefined) existing.note = params.note?.trim() || null
      if (params.lastBookedAt) existing.lastBookedAt = params.lastBookedAt
      if (params.lastBookedServiceTitle) {
        existing.lastBookedServiceTitle = params.lastBookedServiceTitle
      }
      if (params.incrementBookingCount) existing.bookingCount += 1
      existing.updatedAt = now
      list.updatedAt = now
      return existing
    }

    const created: CustomerListItemRecord = {
      id: randomUUID(),
      listId: targetListId,
      businessId: params.businessId,
      note: params.note?.trim() || null,
      source: params.source ?? 'MANUAL',
      lastBookedAt: params.lastBookedAt ?? null,
      lastBookedServiceTitle: params.lastBookedServiceTitle ?? null,
      bookingCount: params.incrementBookingCount ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    }
    mem.items.set(created.id, created)
    list.updatedAt = now
    return created
  }

  const list = await prisma.userBusinessList.findFirst({
    where: { id: targetListId, userId: params.userId },
  })
  if (!list) return null

  const biz = await prisma.business.findUnique({
    where: { id: params.businessId },
    select: { id: true },
  })
  if (!biz) return null

  const row = await prisma.userBusinessListItem.upsert({
    where: {
      listId_businessId: { listId: list.id, businessId: params.businessId },
    },
    create: {
      listId: list.id,
      businessId: params.businessId,
      note: params.note?.trim() || null,
      source: params.source ?? 'MANUAL',
      lastBookedAt: params.lastBookedAt ?? null,
      lastBookedServiceTitle: params.lastBookedServiceTitle ?? null,
      bookingCount: params.incrementBookingCount ? 1 : 0,
    },
    update: {
      ...(params.note !== undefined ? { note: params.note?.trim() || null } : {}),
      ...(params.lastBookedAt ? { lastBookedAt: params.lastBookedAt } : {}),
      ...(params.lastBookedServiceTitle
        ? { lastBookedServiceTitle: params.lastBookedServiceTitle }
        : {}),
      ...(params.incrementBookingCount ? { bookingCount: { increment: 1 } } : {}),
    },
  })

  return {
    id: row.id,
    listId: row.listId,
    businessId: row.businessId,
    note: row.note,
    source: row.source === 'AUTO_BOOKING' ? 'AUTO_BOOKING' : 'MANUAL',
    lastBookedAt: row.lastBookedAt,
    lastBookedServiceTitle: row.lastBookedServiceTitle,
    bookingCount: row.bookingCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function removeBusinessFromList(params: {
  userId: string
  businessId: string
  listId?: string
}): Promise<boolean> {
  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    if (params.listId) {
      const list = mem.lists.get(params.listId)
      if (!list || list.userId !== params.userId) return false
      for (const [id, item] of Array.from(mem.items.entries())) {
        if (item.listId === params.listId && item.businessId === params.businessId) {
          mem.items.delete(id)
          list.updatedAt = new Date()
          return true
        }
      }
      return false
    }
    const defaultList = await ensureDefaultUserList(params.userId)
    for (const [id, item] of Array.from(mem.items.entries())) {
      if (item.listId === defaultList.id && item.businessId === params.businessId) {
        mem.items.delete(id)
        return true
      }
    }
    return false
  }

  const targetListId =
    params.listId || (await ensureDefaultUserList(params.userId)).id
  const list = await prisma.userBusinessList.findFirst({
    where: { id: targetListId, userId: params.userId },
    select: { id: true },
  })
  if (!list) return false

  const res = await prisma.userBusinessListItem.deleteMany({
    where: { listId: list.id, businessId: params.businessId },
  })
  return res.count > 0
}

export async function getUserListIdsForBusiness(
  userId: string,
  businessId: string,
): Promise<string[]> {
  await ensureDefaultUserList(userId)

  if (!(await isDatabaseReady())) {
    const mem = getMemState()
    const userListIds = new Set(
      Array.from(mem.lists.values())
        .filter((l) => l.userId === userId)
        .map((l) => l.id),
    )
    return Array.from(mem.items.values())
      .filter((it) => userListIds.has(it.listId) && it.businessId === businessId)
      .map((it) => it.listId)
  }

  const rows = await prisma.userBusinessListItem.findMany({
    where: {
      businessId,
      list: { userId },
    },
    select: { listId: true },
  })
  return rows.map((r) => r.listId)
}

/**
 * Automatically saves a booked business to the customer's default list
 * and increments booking history metadata for instant re-booking.
 */
export async function autoAddBusinessToDefaultListOnBooking(params: {
  customerId?: string | null
  businessId?: string | null
  serviceTitle?: string | null
  bookedAt?: Date
}): Promise<void> {
  if (!params.customerId || !params.businessId) return
  try {
    await addBusinessToList({
      userId: params.customerId,
      businessId: params.businessId,
      source: 'AUTO_BOOKING',
      lastBookedAt: params.bookedAt ?? new Date(),
      lastBookedServiceTitle: params.serviceTitle ?? null,
      incrementBookingCount: true,
    })
  } catch (err) {
    console.warn('[lists] auto-add on booking failed:', err)
  }
}
