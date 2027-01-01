// src/lib/availability/busy-times.ts
// Holiday / leave / partial date-override storage backed by Prisma `BusyTime`
// with an in-memory fallback when DATABASE_URL is unavailable.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'

export interface BusyTimeRecord {
  id: string
  userId: string
  businessId: string | null
  branchId: string | null
  memberId: string | null
  startAt: Date
  endAt: Date
  reason: string | null
  isFullDay: boolean
}

const globalForBusy = globalThis as unknown as {
  __ttBusyTimeStore?: Map<string, BusyTimeRecord>
}

const store: Map<string, BusyTimeRecord> =
  globalForBusy.__ttBusyTimeStore ?? (globalForBusy.__ttBusyTimeStore = new Map())

export function clearBusyTimeStore(): void {
  store.clear()
}

export async function listBusyTimes(params: {
  businessId?: string | null
  userId?: string | null
  branchId?: string | null
  memberId?: string | null
  from?: Date
  to?: Date
}): Promise<BusyTimeRecord[]> {
  const { businessId, userId, branchId, memberId, from, to } = params

  if (await isDatabaseReady()) {
    const rows = await prisma.busyTime.findMany({
      where: {
        ...(businessId ? { businessId } : userId ? { userId } : {}),
        ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
        ...(memberId ? { OR: [{ memberId }, { memberId: null }] } : {}),
        ...(from && to ? { startAt: { lt: to }, endAt: { gt: from } } : {}),
      },
      orderBy: { startAt: 'asc' },
    })
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      businessId: r.businessId,
      branchId: r.branchId,
      memberId: r.memberId,
      startAt: r.startAt,
      endAt: r.endAt,
      reason: r.reason,
      isFullDay: r.isFullDay,
    }))
  }

  return Array.from(store.values())
    .filter((r) => {
      if (businessId && r.businessId !== businessId) return false
      if (!businessId && userId && r.userId !== userId) return false
      if (branchId && r.branchId && r.branchId !== branchId) return false
      if (memberId && r.memberId && r.memberId !== memberId) return false
      if (from && to && !(r.startAt < to && r.endAt > from)) return false
      return true
    })
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
}

export async function createBusyTime(input: {
  userId: string
  businessId?: string | null
  branchId?: string | null
  memberId?: string | null
  startAt: Date
  endAt: Date
  reason?: string | null
  isFullDay?: boolean
}): Promise<BusyTimeRecord> {
  if (await isDatabaseReady()) {
    const r = await prisma.busyTime.create({
      data: {
        userId: input.userId,
        businessId: input.businessId ?? null,
        branchId: input.branchId ?? null,
        memberId: input.memberId ?? null,
        startAt: input.startAt,
        endAt: input.endAt,
        reason: input.reason ?? null,
        isFullDay: Boolean(input.isFullDay),
      },
    })
    return {
      id: r.id,
      userId: r.userId,
      businessId: r.businessId,
      branchId: r.branchId,
      memberId: r.memberId,
      startAt: r.startAt,
      endAt: r.endAt,
      reason: r.reason,
      isFullDay: r.isFullDay,
    }
  }

  const record: BusyTimeRecord = {
    id: crypto.randomUUID(),
    userId: input.userId,
    businessId: input.businessId ?? null,
    branchId: input.branchId ?? null,
    memberId: input.memberId ?? null,
    startAt: input.startAt,
    endAt: input.endAt,
    reason: input.reason ?? null,
    isFullDay: Boolean(input.isFullDay),
  }
  store.set(record.id, record)
  return record
}

export async function deleteBusyTime(params: {
  id: string
  userId: string
  authorizedBusinessIds: string[]
}): Promise<boolean> {
  if (await isDatabaseReady()) {
    const res = await prisma.busyTime.deleteMany({
      where: {
        id: params.id,
        OR: [
          { userId: params.userId },
          ...(params.authorizedBusinessIds.length > 0
            ? [{ businessId: { in: params.authorizedBusinessIds } }]
            : []),
        ],
      },
    })
    return res.count > 0
  }

  const existing = store.get(params.id)
  if (!existing) return false
  const allowed =
    existing.userId === params.userId ||
    Boolean(existing.businessId && params.authorizedBusinessIds.includes(existing.businessId))
  if (!allowed) return false
  return store.delete(params.id)
}

export function isIntervalBlockedByBusyTimes(
  busyTimes: BusyTimeRecord[],
  slotStart: Date,
  slotEnd: Date,
  opts: { memberId?: string | null; branchId?: string | null } = {},
): boolean {
  return busyTimes.some((b) => {
    if (b.branchId && opts.branchId && b.branchId !== opts.branchId) return false
    if (b.memberId && opts.memberId && b.memberId !== opts.memberId) return false
    if (b.memberId && !opts.memberId) return false
    return slotStart < b.endAt && slotEnd > b.startAt
  })
}
