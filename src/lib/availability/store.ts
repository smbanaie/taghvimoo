// src/lib/availability/store.ts
// In-memory weekly availability store (used when DATABASE_URL is not set).
// weekday: 0 = Saturday (Iranian week start) ... 6 = Friday.
// Ranges are keyed by host account so each user only sees their own.
export interface AvailabilityRecord {
  id: string
  hostId: string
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
    .filter((r) => r.hostId === hostId)
    .sort(
      (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
    )
}

export function addAvailability(
  hostId: string,
  record: AvailabilityInput,
): AvailabilityRecord {
  const created: AvailabilityRecord = {
    id: crypto.randomUUID(),
    hostId,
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
): AvailabilityRecord | null {
  const existing = store.get(id)
  if (!existing || existing.hostId !== hostId) return null
  const next = { ...existing, ...patch }
  store.set(id, next)
  return next
}

export function removeAvailability(hostId: string, id: string): boolean {
  const existing = store.get(id)
  if (!existing || existing.hostId !== hostId) return false
  return store.delete(id)
}

export function clearAvailabilityStore(): void {
  store.clear()
}
