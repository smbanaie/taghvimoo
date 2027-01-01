// src/lib/bookings/store.ts
// In-memory booking store shared by the booking API routes.
// Route handlers are bundled separately in dev, so the store is pinned to
// globalThis to guarantee one store per server process.

import type { RescheduleRequestRecord } from '@/lib/tenants/types'
import { buildDemoBookings } from './demo-seed'

export interface IntakeAnswerItem {
  fieldId: string
  key: string
  labelFa: string
  value: string | string[] | boolean | number
}

export type BookingPaymentMethod = 'ONLINE' | 'CASH' | 'MEMBERSHIP' | 'FREE'
export type BookingPaymentStatus = 'UNPAID' | 'PAID' | 'REFUNDED' | 'SETTLED_CASH'

export interface BookingRecord {
  id: string
  hostId: string
  businessId?: string | null
  branchId?: string | null
  staffMemberId?: string | null
  staffName?: string | null
  customerId?: string | null
  eventTypeId: string
  eventTitle: string
  attendeeName: string
  attendeePhone: string
  attendeeEmail?: string
  startTime: Date
  endTime: Date
  status: string // 'confirmed' | 'PENDING_APPROVAL' | 'cancelled' | 'rejected'
  paymentMethod?: BookingPaymentMethod
  paymentStatus?: BookingPaymentStatus
  grossAmountToman?: number
  discountAmountToman?: number
  netAmountToman?: number
  basePlatformFeeToman?: number
  platformFeeDiscountToman?: number
  platformFeeToman?: number
  couponId?: string | null
  customerMembershipId?: string | null
  sourceChannel?: 'WEB' | 'MOBILE_ANDROID' | 'MOBILE_IOS' | 'TELEGRAM' | 'INSTAGRAM'
  bookingOrigin?: string | null
  meetingUrl?: string | null
  checkedInAt?: Date | null
  notes?: string | null
  rejectionReason?: string | null
  intakeAnswers?: IntakeAnswerItem[]
  jalaliDateFa: string
  createdAt: Date
}

const globalForBookings = globalThis as unknown as {
  __ttBookingStore?: Map<string, BookingRecord>
  __ttBookingStoreSeeded?: boolean
  __ttRescheduleStore?: Map<string, RescheduleRequestRecord>
  __ttSlotLocks?: Map<string, Promise<void>>
}

const store: Map<string, BookingRecord> =
  globalForBookings.__ttBookingStore ??
  (globalForBookings.__ttBookingStore = new Map())

function ensureDemoBookingsSeeded(): void {
  if (globalForBookings.__ttBookingStoreSeeded) return
  globalForBookings.__ttBookingStoreSeeded = true
  if (process.env.DATABASE_URL?.trim()) return
  for (const row of buildDemoBookings()) {
    if (!store.has(row.id)) store.set(row.id, row)
  }
}

const rescheduleStore: Map<string, RescheduleRequestRecord> =
  globalForBookings.__ttRescheduleStore ??
  (globalForBookings.__ttRescheduleStore = new Map())

const slotLocks: Map<string, Promise<void>> =
  globalForBookings.__ttSlotLocks ??
  (globalForBookings.__ttSlotLocks = new Map())

export async function withBookingSlotLock<T>(
  lockKey: string,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = slotLocks.get(lockKey) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const queued = prev.then(() => gate)
  slotLocks.set(lockKey, queued)

  await prev
  try {
    return await fn()
  } finally {
    release()
    if (slotLocks.get(lockKey) === queued) {
      slotLocks.delete(lockKey)
    }
  }
}

export function buildBookingResourceLockKeys(params: {
  eventTypeId: string
  staffIds?: Array<string | null | undefined>
}): string[] {
  const keys = new Set<string>()
  keys.add(`booking:event:${params.eventTypeId}`)
  for (const sid of params.staffIds ?? []) {
    const clean = sid?.trim()
    if (clean) keys.add(`booking:staff:${clean}`)
  }
  return Array.from(keys).sort()
}

export async function withBookingResourceLocks<T>(
  lockKeys: string[],
  fn: () => Promise<T>,
): Promise<T> {
  const sorted = Array.from(new Set(lockKeys.filter(Boolean))).sort()
  if (sorted.length === 0) return fn()
  const runNext = (idx: number): Promise<T> => {
    if (idx >= sorted.length) return fn()
    return withBookingSlotLock(sorted[idx], () => runNext(idx + 1))
  }
  return runNext(0)
}

function isPostgresUrl(): boolean {
  const url = process.env.DATABASE_URL?.trim().toLowerCase() ?? ''
  return url.startsWith('postgres://') || url.startsWith('postgresql://')
}

