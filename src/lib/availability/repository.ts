// src/lib/availability/repository.ts
// Availability persistence. Uses Prisma when DATABASE_URL is reachable,
// otherwise falls back to the in-memory store.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  addAvailability,
  listAvailability,
  listAvailabilityByMemberInMemory,
  removeAvailability,
  replaceMemberAvailabilityInMemory,
  updateAvailability,
  type AvailabilityInput,
  type AvailabilityRecord,
} from './store'

const SELECT = {
  id: true,
  businessId: true,
  branchId: true,
  memberId: true,
  weekday: true,
  startTime: true,
  endTime: true,
  isActive: true,
} as const

export async function listAvailabilityForHost(
  hostId: string,
): Promise<AvailabilityRecord[]> {
  if (!(await isDatabaseReady())) return listAvailability(hostId)

  const rows = await prisma.availability.findMany({
    where: { userId: hostId, memberId: null },
    orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    select: SELECT,
  })

  return rows.map((row) => ({ ...row, hostId }))
}

export async function listAvailabilityForMember(
  memberId: string,
): Promise<AvailabilityRecord[]> {
  if (!(await isDatabaseReady())) {
    return listAvailabilityByMemberInMemory(memberId)
  }

  const rows = await prisma.availability.findMany({
    where: { memberId },
    orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    select: { ...SELECT, userId: true },
  })

  return rows.map((row) => ({
    id: row.id,
    hostId: row.userId,
    businessId: row.businessId,
    branchId: row.branchId,
    memberId: row.memberId,
    weekday: row.weekday,
    startTime: row.startTime,
    endTime: row.endTime,
    isActive: row.isActive,
  }))
}

export async function replaceMemberAvailability(params: {
  hostId: string
  businessId: string
  memberId: string
  rules: Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>
}): Promise<AvailabilityRecord[]> {
  if (!(await isDatabaseReady())) {
    return replaceMemberAvailabilityInMemory(
      params.hostId,
      params.businessId,
      params.memberId,
      params.rules,
    )
  }

  await prisma.$transaction(async (tx) => {
    await tx.availability.deleteMany({ where: { memberId: params.memberId } })
    if (params.rules.length > 0) {
      await tx.availability.createMany({
        data: params.rules.map((r) => ({
          userId: params.hostId,
          businessId: params.businessId,
          memberId: params.memberId,
          weekday: r.weekday,
          startTime: r.startTime,
          endTime: r.endTime,
          isActive: r.isActive,
        })),
      })
    }
  })

  return listAvailabilityForMember(params.memberId)
}

export async function createAvailabilityForHost(
  hostId: string,
  input: AvailabilityInput,
): Promise<AvailabilityRecord> {
  if (!(await isDatabaseReady())) return addAvailability(hostId, input)

  const row = await prisma.availability.create({
    data: {
      userId: hostId,
      businessId: input.businessId ?? null,
      branchId: input.branchId ?? null,
      memberId: input.memberId ?? null,
      weekday: input.weekday,
      startTime: input.startTime,
      endTime: input.endTime,
      isActive: input.isActive ?? true,
    },
    select: SELECT,
  })

  return { ...row, hostId }
}

export async function getAvailabilityById(id: string): Promise<AvailabilityRecord | null> {
  if (!(await isDatabaseReady())) {
    const all = globalThis as unknown as { __ttAvailabilityStore?: Map<string, AvailabilityRecord> }
    return all.__ttAvailabilityStore?.get(id) ?? null
  }
  const row = await prisma.availability.findUnique({
    where: { id },
    select: { ...SELECT, userId: true },
  })
  return row ? { ...row, hostId: row.userId } : null
}

export async function updateAvailabilityForHost(
  hostId: string,
  id: string,
  patch: Partial<Pick<AvailabilityRecord, 'startTime' | 'endTime' | 'isActive'>>,
  authorizedBusinessIds: string[] = [],
): Promise<AvailabilityRecord | null> {
  if (!(await isDatabaseReady())) {
    const existing = await getAvailabilityById(id)
    const canBusinessEdit = Boolean(
      existing?.businessId && authorizedBusinessIds.includes(existing.businessId),
    )
    return updateAvailability(hostId, id, patch, canBusinessEdit)
  }

  const existing = await prisma.availability.findFirst({
    where: {
      id,
      OR: [
        { userId: hostId },
        ...(authorizedBusinessIds.length > 0
          ? [{ businessId: { in: authorizedBusinessIds } }]
          : []),
      ],
    },
    select: { id: true },
  })
  if (!existing) return null

  const row = await prisma.availability.update({
    where: { id },
    data: patch,
    select: { ...SELECT, userId: true },
  })

  return { ...row, hostId: row.userId }
}

export async function deleteAvailabilityForHost(
  hostId: string,
  id: string,
  authorizedBusinessIds: string[] = [],
): Promise<boolean> {
  if (!(await isDatabaseReady())) {
    const existing = await getAvailabilityById(id)
    const canBusinessEdit = Boolean(
      existing?.businessId && authorizedBusinessIds.includes(existing.businessId),
    )
    return removeAvailability(hostId, id, canBusinessEdit)
  }

  const result = await prisma.availability.deleteMany({
    where: {
      id,
      OR: [
        { userId: hostId },
        ...(authorizedBusinessIds.length > 0
          ? [{ businessId: { in: authorizedBusinessIds } }]
          : []),
      ],
    },
  })
  return result.count > 0
}
