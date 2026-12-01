// src/lib/scheduling/slots.ts
// Computes open booking slots for a host OR multi-staff business branch.
// Supports Asia/Tehran wall-clock hours, per-staff concurrent availability,
// "any" (First Available) staff matching, buffers, and group class capacity.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  listAvailabilityForHost,
  listAvailabilityForMember,
} from '@/lib/availability/repository'
import { isBookingBlockingStatus, listAllBookingsInMemory } from '@/lib/bookings/store'
import { getIranianWeekdayIndex } from '@/lib/jalali/adapter'
import { getStaffIdsForService, listStaffForBusiness } from '@/lib/tenants/repository'

export interface ComputedSlot {
  startTime: string // ISO UTC
  endTime: string // ISO UTC
  label: string // HH:MM in Asia/Tehran
  availableStaffIds?: string[]
  remainingCapacity?: number
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10))
  return h * 60 + m
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Compute Asia/Tehran UTC offset (+03:30) cleanly via Date.UTC.
 */
export function tehranWallClockToUtc(
  dateIso: string,
  minutesFromMidnight: number,
): Date {
  const [y, m, d] = dateIso.split('-').map((n) => parseInt(n, 10))
  const h = Math.floor(minutesFromMidnight / 60)
  const min = minutesFromMidnight % 60
  const utcMs = Date.UTC(y, m - 1, d, h, min, 0, 0) - (3 * 60 + 30) * 60 * 1000
  return new Date(utcMs)
}

interface DayBooking {
  eventTypeId: string
  staffMemberId: string | null
  startTime: Date
  endTime: Date
}

async function loadDayBookings(params: {
  hostId: string
  businessId?: string | null
  eventTypeId: string
  dayStartUtc: Date
  dayEndUtc: Date
}): Promise<DayBooking[]> {
  const { hostId, businessId, eventTypeId, dayStartUtc, dayEndUtc } = params

  if (await isDatabaseReady()) {
    const rows = await prisma.booking.findMany({
      where: {
        ...(businessId ? { businessId } : { eventTypeId }),
        status: { notIn: ['cancelled', 'rejected'] },
        startTime: { lt: dayEndUtc },
        endTime: { gt: dayStartUtc },
      },
      select: {
        eventTypeId: true,
        staffMemberId: true,
        startTime: true,
        endTime: true,
      },
    })
    return rows
  }

  return listAllBookingsInMemory()
    .filter((b) => {
      if (!isBookingBlockingStatus(b.status)) return false
      if (!(b.startTime < dayEndUtc && b.endTime > dayStartUtc)) return false
      if (businessId) return b.businessId === businessId
      return b.hostId === hostId && b.eventTypeId === eventTypeId
    })
    .map((b) => ({
      eventTypeId: b.eventTypeId,
      staffMemberId: b.staffMemberId ?? null,
      startTime: b.startTime,
      endTime: b.endTime,
    }))
}

export async function resolveCandidateStaffIds(params: {
  businessId?: string | null
  branchId?: string | null
  eventTypeId: string
  requestedStaffId?: string | null
}): Promise<string[]> {
  const { businessId, branchId, eventTypeId, requestedStaffId } = params
  if (!businessId) return []

  const allStaff = (await listStaffForBusiness(businessId)).filter(
    (m) => m.isActive && m.isBookable && (!branchId || !m.branchId || m.branchId === branchId),
  )
  const assignedIds = await getStaffIdsForService(eventTypeId)
  let candidates =
    assignedIds.length > 0
      ? allStaff.filter((m) => assignedIds.includes(m.id))
      : allStaff

  if (requestedStaffId && requestedStaffId !== 'any') {
    candidates = candidates.filter((m) => m.id === requestedStaffId)
  }

  return candidates.map((m) => m.id)
}

