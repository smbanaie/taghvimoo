// src/lib/analytics/tracking.ts
// Tracks user searches, business clicks, views, list saves, and booking starts
// to power recent history and personalized recommendations on Vaght.Me.
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getTenantMemState } from '@/lib/tenants/store'
import { getCategoryById, resolveHeaderVisual } from '@/lib/tenants/presets'
import { listServicesForHost } from '@/lib/event-types/repository'
import type { HeaderTypeValue, PublicBusinessCard } from '@/lib/tenants/types'

export type ActivityEventTypeValue =
  | 'SEARCH'
  | 'BUSINESS_CLICK'
  | 'BUSINESS_VIEW'
  | 'LIST_ADD'
  | 'LIST_REMOVE'
  | 'BOOKING_INITIATED'

export interface ActivityEventRecord {
  id: string
  userId: string | null
  visitorId: string | null
  eventType: ActivityEventTypeValue
  businessId: string | null
  query: string | null
  city: string | null
  categoryId: string | null
  metadata: Record<string, unknown> | null
  createdAt: Date
}

export interface RecentSearchItem {
  query: string
  city: string | null
  categoryId: string | null
  categoryNameFa: string | null
  createdAt: string
}

export interface CustomerInsightsPayload {
  recentSearches: RecentSearchItem[]
  recentlyViewed: PublicBusinessCard[]
  recommended: PublicBusinessCard[]
  stats: {
    searchesCount: number
    clicksCount: number
    viewsCount: number
  }
}

const MAX_MEM_EVENTS = 2500

const g = globalThis as unknown as { __vaghtMeActivityEvents?: ActivityEventRecord[] }

function getMemEvents(): ActivityEventRecord[] {
  if (!g.__vaghtMeActivityEvents) {
    g.__vaghtMeActivityEvents = []
  }
  return g.__vaghtMeActivityEvents
}

export function clearActivityEventsMemory(): void {
  g.__vaghtMeActivityEvents = []
}

function sanitizeShortText(value: string | null | undefined, max = 120): string | null {
  if (!value) return null
  const clean = value.trim().slice(0, max)
  return clean.length > 0 ? clean : null
}

export async function recordActivityEvent(params: {
  userId?: string | null
  visitorId?: string | null
  eventType: ActivityEventTypeValue
  businessId?: string | null
  query?: string | null
  city?: string | null
  categoryId?: string | null
  metadata?: Record<string, unknown> | null
}): Promise<ActivityEventRecord> {
  const cleanQuery = sanitizeShortText(params.query, 100)
  const cleanCity = sanitizeShortText(params.city, 60)
  const cleanCategory = sanitizeShortText(params.categoryId, 60)
  const cleanBusinessId = sanitizeShortText(params.businessId, 100)
  const cleanVisitorId = sanitizeShortText(params.visitorId, 100)

  if (!(await isDatabaseReady())) {
    const events = getMemEvents()
    const entry: ActivityEventRecord = {
      id: randomUUID(),
      userId: params.userId ?? null,
      visitorId: cleanVisitorId,
      eventType: params.eventType,
      businessId: cleanBusinessId,
      query: cleanQuery,
      city: cleanCity,
      categoryId: cleanCategory,
      metadata: params.metadata ?? null,
      createdAt: new Date(),
    }
    events.push(entry)
    if (events.length > MAX_MEM_EVENTS) {
      events.splice(0, events.length - MAX_MEM_EVENTS)
    }
    return entry
  }

  const row = await prisma.userActivityEvent.create({
    data: {
      userId: params.userId ?? null,
      visitorId: cleanVisitorId,
      eventType: params.eventType,
      businessId: cleanBusinessId,
      query: cleanQuery,
      city: cleanCity,
      categoryId: cleanCategory,
      metadataJson: (params.metadata ?? undefined) as object | undefined,
    },
  })

  return {
    id: row.id,
    userId: row.userId,
    visitorId: row.visitorId,
    eventType: row.eventType as ActivityEventTypeValue,
    businessId: row.businessId,
    query: row.query,
    city: row.city,
    categoryId: row.categoryId,
    metadata: (row.metadataJson as Record<string, unknown> | null) ?? null,
    createdAt: row.createdAt,
  }
}