export async function acquirePgSlotAdvisoryLock(
  tx: { $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown> },
  lockKey: string,
): Promise<void> {
  if (!isPostgresUrl()) return
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    lockKey,
  )
}

export async function acquirePgBookingLocks(
  tx: { $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown> },
  params: { eventTypeId: string; staffIds?: Array<string | null | undefined> },
): Promise<void> {
  if (!isPostgresUrl()) return
  const keys = buildBookingResourceLockKeys(params)
  for (const key of keys) {
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      key,
    )
  }
}

export function isBookingBlockingStatus(status: string): boolean {
  const s = status.toLowerCase()
  return s !== 'cancelled' && s !== 'rejected'
}

export function listBookings(hostId: string): BookingRecord[] {
  ensureDemoBookingsSeeded()
  return Array.from(store.values())
    .filter((b) => b.hostId === hostId)
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
}

export function listBookingsForHostOrBusinesses(
  hostId: string,
  businessIds: string[],
): BookingRecord[] {
  ensureDemoBookingsSeeded()
  const bSet = new Set(businessIds)
  return Array.from(store.values())
    .filter(
      (b) =>
        b.hostId === hostId ||
        (b.businessId ? bSet.has(b.businessId) : false),
    )
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
}

export function listBookingsForCustomerPhone(phone: string): BookingRecord[] {
  ensureDemoBookingsSeeded()
  return Array.from(store.values())
    .filter((b) => b.attendeePhone === phone)
    .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
}

export function getBooking(id: string, hostId: string): BookingRecord | null {
  ensureDemoBookingsSeeded()
  const booking = store.get(id)
  if (!booking || booking.hostId !== hostId) return null
  return booking
}

export function getBookingByIdAnyHost(id: string): BookingRecord | null {
  ensureDemoBookingsSeeded()
  return store.get(id) ?? null
}

export function listAllBookingsInMemory(): BookingRecord[] {
  ensureDemoBookingsSeeded()
  return Array.from(store.values())
}

export function addBooking(record: BookingRecord): BookingRecord {
  ensureDemoBookingsSeeded()
  store.set(record.id, record)
  return record
}

export function updateBooking(
  id: string,
  hostId: string,
  patch: Partial<Omit<BookingRecord, 'id' | 'hostId'>>,
  allowBusinessOverride = false,
): BookingRecord | null {
  const existing = store.get(id)
  if (!existing || (!allowBusinessOverride && existing.hostId !== hostId)) return null
  const next = { ...existing, ...patch }
  store.set(id, next)
  return next
}

/**
 * Count overlapping active bookings scoped to staffMemberId (if multi-staff) or eventTypeId (legacy/group).
 */
export function countOverlappingBookings(params: {
  hostId: string
  eventTypeId: string
  staffMemberId?: string | null
  start: Date
  end: Date
  excludeId?: string
}): number {
  const { hostId, eventTypeId, staffMemberId, start, end, excludeId } = params
  return Array.from(store.values()).filter((b) => {
    if (b.id === excludeId) return false
    if (!isBookingBlockingStatus(b.status)) return false
    if (!(b.startTime < end && b.endTime > start)) return false

    if (staffMemberId) {
      return b.staffMemberId === staffMemberId
    }
    return b.hostId === hostId && b.eventTypeId === eventTypeId
  }).length
}

/**
 * True when another blocking booking overlaps the range.
 */
export function hasOverlap(
  hostId: string,
  eventTypeId: string,
  start: Date,
  end: Date,
  excludeId?: string,
  staffMemberId?: string | null,
  capacity = 1,
): boolean {
  const count = countOverlappingBookings({
    hostId,
    eventTypeId,
    staffMemberId,
    start,
    end,
    excludeId,
  })
  return count >= Math.max(1, capacity)
}

export function addRescheduleRequestInMemory(
  record: RescheduleRequestRecord,
): RescheduleRequestRecord {
  rescheduleStore.set(record.id, record)
  return record
}

export function listRescheduleRequestsForBookingInMemory(
  bookingId: string,
): RescheduleRequestRecord[] {
  return Array.from(rescheduleStore.values())
    .filter((r) => r.bookingId === bookingId)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

export function getRescheduleRequestInMemory(
  id: string,
): RescheduleRequestRecord | null {
  return rescheduleStore.get(id) ?? null
}

export function updateRescheduleRequestInMemory(
  id: string,
  patch: Partial<RescheduleRequestRecord>,
): RescheduleRequestRecord | null {
  const existing = rescheduleStore.get(id)
  if (!existing) return null
  const updated = { ...existing, ...patch }
  rescheduleStore.set(id, updated)
  return updated
}

export function clearBookingStore(): void {
  store.clear()
  rescheduleStore.clear()
}