export async function getAvailableSlotsForDate(params: {
  hostId: string
  eventTypeId: string
  dateIso: string // YYYY-MM-DD
  durationMinutes: number
  businessId?: string | null
  branchId?: string | null
  staffMemberId?: string | null // 'any' or specific BusinessMember id
  bufferBeforeMin?: number
  bufferAfterMin?: number
  capacity?: number
}): Promise<ComputedSlot[]> {
  const {
    hostId,
    eventTypeId,
    dateIso,
    durationMinutes,
    businessId,
    branchId,
    staffMemberId,
    bufferBeforeMin = 0,
    bufferAfterMin = 0,
    capacity = 1,
  } = params

  const [y, m, d] = dateIso.split('-').map((n) => parseInt(n, 10))
  const probeDate = new Date(y, m - 1, d, 12, 0, 0)
  if (isNaN(probeDate.getTime())) return []

  const weekday = getIranianWeekdayIndex(probeDate)
  const dayStartUtc = tehranWallClockToUtc(dateIso, 0)
  const dayEndUtc = tehranWallClockToUtc(dateIso, 24 * 60)

  const existingBookings = await loadDayBookings({
    hostId,
    businessId,
    eventTypeId,
    dayStartUtc,
    dayEndUtc,
  })

  const candidateStaffIds = await resolveCandidateStaffIds({
    businessId,
    branchId,
    eventTypeId,
    requestedStaffId: staffMemberId,
  })

  const step = Math.max(15, durationMinutes)
  const effectiveCapacity = Math.max(1, capacity)

  // Multi-staff business path
  if (businessId && candidateStaffIds.length > 0) {
    const staffRangesMap = new Map<string, Array<{ start: number; end: number }>>()
    const hostFallbackRules = await listAvailabilityForHost(hostId)

    for (const memberId of candidateStaffIds) {
      const memberRules = await listAvailabilityForMember(memberId)
      const sourceRules = memberRules.length > 0 ? memberRules : hostFallbackRules
      let ranges = sourceRules
        .filter((r) => r.weekday === weekday && r.isActive)
        .map((r) => ({ start: parseMinutes(r.startTime), end: parseMinutes(r.endTime) }))

      if (sourceRules.length === 0 && weekday !== 6) {
        ranges = [{ start: 9 * 60, end: 17 * 60 }]
      }
      staffRangesMap.set(memberId, ranges)
    }

    // Collect candidate time cursors across all staff schedules
    const cursorSet = new Set<number>()
    for (const ranges of Array.from(staffRangesMap.values())) {
      for (const range of ranges) {
        for (
          let cursor = range.start;
          cursor + durationMinutes <= range.end;
          cursor += step
        ) {
          cursorSet.add(cursor)
        }
      }
    }

    const sortedCursors = Array.from(cursorSet).sort((a, b) => a - b)
    const slots: ComputedSlot[] = []

    for (const cursor of sortedCursors) {
      const slotStart = tehranWallClockToUtc(dateIso, cursor)
      const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60000)
      const bufferedStart = new Date(slotStart.getTime() - bufferBeforeMin * 60000)
      const bufferedEnd = new Date(slotEnd.getTime() + bufferAfterMin * 60000)

      if (effectiveCapacity > 1) {
        // Group class / club session: check whether at least 1 staff works in window and class capacity isn't full
        const hasWorkingStaff = candidateStaffIds.some((mid) => {
          const ranges = staffRangesMap.get(mid) ?? []
          return ranges.some((r) => cursor >= r.start && cursor + durationMinutes <= r.end)
        })
        if (!hasWorkingStaff) continue

        const bookedCount = existingBookings.filter(
          (b) =>
            b.eventTypeId === eventTypeId &&
            b.startTime < bufferedEnd &&
            b.endTime > bufferedStart,
        ).length
        const remaining = effectiveCapacity - bookedCount
        if (remaining > 0) {
          slots.push({
            startTime: slotStart.toISOString(),
            endTime: slotEnd.toISOString(),
            label: formatMinutes(cursor),
            availableStaffIds: candidateStaffIds,
            remainingCapacity: remaining,
          })
        }
        continue
      }

      // 1-on-1 multi-staff service: check which staff are working and unbooked at this slot
      const openStaff: string[] = []
      for (const mid of candidateStaffIds) {
        const ranges = staffRangesMap.get(mid) ?? []
        const inHours = ranges.some(
          (r) => cursor >= r.start && cursor + durationMinutes <= r.end,
        )
        if (!inHours) continue

        const staffBusy = existingBookings.some(
          (b) =>
            (b.staffMemberId === mid || (!b.staffMemberId && b.eventTypeId === eventTypeId)) &&
            b.startTime < bufferedEnd &&
            b.endTime > bufferedStart,
        )
        if (!staffBusy) {
          openStaff.push(mid)
        }
      }

      if (openStaff.length > 0) {
        slots.push({
          startTime: slotStart.toISOString(),
          endTime: slotEnd.toISOString(),
          label: formatMinutes(cursor),
          availableStaffIds: openStaff,
          remainingCapacity: openStaff.length,
        })
      }
    }

    return slots
  }

  // Legacy / single-host availability path (P0 backwards compatibility)
  const allRules = await listAvailabilityForHost(hostId)
  let dayRanges = allRules
    .filter((r) => r.weekday === weekday && r.isActive)
    .map((r) => ({ start: parseMinutes(r.startTime), end: parseMinutes(r.endTime) }))

  if (allRules.length === 0 && weekday !== 6) {
    dayRanges = [{ start: 9 * 60, end: 17 * 60 }]
  }
  if (dayRanges.length === 0) return []

  const slots: ComputedSlot[] = []
  for (const range of dayRanges) {
    for (
      let cursor = range.start;
      cursor + durationMinutes <= range.end;
      cursor += step
    ) {
      const slotStart = tehranWallClockToUtc(dateIso, cursor)
      const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60000)
      const bufferedStart = new Date(slotStart.getTime() - bufferBeforeMin * 60000)
      const bufferedEnd = new Date(slotEnd.getTime() + bufferAfterMin * 60000)

      const overlapCount = existingBookings.filter(
        (b) => b.startTime < bufferedEnd && b.endTime > bufferedStart,
      ).length

      if (overlapCount < effectiveCapacity) {
        slots.push({
          startTime: slotStart.toISOString(),
          endTime: slotEnd.toISOString(),
          label: formatMinutes(cursor),
          remainingCapacity: effectiveCapacity - overlapCount,
        })
      }
    }
  }

  return slots
}
