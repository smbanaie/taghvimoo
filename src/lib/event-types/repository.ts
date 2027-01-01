// src/lib/event-types/repository.ts
// Service / EventType repository backed by Prisma when DATABASE_URL is reachable,
// falling back to the in-memory store for database-less preview.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { DEMO_HOST_ID, getCatalogEventType } from './catalog'
import {
  createServiceInMemory,
  deleteServiceInMemory,
  getServiceInMemory,
  listAllServicesForHostOrBusinessesInMemory,
  listServicesInMemory,
  updateServiceInMemory,
  type ServiceInput,
  type ServiceRecord,
} from './store'
import type { ServiceKindValue } from '@/lib/tenants/types'

export interface ResolvedEventType {
  id: string
  title: string
  titleFa?: string
  durationMinutes: number
  isActive: boolean
  hostId: string
  businessId?: string | null
  branchId?: string | null
  serviceKind: ServiceKindValue
  bufferBeforeMin: number
  bufferAfterMin: number
  capacity: number
  priceToman: number
  requiresApproval: boolean
  allowCash: boolean
  allowOnline: boolean
  meetingUrl?: string | null
  depositPercent?: number
}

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
    return prisma.eventType.findUnique({ where: { id } })
  }
}

function mapPrismaService(r: {
  id: string
  userId: string
  businessId: string | null
  branchId: string | null
  serviceKind: string
  title: string
  titleFa: string | null
  description: string | null
  descriptionFa: string | null
  duration: number
  bufferBeforeMin: number
  bufferAfterMin: number
  capacity: number
  priceToman: number
  requiresApproval: boolean
  allowCash: boolean
  allowOnline: boolean
  isActive: boolean
  bookingMinLead: number
  meetingUrl: string | null
  depositPercent: number
  createdAt: Date
}): ServiceRecord {
  return {
    id: r.id,
    hostId: r.userId,
    businessId: r.businessId,
    branchId: r.branchId,
    serviceKind: (r.serviceKind as ServiceKindValue) || 'APPOINTMENT',
    title: r.title,
    titleFa: r.titleFa || r.title,
    description: r.descriptionFa || r.description || '',
    duration: r.duration,
    bufferBeforeMin: r.bufferBeforeMin,
    bufferAfterMin: r.bufferAfterMin,
    capacity: r.capacity,
    priceToman: r.priceToman,
    requiresApproval: r.requiresApproval,
    allowCash: r.allowCash,
    allowOnline: r.allowOnline,
    isActive: r.isActive,
    bookingMinLead: r.bookingMinLead,
    meetingUrl: r.meetingUrl,
    depositPercent: r.depositPercent,
    createdAt: r.createdAt,
  }
}

export async function listServicesForHost(
  hostId: string,
  businessId?: string | null,
): Promise<ServiceRecord[]> {
  if (!(await isDatabaseReady())) {
    return listServicesInMemory(hostId, businessId)
  }

  const rows = await prisma.eventType.findMany({
    where: businessId ? { businessId } : { userId: hostId },
    orderBy: { createdAt: 'asc' },
  })

  return rows.map(mapPrismaService)
}

export async function listServicesForHostAndBusinesses(
  hostId: string,
  businessIds: string[],
): Promise<ServiceRecord[]> {
  if (!(await isDatabaseReady())) {
    return listAllServicesForHostOrBusinessesInMemory(hostId, businessIds)
  }

  const rows = await prisma.eventType.findMany({
    where:
      businessIds.length > 0
        ? { OR: [{ userId: hostId }, { businessId: { in: businessIds } }] }
        : { userId: hostId },
    orderBy: { createdAt: 'asc' },
  })

  return rows.map(mapPrismaService)
}

export async function createServiceForHost(
  hostId: string,
  input: ServiceInput,
): Promise<ServiceRecord> {
  if (!(await isDatabaseReady())) {
    return createServiceInMemory(hostId, input)
  }

  const row = await prisma.eventType.create({
    data: {
      userId: hostId,
      businessId: input.businessId ?? null,
      branchId: input.branchId ?? null,
      serviceKind: input.serviceKind ?? 'APPOINTMENT',
      title: input.title,
      titleFa: input.titleFa || input.title,
      description: input.description || null,
      descriptionFa: input.description || null,
      duration: input.duration,
      bufferBeforeMin: input.bufferBeforeMin ?? 0,
      bufferAfterMin: input.bufferAfterMin ?? 0,
      capacity: input.capacity ?? 1,
      priceToman: input.priceToman ?? 0,
      requiresApproval: input.requiresApproval ?? false,
      allowCash: input.allowCash ?? true,
      allowOnline: input.allowOnline ?? true,
      isActive: input.isActive ?? true,
      bookingMinLead: input.bookingMinLead ?? 60,
      meetingUrl: input.meetingUrl ?? null,
      depositPercent: input.depositPercent ?? 0,
    },
  })

  return mapPrismaService(row)
}