async function hydratePublicCards(ids: string[]): Promise<PublicBusinessCard[]> {
  if (ids.length === 0) return []
  const uniqueIds = Array.from(new Set(ids))

  if (!(await isDatabaseReady())) {
    const state = getTenantMemState()
    const result: PublicBusinessCard[] = []
    for (const id of uniqueIds) {
      const biz = state.businesses.get(id)
      if (!biz || !biz.isPublic || biz.status !== 'ACTIVE') continue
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
      result.push({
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
    return result
  }

  const rows = await prisma.business.findMany({
    where: { id: { in: uniqueIds }, isPublic: true, status: 'ACTIVE' },
    include: {
      branches: { where: { isActive: true }, select: { city: true } },
      members: { where: { isActive: true, isBookable: true }, select: { id: true } },
      services: { where: { isActive: true }, select: { priceToman: true } },
    },
  })

  const map = new Map<string, PublicBusinessCard>()
  for (const r of rows) {
    const visual = resolveHeaderVisual({
      headerType: r.headerType as HeaderTypeValue,
      headerImageUrl: r.headerImageUrl,
      presetThemeId: r.presetThemeId,
      categoryId: r.categoryId,
    })
    const prices = r.services.map((s) => s.priceToman).filter((p) => p > 0)
    map.set(r.id, {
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
    })
  }
  return uniqueIds.map((id) => map.get(id)).filter((c): c is PublicBusinessCard => Boolean(c))
}

export async function getCustomerInsights(params: {
  userId?: string | null
  visitorId?: string | null
  excludeBusinessIds?: string[]
}): Promise<CustomerInsightsPayload> {
  const excluded = new Set(params.excludeBusinessIds ?? [])

  let events: ActivityEventRecord[] = []
  let allPublicCards: PublicBusinessCard[] = []

  if (!(await isDatabaseReady())) {
    events = getMemEvents()
      .filter((e) => {
        if (params.userId && e.userId === params.userId) return true
        if (params.visitorId && e.visitorId === params.visitorId) return true
        return false
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 200)

    const publicIds = Array.from(getTenantMemState().businesses.values())
      .filter((b) => b.isPublic && b.status === 'ACTIVE')
      .map((b) => b.id)
    allPublicCards = await hydratePublicCards(publicIds)
  } else {
    const orFilters = [
      ...(params.userId ? [{ userId: params.userId }] : []),
      ...(params.visitorId ? [{ visitorId: params.visitorId }] : []),
    ]
    if (orFilters.length > 0) {
      const rows = await prisma.userActivityEvent.findMany({
        where: { OR: orFilters },
        orderBy: { createdAt: 'desc' },
        take: 200,
      })
      events = rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        visitorId: r.visitorId,
        eventType: r.eventType as ActivityEventTypeValue,
        businessId: r.businessId,
        query: r.query,
        city: r.city,
        categoryId: r.categoryId,
        metadata: (r.metadataJson as Record<string, unknown> | null) ?? null,
        createdAt: r.createdAt,
      }))
    }
    const pubRows = await prisma.business.findMany({
      where: { isPublic: true, status: 'ACTIVE' },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
      take: 24,
    })
    allPublicCards = await hydratePublicCards(pubRows.map((r) => r.id))
  }

  const searchesSeen = new Set<string>()
  const recentSearches: RecentSearchItem[] = []
  const viewedIds: string[] = []
  const categoryScore = new Map<string, number>()
  const cityScore = new Map<string, number>()

  let searchesCount = 0
  let clicksCount = 0
  let viewsCount = 0

  for (const ev of events) {
    if (ev.eventType === 'SEARCH') {
      searchesCount += 1
      if (ev.categoryId) {
        categoryScore.set(ev.categoryId, (categoryScore.get(ev.categoryId) ?? 0) + 2)
      }
      if (ev.city) {
        cityScore.set(ev.city, (cityScore.get(ev.city) ?? 0) + 2)
      }
      const key = `${ev.query || ''}|${ev.city || ''}|${ev.categoryId || ''}`.toLowerCase()
      if ((ev.query || ev.city || ev.categoryId) && !searchesSeen.has(key) && recentSearches.length < 6) {
        searchesSeen.add(key)
        recentSearches.push({
          query: ev.query || '',
          city: ev.city,
          categoryId: ev.categoryId,
          categoryNameFa: ev.categoryId ? getCategoryById(ev.categoryId)?.nameFa || null : null,
          createdAt: ev.createdAt.toISOString(),
        })
      }
    } else if (ev.eventType === 'BUSINESS_CLICK') {
      clicksCount += 1
      if (ev.businessId && !viewedIds.includes(ev.businessId)) viewedIds.push(ev.businessId)
      if (ev.categoryId) {
        categoryScore.set(ev.categoryId, (categoryScore.get(ev.categoryId) ?? 0) + 3)
      }
    } else if (ev.eventType === 'BUSINESS_VIEW') {
      viewsCount += 1
      if (ev.businessId && !viewedIds.includes(ev.businessId)) viewedIds.push(ev.businessId)
      if (ev.categoryId) {
        categoryScore.set(ev.categoryId, (categoryScore.get(ev.categoryId) ?? 0) + 2)
      }
    } else if (ev.eventType === 'LIST_ADD' || ev.eventType === 'BOOKING_INITIATED') {
      if (ev.categoryId) {
        categoryScore.set(ev.categoryId, (categoryScore.get(ev.categoryId) ?? 0) + 4)
      }
    }
  }

  const cardById = new Map(allPublicCards.map((c) => [c.id, c]))
  const recentlyViewed = viewedIds
    .map((id) => cardById.get(id))
    .filter((c): c is PublicBusinessCard => Boolean(c))
    .slice(0, 6)

  const scored = allPublicCards
    .filter((c) => !excluded.has(c.id))
    .map((card) => {
      let score = categoryScore.get(card.categoryId) ?? 0
      for (const city of card.cities) {
        score += cityScore.get(city) ?? 0
      }
      if (viewedIds.includes(card.id)) score += 1
      return { card, score }
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return b.card.createdAt.localeCompare(a.card.createdAt)
    })

  const recommended = scored.slice(0, 4).map((s) => s.card)

  return {
    recentSearches,
    recentlyViewed,
    recommended,
    stats: {
      searchesCount,
      clicksCount,
      viewsCount,
    },
  }
}
