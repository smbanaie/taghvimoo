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
import {
  isIntervalBlockedByBusyTimes,
  listBusyTimes,
} from '@/lib/availability/busy-times'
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

export function resolveValidTimeZone(tz?: string | null): string {
  const candidate = tz?.trim() || 'Asia/Tehran'
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: candidate })
    return candidate
  } catch {
    return 'Asia/Tehran'
  }
}

export function getZonedWallClockInfo(
  date: Date,
  timeZone: string,
): { dateYmd: string; weekday: number; minutesFromMidnight: number; hhmm: string } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = formatter.formatToParts(date)
  const map: Record<string, number> = {}
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value)
  }
  const year = map.year
  const month = map.month
  const day = map.day
  const hour = map.hour === 24 ? 0 : map.hour
  const minute = map.minute
  const dateYmd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  const weekday = getIranianWeekdayIndex(probe)
  return {
    dateYmd,
    weekday,
    minutesFromMidnight: hour * 60 + minute,
    hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  }
}

/**
 * Shared server-side booking window & working-hours validator used by
 * web bookings, Telegram/Instagram bots, and reschedule approval.
 */
export async function validateBookingWindowAndAvailability(params: {
  hostId: string
  eventTypeId: string
  businessId?: string | null
  branchId?: string | null
  requestedStaffId?: string | null
  start: Date
  durationMinutes: number
  minLeadMinutes?: number
  timeZone?: string | null
  skipLeadCheck?: boolean
}): Promise<
  | {
      ok: true
      start: Date
      end: Date
      timeZone: string
      candidateStaffIds: string[]
      workingStaffIds: string[]
    }
  | { ok: false; status: number; error: string }
> {
  const {
    hostId,
    eventTypeId,
    businessId,
    branchId,
    requestedStaffId,
    start,
    durationMinutes,
    minLeadMinutes = 0,
    skipLeadCheck = false,
  } = params

  if (isNaN(start.getTime())) {
    return { ok: false, status: 400, error: 'زمان شروع معتبر نیست.' }
  }

  const nowMs = Date.now()
  if (start.getTime() <= nowMs) {
    return { ok: false, status: 400, error: 'امکان ثبت رزرو برای زمان گذشته وجود ندارد.' }
  }

  const effectiveLead = Math.max(0, minLeadMinutes)
  if (!skipLeadCheck && start.getTime() < nowMs + effectiveLead * 60000) {
    return {
      ok: false,
      status: 400,
      error: `حداقل فاصلهٔ زمانی تا شروع نوبت ${effectiveLead} دقیقه است.`,
    }
  }

  const safeDuration = Math.max(5, Math.min(durationMinutes, 24 * 60))
  const end = new Date(start.getTime() + safeDuration * 60000)
  const timeZone = resolveValidTimeZone(params.timeZone)
  const local = getZonedWallClockInfo(start, timeZone)
  const endMinutes = local.minutesFromMidnight + safeDuration

  // Prevent bookings spanning past midnight in the business timezone unless explicitly supported
  if (endMinutes > 24 * 60) {
    return {
      ok: false,
      status: 400,
      error: 'بازهٔ زمانی انتخاب‌شده خارج از ساعت کاری روزانه است.',
    }
  }

  const candidateStaffIds = await resolveCandidateStaffIds({
    businessId,
    branchId,
    eventTypeId,
    requestedStaffId,
  })

  if (businessId && requestedStaffId && requestedStaffId !== 'any' && candidateStaffIds.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'متخصص انتخاب‌شده فعال نیست یا به این خدمت/شعبه اختصاص ندارد.',
    }
  }

  const hostFallbackRules = await listAvailabilityForHost(hostId)
  const busyTimes = await listBusyTimes({
    businessId: businessId ?? null,
    userId: businessId ? null : hostId,
    branchId: branchId ?? null,
    from: start,
    to: end,
  })

  if (businessId && candidateStaffIds.length > 0) {
    const workingStaffIds: string[] = []
    for (const memberId of candidateStaffIds) {
      if (isIntervalBlockedByBusyTimes(busyTimes, start, end, { memberId, branchId: branchId ?? null })) {
        continue
      }
      const memberRules = await listAvailabilityForMember(memberId)
      const sourceRules = memberRules.length > 0 ? memberRules : hostFallbackRules
      let ranges = sourceRules
        .filter((r) => r.weekday === local.weekday && r.isActive)
        .map((r) => ({ start: parseMinutes(r.startTime), end: parseMinutes(r.endTime) }))

      if (sourceRules.length === 0 && local.weekday !== 6) {
        ranges = [{ start: 9 * 60, end: 17 * 60 }]
      }

      const fits = ranges.some(
        (r) => local.minutesFromMidnight >= r.start && endMinutes <= r.end,
      )
      if (fits) workingStaffIds.push(memberId)
    }

    if (workingStaffIds.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'زمان انتخاب‌شده خارج از ساعت کاری یا در زمان تعطیلی/مرخصی متخصص یا شعبه است.',
      }
    }

    return {
      ok: true,
      start,
      end,
      timeZone,
      candidateStaffIds,
      workingStaffIds,
    }
  }

  if (isIntervalBlockedByBusyTimes(busyTimes, start, end, { branchId: branchId ?? null })) {
    return {
      ok: false,
      status: 400,
      error: 'این بازهٔ زمانی به دلیل تعطیلی یا مرخصی مسدود است.',
    }
  }

  // Legacy single-host / no-staff service working hours check
  let dayRanges = hostFallbackRules
    .filter((r) => r.weekday === local.weekday && r.isActive)
    .map((r) => ({ start: parseMinutes(r.startTime), end: parseMinutes(r.endTime) }))

  if (hostFallbackRules.length === 0 && local.weekday !== 6) {
    dayRanges = [{ start: 9 * 60, end: 17 * 60 }]
  }

  const fitsHost = dayRanges.some(
    (r) => local.minutesFromMidnight >= r.start && endMinutes <= r.end,
  )
  if (!fitsHost) {
    return {
      ok: false,
      status: 400,
      error: 'زمان انتخاب‌شده خارج از ساعت کاری این خدمت است.',
    }
  }

  return {
    ok: true,
    start,
    end,
    timeZone,
    candidateStaffIds,
    workingStaffIds: [],
  }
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

  const dayBusyTimes = await listBusyTimes({
    businessId: businessId ?? null,
    userId: businessId ? null : hostId,
    branchId: branchId ?? null,
    from: dayStartUtc,
    to: dayEndUtc,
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
          if (isIntervalBlockedByBusyTimes(dayBusyTimes, slotStart, slotEnd, { memberId: mid, branchId: branchId ?? null })) {
            return false
          }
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
        if (isIntervalBlockedByBusyTimes(dayBusyTimes, slotStart, slotEnd, { memberId: mid, branchId: branchId ?? null })) {
          continue
        }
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

      if (isIntervalBlockedByBusyTimes(dayBusyTimes, slotStart, slotEnd, { branchId: branchId ?? null })) {
        continue
      }

      if (isIntervalBlockedByBusyTimes(dayBusyTimes, slotStart, slotEnd, { branchId: branchId ?? null })) {
        continue
      }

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