export async function updateServiceForHost(
  hostId: string,
  id: string,
  patch: Partial<ServiceInput>,
  authorizedBusinessIds: string[] = [],
): Promise<ServiceRecord | null> {
  if (!(await isDatabaseReady())) {
    const existing = getServiceInMemory(id)
    const canBusinessEdit = Boolean(
      existing?.businessId && authorizedBusinessIds.includes(existing.businessId),
    )
    return updateServiceInMemory(hostId, id, patch, canBusinessEdit)
  }

  const existing = await prisma.eventType.findFirst({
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

  const row = await prisma.eventType.update({
    where: { id },
    data: {
      ...(patch.businessId !== undefined ? { businessId: patch.businessId } : {}),
      ...(patch.branchId !== undefined ? { branchId: patch.branchId } : {}),
      ...(patch.serviceKind !== undefined ? { serviceKind: patch.serviceKind } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.titleFa !== undefined ? { titleFa: patch.titleFa } : {}),
      ...(patch.description !== undefined
        ? { description: patch.description, descriptionFa: patch.description }
        : {}),
      ...(patch.duration !== undefined ? { duration: patch.duration } : {}),
      ...(patch.bufferBeforeMin !== undefined
        ? { bufferBeforeMin: patch.bufferBeforeMin }
        : {}),
      ...(patch.bufferAfterMin !== undefined
        ? { bufferAfterMin: patch.bufferAfterMin }
        : {}),
      ...(patch.capacity !== undefined ? { capacity: patch.capacity } : {}),
      ...(patch.priceToman !== undefined ? { priceToman: patch.priceToman } : {}),
      ...(patch.requiresApproval !== undefined
        ? { requiresApproval: patch.requiresApproval }
        : {}),
      ...(patch.allowCash !== undefined ? { allowCash: patch.allowCash } : {}),
      ...(patch.allowOnline !== undefined ? { allowOnline: patch.allowOnline } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.bookingMinLead !== undefined
        ? { bookingMinLead: patch.bookingMinLead }
        : {}),
      ...(patch.meetingUrl !== undefined ? { meetingUrl: patch.meetingUrl } : {}),
      ...(patch.depositPercent !== undefined ? { depositPercent: patch.depositPercent } : {}),
    },
  })

  return mapPrismaService(row)
}

export async function deleteServiceForHost(
  hostId: string,
  id: string,
  authorizedBusinessIds: string[] = [],
): Promise<boolean> {
  if (!(await isDatabaseReady())) {
    const existing = getServiceInMemory(id)
    const canBusinessEdit = Boolean(
      existing?.businessId && authorizedBusinessIds.includes(existing.businessId),
    )
    return deleteServiceInMemory(hostId, id, canBusinessEdit)
  }

  const result = await prisma.eventType.deleteMany({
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

export async function countActiveServicesForHost(
  hostId: string,
): Promise<number> {
  if (!(await isDatabaseReady())) {
    return listServicesInMemory(hostId).filter((s) => s.isActive).length
  }
  return prisma.eventType.count({ where: { userId: hostId, isActive: true } })
}

export async function resolveEventType(
  id: string,
  fallbackHostId: string,
): Promise<ResolvedEventType | null> {
  if (await isDatabaseReady()) {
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
      businessId: found.businessId,
      branchId: found.branchId,
      serviceKind: (found.serviceKind as ServiceKindValue) || 'APPOINTMENT',
      bufferBeforeMin: found.bufferBeforeMin,
      bufferAfterMin: found.bufferAfterMin,
      capacity: found.capacity,
      priceToman: found.priceToman,
      requiresApproval: found.requiresApproval,
      allowCash: found.allowCash,
      allowOnline: found.allowOnline,
      meetingUrl: found.meetingUrl,
      depositPercent: found.depositPercent,
    }
  }

  const mem = getServiceInMemory(id)
  if (mem) {
    return {
      id: mem.id,
      title: mem.title,
      titleFa: mem.titleFa,
      durationMinutes: mem.duration,
      isActive: mem.isActive,
      hostId: mem.hostId,
      businessId: mem.businessId ?? null,
      branchId: mem.branchId ?? null,
      serviceKind: mem.serviceKind,
      bufferBeforeMin: mem.bufferBeforeMin,
      bufferAfterMin: mem.bufferAfterMin,
      capacity: mem.capacity,
      priceToman: mem.priceToman,
      requiresApproval: mem.requiresApproval,
      allowCash: mem.allowCash,
      allowOnline: mem.allowOnline,
      meetingUrl: mem.meetingUrl ?? null,
      depositPercent: mem.depositPercent ?? 0,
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
    businessId: null,
    branchId: null,
    serviceKind: 'APPOINTMENT',
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    capacity: 1,
    priceToman: 0,
    requiresApproval: false,
    allowCash: true,
    allowOnline: true,
  }
}
