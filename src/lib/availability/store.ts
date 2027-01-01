// src/lib/availability/store.ts
// In-memory weekly availability store (used when DATABASE_URL is not set).
// weekday: 0 = Saturday (Iranian week start) ... 6 = Friday.
// Supports both legacy hostId availability and P1 multi-staff (memberId / businessId) rules.

export interface AvailabilityRecord {
  id: string
  hostId: string
  businessId?: string | null
  branchId?: string | null
  memberId?: string | null
  weekday: number
  startTime: string // HH:MM
  endTime: string // HH:MM
  isActive: boolean
}

export type AvailabilityInput = {
  weekday: number
  startTime: string
  endTime: string
  isActive?: boolean
  businessId?: string | null
  branchId?: string | null
  memberId?: string | null
}

const globalForAvailability = globalThis as unknown as {
  __ttAvailabilityStore?: Map<string, AvailabilityRecord>
}

const store: Map<string, AvailabilityRecord> =
  globalForAvailability.__ttAvailabilityStore ??
  (globalForAvailability.__ttAvailabilityStore = new Map())

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidTime(value: string): boolean {
  return TIME_PATTERN.test(value)
}

export function isValidWeekday(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 6
}

export function listAvailability(hostId: string): AvailabilityRecord[] {
  return Array.from(store.values())
    .filter((r) => r.hostId === hostId && !r.memberId)
    .sort(
      (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
    )
}

export function listAvailabilityByMemberInMemory(memberId: string): AvailabilityRecord[] {
  return Array.from(store.values())
    .filter((r) => r.memberId === memberId)
    .sort(
      (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
    )
}

export function listAvailabilityByBusinessInMemory(businessId: string): AvailabilityRecord[] {
  return Array.from(store.values())
    .filter((r) => r.businessId === businessId)
    .sort(
      (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
    )
}

export function seedAvailabilityInMemory(record: AvailabilityRecord): void {
  if (!store.has(record.id)) {
    store.set(record.id, record)
  }
}

export function replaceMemberAvailabilityInMemory(
  hostId: string,
  businessId: string,
  memberId: string,
  rules: Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>,
): AvailabilityRecord[] {
  for (const [id, rec] of Array.from(store.entries())) {
    if (rec.memberId === memberId) {
      store.delete(id)
    }
  }
  const created: AvailabilityRecord[] = rules.map((r) => {
    const rec: AvailabilityRecord = {
      id: crypto.randomUUID(),
      hostId,
      businessId,
      memberId,
      weekday: r.weekday,
      startTime: r.startTime,
      endTime: r.endTime,
      isActive: r.isActive,
    }
    store.set(rec.id, rec)
    return rec
  })
  return created
}

export function addAvailability(
  hostId: string,
  record: AvailabilityInput,
): AvailabilityRecord {
  const created: AvailabilityRecord = {
    id: crypto.randomUUID(),
    hostId,
    businessId: record.businessId ?? null,
    branchId: record.branchId ?? null,
    memberId: record.memberId ?? null,
    weekday: record.weekday,
    startTime: record.startTime,
    endTime: record.endTime,
    isActive: record.isActive ?? true,
  }
  store.set(created.id, created)
  return created
}

export function updateAvailability(
  hostId: string,
  id: string,
  patch: Partial<Pick<AvailabilityRecord, 'startTime' | 'endTime' | 'isActive'>>,
  canBusinessEdit = false,
): AvailabilityRecord | null {
  const existing = store.get(id)
  if (!existing || (existing.hostId !== hostId && !canBusinessEdit)) return null
  const next = { ...existing, ...patch }
  store.set(id, next)
  return next
}

export function removeAvailability(
  hostId: string,
  id: string,
  canBusinessEdit = false,
): boolean {
  const existing = store.get(id)
  if (!existing || (existing.hostId !== hostId && !canBusinessEdit)) return false
  return store.delete(id)
}

export function clearAvailabilityStore(): void {
  store.clear()
}
