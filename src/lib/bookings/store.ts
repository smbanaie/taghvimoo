// src/lib/bookings/store.ts
// In-memory booking store shared by the booking API routes.
// Route handlers are bundled separately in dev, so the store is pinned to
// globalThis to guarantee one store per server process.
// Every record carries the host account it belongs to so dashboards can only
// read (and cancel) their own bookings.
export interface BookingRecord {
  id: string
  hostId: string
  eventTypeId: string
  eventTitle: string
  attendeeName: string
  attendeePhone: string
  attendeeEmail?: string
  startTime: Date
  endTime: Date
  status: string
  jalaliDateFa: string
  createdAt: Date
}

const globalForBookings = globalThis as unknown as {
  __ttBookingStore?: Map<string, BookingRecord>
}

const store: Map<string, BookingRecord> =
  globalForBookings.__ttBookingStore ??
  (globalForBookings.__ttBookingStore = new Map())

export function listBookings(hostId: string): BookingRecord[] {
  return Array.from(store.values())
    .filter((b) => b.hostId === hostId)
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
}

export function getBooking(id: string, hostId: string): BookingRecord | null {
  const booking = store.get(id)
  if (!booking || booking.hostId !== hostId) return null
  return booking
}

export function addBooking(record: BookingRecord): BookingRecord {
  store.set(record.id, record)
  return record
}

export function updateBooking(
  id: string,
  hostId: string,
  patch: Partial<Omit<BookingRecord, 'id' | 'hostId'>>,
): BookingRecord | null {
  const existing = store.get(id)
  if (!existing || existing.hostId !== hostId) return null
  const next = { ...existing, ...patch }
  store.set(id, next)
  return next
}

/**
 * True when another non-cancelled booking for the same host and event type
 * overlaps the range.
 */
export function hasOverlap(
  hostId: string,
  eventTypeId: string,
  start: Date,
  end: Date,
  excludeId?: string,
): boolean {
  return Array.from(store.values()).some(
    (b) =>
      b.hostId === hostId &&
      b.id !== excludeId &&
      b.eventTypeId === eventTypeId &&
      b.status !== 'cancelled' &&
      b.startTime < end &&
      b.endTime > start,
  )
}

export function clearBookingStore(): void {
  store.clear()
}
