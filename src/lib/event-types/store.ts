// src/lib/event-types/store.ts
// In-memory service (event type) store used when DATABASE_URL is absent.
// Pinned to globalThis so route handlers share one store in dev.

import type { ServiceKindValue } from '@/lib/tenants/types'

export interface ServiceRecord {
  id: string
  hostId: string
  businessId?: string | null
  branchId?: string | null
  serviceKind: ServiceKindValue
  title: string
  titleFa: string
  description: string
  duration: number
  bufferBeforeMin: number
  bufferAfterMin: number
  capacity: number
  priceToman: number
  requiresApproval: boolean
  allowCash: boolean
  allowOnline: boolean
  isActive: boolean
  bookingMinLead: number
  meetingUrl?: string | null
  depositPercent?: number
  createdAt: Date
}

export interface ServiceInput {
  title: string
  titleFa?: string
  description?: string
  duration: number
  isActive?: boolean
  bookingMinLead?: number
  businessId?: string | null
  branchId?: string | null
  serviceKind?: ServiceKindValue
  bufferBeforeMin?: number
  bufferAfterMin?: number
  capacity?: number
  priceToman?: number
  requiresApproval?: boolean
  allowCash?: boolean
  allowOnline?: boolean
  meetingUrl?: string | null
  depositPercent?: number
}

const globalForServices = globalThis as unknown as {
  __ttServiceStore?: Map<string, ServiceRecord>
  __ttSeededHosts?: Set<string>
}

const store: Map<string, ServiceRecord> =
  globalForServices.__ttServiceStore ??
  (globalForServices.__ttServiceStore = new Map())

const seededHosts: Set<string> =
  globalForServices.__ttSeededHosts ??
  (globalForServices.__ttSeededHosts = new Set())

function ensureDefaultServicesForHost(hostId: string): void {
  if (seededHosts.has(hostId)) return
  seededHosts.add(hostId)

  const idPrefix = hostId === 'demo-host' ? '' : `${hostId}:`
  const defaults: Array<Omit<ServiceRecord, 'hostId' | 'createdAt'>> = [
    {
      id: `${idPrefix}consultation`,
      businessId: null,
      branchId: null,
      serviceKind: 'APPOINTMENT',
      title: 'Consultation',
      titleFa: 'مشاوره',
      description: 'جلسه مشاوره ۳۰ دقیقه‌ای',
      duration: 30,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
      capacity: 1,
      priceToman: 0,
      requiresApproval: false,
      allowCash: true,
      allowOnline: true,
      isActive: true,
      bookingMinLead: 60,
    },
    {
      id: `${idPrefix}followup`,
      businessId: null,
      branchId: null,
      serviceKind: 'APPOINTMENT',
      title: 'Follow-up',
      titleFa: 'پیگیری',
      description: 'جلسه پیگیری ۱۵ دقیقه‌ای',
      duration: 15,
      bufferBeforeMin: 0,
      bufferAfterMin: 0,
      capacity: 1,
      priceToman: 0,
      requiresApproval: false,
      allowCash: true,
      allowOnline: true,
      isActive: true,
      bookingMinLead: 30,
    },
  ]

  for (const item of defaults) {
    if (!store.has(item.id)) {
      store.set(item.id, { ...item, hostId, createdAt: new Date() })
    }
  }
}

export function registerSeededServiceInMemory(record: ServiceRecord): void {
  if (!store.has(record.id)) {
    store.set(record.id, record)
  }
}

export function listServicesInMemory(
  hostId: string,
  businessId?: string | null,
): ServiceRecord[] {
  if (businessId) {
    return Array.from(store.values())
      .filter((s) => s.businessId === businessId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  }
  ensureDefaultServicesForHost(hostId)
  return Array.from(store.values())
    .filter((s) => s.hostId === hostId && !s.businessId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
}

export function listAllServicesForHostOrBusinessesInMemory(
  hostId: string,
  businessIds: string[],
): ServiceRecord[] {
  ensureDefaultServicesForHost(hostId)
  const bSet = new Set(businessIds)
  return Array.from(store.values())
    .filter((s) => s.hostId === hostId || (s.businessId ? bSet.has(s.businessId) : false))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
}

export function getServiceInMemory(id: string): ServiceRecord | null {
  return store.get(id) ?? null
}

export function createServiceInMemory(
  hostId: string,
  input: ServiceInput,
): ServiceRecord {
  if (!input.businessId) {
    ensureDefaultServicesForHost(hostId)
  }
  const record: ServiceRecord = {
    id: crypto.randomUUID(),
    hostId,
    businessId: input.businessId ?? null,
    branchId: input.branchId ?? null,
    serviceKind: input.serviceKind ?? 'APPOINTMENT',
    title: input.title,
    titleFa: input.titleFa || input.title,
    description: input.description || '',
    duration: input.duration,
    bufferBeforeMin: input.bufferBeforeMin ?? 0,
    bufferAfterMin: input.bufferAfterMin ?? 0,
    capacity: input.capacity ?? 1,
    priceToman: input.priceToman ?? 0,
    requiresApproval: input.requiresApproval ?? false,
    allowCash: input.allowCash ?? true,
    allowOnline: input.allowOnline ?? true,
    isActive: input.isActive ?? true,
    bookingMinLead: input.bookingMinLead ?? 60,
    meetingUrl: input.meetingUrl ?? null,
    depositPercent: input.depositPercent ?? 0,
    createdAt: new Date(),
  }
  store.set(record.id, record)
  return record
}

export function updateServiceInMemory(
  hostId: string,
  id: string,
  patch: Partial<ServiceInput>,
  allowBusinessOverride = false,
): ServiceRecord | null {
  const existing = store.get(id)
  if (!existing || (!allowBusinessOverride && existing.hostId !== hostId)) return null

  const updated: ServiceRecord = {
    ...existing,
    ...patch,
    titleFa: patch.titleFa ?? (patch.title ? patch.title : existing.titleFa),
  }
  store.set(id, updated)
  return updated
}

export function deleteServiceInMemory(
  hostId: string,
  id: string,
  allowBusinessOverride = false,
): boolean {
  const existing = store.get(id)
  if (!existing || (!allowBusinessOverride && existing.hostId !== hostId)) return false
  return store.delete(id)
}
