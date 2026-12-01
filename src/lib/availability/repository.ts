// src/lib/availability/repository.ts
// Availability persistence. Uses Prisma when DATABASE_URL is configured so
// weekly ranges survive a server restart; otherwise falls back to the
// in-memory store used by the demo.
import { prisma } from '@/lib/prisma'
import { hasDatabase } from '@/lib/auth/session-helpers'
import {
  addAvailability,
  listAvailability,
  removeAvailability,
  updateAvailability,
  type AvailabilityInput,
  type AvailabilityRecord,
} from './store'

const SELECT = {
  id: true,
  weekday: true,
  startTime: true,
  endTime: true,
  isActive: true,
} as const

export async function listAvailabilityForHost(
  hostId: string,
): Promise<AvailabilityRecord[]> {
  if (!hasDatabase()) return listAvailability(hostId)

  const rows = await prisma.availability.findMany({
    where: { userId: hostId },
    orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    select: SELECT,
  })

  return rows.map((row) => ({ ...row, hostId }))
}

export async function createAvailabilityForHost(
  hostId: string,
  input: AvailabilityInput,
): Promise<AvailabilityRecord> {
  if (!hasDatabase()) return addAvailability(hostId, input)

  const row = await prisma.availability.create({
    data: {
      userId: hostId,
      weekday: input.weekday,
      startTime: input.startTime,
      endTime: input.endTime,
      isActive: input.isActive ?? true,
    },
    select: SELECT,
  })

  return { ...row, hostId }
}

export async function updateAvailabilityForHost(
  hostId: string,
  id: string,
  patch: Partial<Pick<AvailabilityRecord, 'startTime' | 'endTime' | 'isActive'>>,
): Promise<AvailabilityRecord | null> {
  if (!hasDatabase()) return updateAvailability(hostId, id, patch)

  // Ownership check before the write keeps one host from editing another's row.
  const existing = await prisma.availability.findFirst({
    where: { id, userId: hostId },
    select: { id: true },
  })
  if (!existing) return null

  const row = await prisma.availability.update({
    where: { id },
    data: patch,
    select: SELECT,
  })

  return { ...row, hostId }
}

export async function deleteAvailabilityForHost(
  hostId: string,
  id: string,
): Promise<boolean> {
  if (!hasDatabase()) return removeAvailability(hostId, id)

  const result = await prisma.availability.deleteMany({
    where: { id, userId: hostId },
  })
  return result.count > 0
}
