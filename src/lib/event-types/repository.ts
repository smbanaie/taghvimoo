// src/lib/event-types/repository.ts
// Event type lookups shared by the booking API.
//
// The public demo page offers a fixed catalog of event types. Without a
// database those live only in memory; with a database the catalog is
// materialised lazily on first use so public bookings still resolve to a real
// EventType row (and therefore to a real owner) instead of 404ing.
import { prisma } from '@/lib/prisma'
import { hasDatabase } from '@/lib/auth/session-helpers'
import { DEMO_HOST_ID, getCatalogEventType } from './catalog'

export interface ResolvedEventType {
  id: string
  title: string
  titleFa?: string
  durationMinutes: number
  isActive: boolean
  hostId: string
}

/** Phone number of the placeholder account that owns catalog event types. */
const DEMO_HOST_PHONE = '+98 9000000000'

async function ensureDemoHost(): Promise<void> {
  await prisma.user.upsert({
    where: { id: DEMO_HOST_ID },
    update: {},
    create: {
      id: DEMO_HOST_ID,
      phoneNumber: DEMO_HOST_PHONE,
      name: 'میزبان نمونه',
      phoneVerified: true,
    },
  })
}

async function materializeCatalogEventType(id: string) {
  const catalogEvent = getCatalogEventType(id)
  if (!catalogEvent) return null

  const existing = await prisma.eventType.findUnique({ where: { id } })
  if (existing) return existing

  await ensureDemoHost()

  try {
    return await prisma.eventType.create({
      data: {
        id: catalogEvent.id,
        userId: DEMO_HOST_ID,
        title: catalogEvent.title,
        titleFa: catalogEvent.titleFa,
        duration: catalogEvent.durationMinutes,
        isActive: catalogEvent.isActive,
      },
    })
  } catch {
    // Another request created it first — reuse that row.
    return prisma.eventType.findUnique({ where: { id } })
  }
}

/**
 * Resolve an event type id to the host account that owns it.
 * Falls back to the in-memory catalog when no database is configured, in
 * which case a signed-in visitor books against their own account.
 */
export async function resolveEventType(
  id: string,
  fallbackHostId: string,
): Promise<ResolvedEventType | null> {
  if (hasDatabase()) {
    const found =
      (await prisma.eventType.findUnique({ where: { id } })) ??
      (await materializeCatalogEventType(id))

    if (!found) return null

    return {
      id: found.id,
      title: found.title,
      titleFa: found.titleFa ?? undefined,
      durationMinutes: found.duration,
      isActive: found.isActive,
      hostId: found.userId,
    }
  }

  const catalogEvent = getCatalogEventType(id)
  if (!catalogEvent) return null

  return {
    id: catalogEvent.id,
    title: catalogEvent.title,
    titleFa: catalogEvent.titleFa,
    durationMinutes: catalogEvent.durationMinutes,
    isActive: catalogEvent.isActive,
    hostId: fallbackHostId,
  }
}
